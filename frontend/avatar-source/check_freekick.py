"""Measures the free kick on the files the game loads, and fails when a number is worse than its limit.

    blender -b --factory-startup --python-exit-code 1 --python frontend/avatar-source/check_freekick.py

The kicker, the goalkeeper and the players of the wall are measured by the functions of check_penalty_animations.py with its limits:
this script only gives them other clips. It adds what the penalty does not have:
  - the wall: the four players at their places, each with his own clip and delay, next to each other and next to the ball;
  - the flights of the ball: over the wall or around it, past the posts and into the net;
  - the cameras: what a phone and a wide screen see.
The tables are Markdown: "Results" in README-freekick.md is a copy of them, and the numbers of its text come from there.
Nothing is written to disk. It takes about ten minutes, nearly all of them for the kicker. "-- goalkeeper wall" at the end of the command leaves him out
(15 seconds); the parts are kicker, goalkeeper and wall.
"""
import math
import os
import sys

import bpy
import numpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True  # no __pycache__ in the repository
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_penalty_animations as penalty  # noqa: E402

PENALTY_ANIMATIONS_FILE = penalty.ANIMATIONS_FILE
SCENE_FILE, ANIMATIONS_FILE = (os.path.join(penalty.FRONTEND_FOLDER, "public", "penalty", name) for name in ("freekick-scene.glb", "freekick-animations.glb"))
DOWNLOAD_LIMIT = 600  # kB, of both files together
FRAMES_PER_SECOND, BALL_RADIUS, SIDES = penalty.FRAMES_PER_SECOND, penalty.BALL_RADIUS, penalty.SIDES

# ---- the clips, in the words of check_penalty_animations.py
RIGHT_FOOTED_KICKS = ("freekick_kick_left", "freekick_kick_center", "freekick_kick_right")
LEFT_FOOTED_KICKS = {"freekick_kick_left_footed_left": "freekick_kick_right", "freekick_kick_left_footed_center": "freekick_kick_center", "freekick_kick_left_footed_right": "freekick_kick_left"}
KICKING_FOOT_STANDS = ((0.0, 0.26), (0.55, 0.70), (1.00, 1.16), (1.90, 2.4))
OTHER_FOOT_STANDS = ((0.0, 0.10), (0.32, 0.47), (0.77, 0.92), (1.25, 1.89), (2.20, 2.4))
STILL_KICKER_CLIPS = ("freekick_idle", "freekick_watch", "freekick_idle_left_footed", "freekick_watch_left_footed")
WALL_CLIPS = ("wall_stand", "wall_jump", "wall_flinch", "wall_look_back_left", "wall_look_back_right")
KEEPER_CLIPS = ("freekick_keeper_wait", *WALL_CLIPS)
JUMP_STANDS = {side: ((0.0, 0.44), (0.88, 1.4)) for side in SIDES}

penalty.ANIMATIONS_FILE = ANIMATIONS_FILE
penalty.RIGHT_FOOTED_KICKS, penalty.LEFT_FOOTED_KICKS = RIGHT_FOOTED_KICKS, LEFT_FOOTED_KICKS
penalty.KICKS = (*RIGHT_FOOTED_KICKS, *LEFT_FOOTED_KICKS)
penalty.KICKING_FOOT = {**{kick: "right" for kick in RIGHT_FOOTED_KICKS}, **{kick: "left" for kick in LEFT_FOOTED_KICKS}}
penalty.CLIP_BEFORE_KICK = {"right": "freekick_idle", "left": "freekick_idle_left_footed"}
penalty.CLIP_AFTER_KICK = {"right": "freekick_watch", "left": "freekick_watch_left_footed"}
penalty.KICKER_CLIPS = (*RIGHT_FOOTED_KICKS, *STILL_KICKER_CLIPS[:2], *LEFT_FOOTED_KICKS, *STILL_KICKER_CLIPS[2:])
penalty.SAVES = ("wall_jump",)  # the clips of the goalkeeper's body whose landings are listed
penalty.KEEPER_CLIPS = KEEPER_CLIPS
penalty.CLIP_STANDS = {
    **{kick: {foot: KICKING_FOOT_STANDS, penalty.OTHER_SIDE[foot]: OTHER_FOOT_STANDS} for kick, foot in penalty.KICKING_FOOT.items()},
    **{clip_name: penalty.STANDS_ALWAYS for clip_name in (*STILL_KICKER_CLIPS, *KEEPER_CLIPS)}, "wall_jump": JUMP_STANDS,
}
penalty.KNOWN_ISSUES = {}  # there are none

# ---- the limits that the penalty does not have
NEIGHBOURS_APART = (0, math.inf)  # mm
BALL_PAST_WALL = (50, math.inf)  # mm: a hand's breadth, so the ball never seems to touch a head
BALL_PAST_POSTS = (100, math.inf)  # mm
NET_HIT_DISTANCE = (0, 200)  # mm from the middle of the moving part of the net
WALL_JOINS = (0, 15)  # mm, like the pose before a kick
STAND_OFFSET_STEP = 0.2  # seconds between the moments of wall_stand that are compared
KEEPER_IS_SEEN = (50, 100)  # % of his height over the heads of the wall
BUTTONS_START = 82  # % of the height of the screen: nothing important is below it
SCREENS = (("phone, 390 x 844", 390 / 844), ("small phone, 360 x 640", 360 / 640), ("tablet, 768 x 1024", 768 / 1024), ("computer, 1280 x 720", 1280 / 720), ("phone on its side, 844 x 390", 844 / 390))
PARTS = ("kicker", "goalkeeper", "wall")


def judged(report, row_name, measured_name, value, limits, digits=0):
    """The text of a number that is known however large it is (Report.cell stops at 60 mm). It is a failure when it is out of its limits."""
    text = f"{value:.{digits}f}"
    if limits[0] <= value <= limits[1]:
        return text
    report.failures.append(f"{row_name}: {measured_name} is {text}, it has to be {f'at least {limits[0]}' if limits[1] == math.inf else f'between {limits[0]} and {limits[1]}'}")
    return f"**{text}**"


def read_places():
    """Name -> place in the axes of Blender, and the properties of each node, from the file of the scene."""
    known_objects = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=SCENE_FILE)
    nodes = {node.name.removeprefix("freekick_"): node for node in bpy.data.objects if node not in known_objects and node.type == "EMPTY"}
    bpy.context.view_layer.update()
    return {name: numpy.array(node.matrix_world.translation) for name, node in nodes.items()}, {name: {key: value.to_dict() if hasattr(value, "to_dict") else value for key, value in node.items()} for name, node in nodes.items()}


# ---- the flights: the same rule as getFlightPoint and getBallState in components/penalty/ballMotion.ts

class Flight:
    """The ball from the kick to the goal, in the axes of the frontend."""

    def __init__(self, start, end, curve, seconds):
        self.start, self.end, self.curve, self.seconds = numpy.array(start), numpy.array(end), numpy.array((curve[0], curve[1], 0.0)), seconds

    def at(self, seconds):
        progress = seconds / self.seconds
        return self.start + (self.end - self.start) * progress + self.curve * 4 * progress * (1 - progress)

    def after_goal_line(self, distance):
        """It goes straight on from there."""
        speed = self.end - self.start - 4 * self.curve
        return self.end + speed * distance / -speed[2]


def frontend_place(place):
    return numpy.array((place[0], place[2], -place[1]))


def read_flights(details, ball_place, keeper_details, goalkeeper_place):
    """(kick, what happens) -> Flight. A ball that is saved ends where the clip of the goalkeeper catches it."""
    start = frontend_place(ball_place)
    goal_line = -11.0
    flights = {}
    for kick in penalty.KICKS:
        extras, direction = details[kick], kick.rsplit("_", 1)[1]
        save_clip = "keeper_jump_center" if direction == "center" else f"keeper_dive_{direction}"
        ends = {"goal": (*extras["goalPoint"], goal_line), "saved": frontend_place(goalkeeper_place) + numpy.array(keeper_details[save_clip]["ballTouchPlace"]), "missed": (*extras["missedPoint"], goal_line)}
        for outcome, end in ends.items():
            flights[kick, outcome] = Flight(start, end, extras["ballCurve"], extras["flightSeconds"])
    return flights


# ---- the wall

class WallPlayer:
    """The whole goalkeeper as one surface, in every frame of the new clips of his body. All players of the wall share these poses."""

    def __init__(self, armature):
        character = penalty.Character(armature)
        # what lies on the skin (eyes, mouth, laces) is never the outermost part
        surfaces = character.surfaces("Head", "HairKeeper", "Ears_skin", "Nose_skin", "Shirt_gk_shirt", "Body_*", "Gloves", "Socks_gk_sock", "Boots_boot", "Boots_boot_sole")
        starts = numpy.cumsum([0, *(len(surface.vertices) for surface in surfaces)])
        self.triangles = numpy.concatenate([surface.triangles + start for surface, start in zip(surfaces, starts)])
        self.poses, self.bones, self.trees = {}, {}, {}
        for clip_name in KEEPER_CLIPS:
            for frame in range(character.play(clip_name) + 1):
                character.go_to(frame)
                self.poses[clip_name, frame] = numpy.concatenate([character.points(surface) for surface in surfaces])
                self.bones[clip_name, frame] = character.bone_places()
        self.frame_counts = {clip_name: max(frame for name, frame in self.poses if name == clip_name) for clip_name in KEEPER_CLIPS}
        self.heights = {clip_name: max(self.poses[clip_name, frame][:, 2].max() for frame in range(self.frame_counts[clip_name] + 1)) for clip_name in KEEPER_CLIPS}

    def tree(self, pose):
        if pose not in self.trees:
            self.trees[pose] = BVHTree.FromPolygons(self.poses[pose].tolist(), self.triangles.tolist())
        return self.trees[pose]

    def gap(self, pose, other_pose, distance):
        """Millimeters between a player and the one that is distance farther to +X."""
        points, other_points = self.poses[pose], self.poses[other_pose] + (distance, 0, 0)
        reach = penalty.SEARCH_DISTANCE / 1000
        points = points[points[:, 0] > other_points[:, 0].min() - reach] - (distance, 0, 0)
        smallest = penalty.SEARCH_DISTANCE
        corners = self.poses[other_pose][self.triangles]
        for point in points.tolist():
            nearest, normal, _, gap = self.tree(other_pose).find_nearest(point, reach)
            if nearest is None:
                continue
            is_inside = (Vector(point) - nearest).dot(normal) < 0 and penalty.is_inside(numpy.array(point), corners)
            smallest = min(smallest, -gap * 1000 if is_inside else gap * 1000)
        return smallest

    def gap_to_ball(self, pose, center):
        nearest, normal, _, gap = self.tree(pose).find_nearest(Vector(center))
        return ((-gap if penalty.is_inside(numpy.array(center), self.poses[pose][self.triangles]) else gap) - BALL_RADIUS) * 1000


def pose_after_kick(player, clip_name, delay_seconds, kick_seconds, look_clip, seconds):
    """Which pose a player of the wall is in, seconds after the kick: standing, his clip, or looking back."""
    frame = round((seconds + kick_seconds - delay_seconds) * FRAMES_PER_SECOND)
    if frame < 0:
        return "wall_stand", 0
    if frame <= player.frame_counts[clip_name]:
        return clip_name, frame
    return look_clip, min(frame - player.frame_counts[clip_name], player.frame_counts[look_clip])


def check_wall(report, player, details, places, properties, flights):
    numbers = sorted(int(name.removeprefix("wall_")) for name in places if name.startswith("wall_"))
    wall = [{"number": number, "place": places[f"wall_{number}"], "clip": properties[f"wall_{number}"]["clip"], "delay": properties[f"wall_{number}"]["delaySeconds"]} for number in numbers]
    for member in wall:
        member["kick"], member["look"] = details[member["clip"]]["kickSeconds"], "wall_look_back_left" if member["place"][0] < 0 else "wall_look_back_right"

    def pose_of(member, seconds):
        return pose_after_kick(player, member["clip"], member["delay"], member["kick"], member["look"], seconds)

    # ---- who stands where and what he plays
    ball = places["ball"]
    report.table("Wall: places (in the axes of the frontend) and clips", ["Player", "Place", "From the ball (m)", "Clip", "Delay (s)", "Then", "Highest point (m)"], [
        [str(member["number"]), "({:g}, {:g}, {:g})".format(*numpy.round(frontend_place(member["place"]), 3) + 0.0), f"{numpy.linalg.norm((member['place'] - ball)[:2]):.2f}", f"`{member['clip']}`", f"{member['delay']:g}", f"`{member['look']}`", f"{player.heights[member['clip']]:.2f}"]
        for member in wall])

    # ---- next to each other
    rows = []
    stand_frames = range(0, player.frame_counts["wall_stand"], round(STAND_OFFSET_STEP * FRAMES_PER_SECOND))
    moments = [frame / FRAMES_PER_SECOND for frame in range(-round(max(member["kick"] for member in wall) * FRAMES_PER_SECOND), round(2.5 * FRAMES_PER_SECOND))]
    for member, neighbour in zip(wall, wall[1:]):
        distance = neighbour["place"][0] - member["place"][0]
        name = f"players {member['number']} and {neighbour['number']}"
        standing = min((player.gap(("wall_stand", frame), ("wall_stand", other_frame), distance), 0.0) for frame in stand_frames for other_frame in stand_frames)
        moving = min((player.gap(pose_of(member, seconds), pose_of(neighbour, seconds), distance), seconds) for seconds in moments)
        rows.append([f"{member['number']} and {neighbour['number']}", report.cell(name, "gap while they wait", standing, NEIGHBOURS_APART), report.cell(name, "gap after the kick", moving, NEIGHBOURS_APART), f"{moving[1]:.2f}"])
    report.table("Wall: smallest gap between two neighbours (mm)", ["Players", "waiting, any two moments of `wall_stand`", "from the kick on", "seconds after the kick"], rows)

    # ---- from one clip to the next
    rows = []
    for first, second in (("wall_stand", "wall_jump"), ("wall_stand", "wall_flinch"), *((first, f"wall_look_back_{side}") for first in ("wall_jump", "wall_flinch") for side in SIDES)):
        last_frame = 0 if first == "wall_stand" else player.frame_counts[first]
        before, after = player.bones[first, last_frame], player.bones[second, 0]
        farthest = penalty.farthest(before, after, before), 0.0
        rows.append([f"`{first}`", f"`{second}`", report.cell(f"{first} to {second}", "jump", farthest, WALL_JOINS)])
    report.table("Wall: how far a bone jumps from clip to clip (mm)", ["From", "To", "Farthest bone"], rows)

    # ---- the ball
    rows = []
    for (kick, outcome), flight in flights.items():
        nearest = None
        at_wall = min((abs(flight.at(step / 240)[2] - frontend_place(wall[0]["place"])[2]), step / 240) for step in range(round(flight.seconds * 240)))[1]
        for step in range(round(flight.seconds * 240)):  # it flies 30 cm in one frame
            seconds = step / 240
            center = penalty.blender_place(flight.at(seconds))
            if abs(center[1] - wall[0]["place"][1]) > 0.9:
                continue
            for member in wall:
                gap = player.gap_to_ball(pose_of(member, seconds), center - member["place"])
                if nearest is None or gap < nearest[0]:
                    nearest = gap, seconds, member["number"]
        place = flight.at(at_wall)
        gap_text = judged(report, f"{kick} {outcome}", "ball, wall", nearest[0], BALL_PAST_WALL)
        rows.append([f"`{kick}`", outcome, f"{at_wall:.2f}", f"{place[0]:.2f}", f"{place[1]:.2f}", gap_text, str(nearest[2])])
    report.table("Ball at the wall", ["Kick", "Then", "Seconds after the kick", "x (m)", "Height (m)", "Smallest gap (mm)", "to player"], rows)


# ---- the goal and the goalkeeper

def check_goal(report, flights, details, keeper_details):
    goal_frame = bpy.data.objects["GoalFrame"]
    tree = BVHTree.FromPolygons([goal_frame.matrix_world @ vertex.co for vertex in goal_frame.data.vertices], [polygon.vertices[:] for polygon in goal_frame.data.polygons])
    net_hits = {"left": (-2.88, 1.08), "center": (0.0, 1.20), "right": (2.88, 1.08)}  # NET_HITS in build_penalty_scene.py
    rows = []
    for (kick, outcome), flight in flights.items():
        if outcome == "saved":
            continue
        moments = [flight.at(flight.seconds * (0.9 + step / 1000)) for step in range(101)] + [flight.after_goal_line(distance / 100) for distance in range(60)]
        gap = min((tree.find_nearest(Vector(penalty.blender_place(place)))[3] - BALL_RADIUS) * 1000 for place in moments)
        post_text = judged(report, f"{kick} {outcome}", "ball, goal frame", gap, BALL_PAST_POSTS)
        net_text = distance_text = "-"
        if outcome == "goal":
            place = flight.end
            for _ in range(20):  # the net leans: see getNetDepth in penaltyField.ts
                place = flight.after_goal_line(1.8 - 0.3 * place[1] / 2.44 - BALL_RADIUS)
            distance = math.dist(place[:2], net_hits[kick.rsplit("_", 1)[1]]) * 1000
            net_text, distance_text = f"({round(place[0], 2) + 0.0:.2f}, {place[1]:.2f})", judged(report, f"{kick} {outcome}", "ball, moving part of the net", distance, NET_HIT_DISTANCE)
        rows.append([f"`{kick}`", outcome, f"({flight.end[0]:g}, {flight.end[1]:g})", post_text, net_text, distance_text])
    report.table("Ball at the goal", ["Kick", "Then", "Crosses the line at (x, height)", "Gap to the posts and the bar (mm)", "Reaches the net at", "From the middle of its moving part (mm)"], rows)

    rows = []
    for kick in penalty.KICKS:
        direction, extras = kick.rsplit("_", 1)[1], details[kick]
        save_clip = "keeper_jump_center" if direction == "center" else f"keeper_dive_{direction}"
        starts = extras["ballContactSeconds"] + extras["flightSeconds"] - keeper_details[save_clip]["ballTouchSeconds"]
        rows.append([f"`{kick}`", f"`{save_clip}`", f"{starts:.2f}", "({:g}, {:g}, {:g})".format(*(numpy.round(flights[kick, "saved"].end, 3) + 0.0)), f"{extras['ballContactSeconds'] + extras['flightSeconds']:.2f}"])
    report.table("Goalkeeper: which clip of the penalty saves each kick", ["Kick", "Clip", "Starts (s)", "Catches the ball at", "at (s)"], rows)


# ---- the cameras: getPenaltyFraming with other numbers

def framing(portrait, landscape, aspect):
    amount = min(max((aspect - 0.6) / 0.9, 0.0), 1.0)
    amount = amount * amount * (3 - 2 * amount)
    position, target = (numpy.array(portrait[key]) * (1 - amount) + numpy.array(landscape[key]) * amount for key in ("position", "target"))
    view_angle = math.atan2(target[0] - position[0], position[2] - target[2])
    goal_angles = [abs(math.atan2(side * 4.06 - position[0], position[2] + 11.0) - view_angle) for side in (-1, 1)]
    for_goal = math.degrees(2 * math.atan(math.tan(max(goal_angles)) / aspect))
    return position, target, max(portrait["fieldOfView"] * (1 - amount) + landscape["fieldOfView"] * amount, for_goal)


def check_cameras(report, places, properties, heights):
    """heights: the highest point of the goalkeeper's body in each of his clips."""
    rows = []
    cameras = properties["places"]
    ball, kicker, goalkeeper = (frontend_place(places[name]) for name in ("ball", "kicker", "goalkeeper"))
    wall_places = [frontend_place(place) for name, place in places.items() if name.startswith("wall_")]
    keeper_height = heights["freekick_keeper_wait"]
    for screen, aspect in SCREENS:
        position, target, field_of_view = framing(cameras["portraitCamera"], cameras["landscapeCamera"], aspect)
        forward = (target - position) / numpy.linalg.norm(target - position)
        right = numpy.cross(forward, (0, 1, 0))
        right /= numpy.linalg.norm(right)
        up = numpy.cross(right, forward)

        def on_screen(place):
            """% from the left and from the top."""
            way = numpy.array(place) - position
            size = numpy.dot(way, forward) * math.tan(math.radians(field_of_view) / 2)
            return numpy.array((0.5 + numpy.dot(way, right) / size / aspect / 2, 0.5 - numpy.dot(way, up) / size / 2)) * 100

        def box(place, half_width, height):
            return [on_screen(place + numpy.array((side * half_width, level, 0))) for side in (-1, 1) for level in (0, height)]

        parts = {"kicker": box(kicker, 0.40, 2.0), "ball": box(ball - (0, BALL_RADIUS, 0), BALL_RADIUS, 2 * BALL_RADIUS),
                 "wall": [corner for place in wall_places for corner in box(place, 0.31, heights["wall_jump"])], "goal": box(numpy.array((0, 0, -11.0)), 3.78, 2.56)}
        cells = []
        for name, corners in parts.items():
            lowest, highest = numpy.min(corners, axis=0), numpy.max(corners, axis=0)
            cells.append(f"{lowest[1]:.0f} to {highest[1]:.0f}")
            if lowest.min() < 0 or highest[0] > 100 or highest[1] > BUTTONS_START:
                report.failures.append(f"camera, {screen}: the {name} is outside of the picture or behind the buttons")
        # the line from the camera over the heads of the waiting wall
        ahead = position[2] - wall_places[0][2], position[2] - goalkeeper[2]
        hidden = max(position[1] + (heights["wall_stand"] - position[1]) * ahead[1] / ahead[0], 0.0)
        seen = 100 * (1 - hidden / keeper_height)
        seen_text = judged(report, f"camera, {screen}", "goalkeeper over the wall, %", seen, KEEPER_IS_SEEN)
        kicker_height, keeper_size = (abs(on_screen(place + numpy.array((0, height, 0)))[1] - on_screen(place)[1]) for place, height in ((kicker, 1.95), (goalkeeper, keeper_height)))
        rows.append([screen, f"{field_of_view:.1f}", *cells, f"{kicker_height:.0f}", f"{keeper_size:.0f}", seen_text])
    report.table("Cameras: where things are on the screen (% of its height from the top)", ["Screen", "Field of view", "Kicker at the start", "Ball", "Wall, jumping", "Goal", "Height of the kicker (%)", "of the goalkeeper (%)", "Seen of the goalkeeper over the wall (%)"], rows)


def list_joins_of_goalkeeper(report, armature):
    """His feet are the ones of keeper_wait, so the crossfade to it moves only the body."""
    character = penalty.Character(armature)
    places = {}
    for clip_name in ("freekick_keeper_wait", "keeper_wait"):
        character.play(clip_name)
        character.go_to(0)
        places[clip_name] = character.bone_places()
    difference = penalty.farthest(places["freekick_keeper_wait"], places["keeper_wait"], ("foot_left", "foot_right")), 0.0
    report.table("Goalkeeper: from `freekick_keeper_wait` to `keeper_wait` (mm)", ["Feet"], [[report.cell("freekick_keeper_wait", "feet, keeper_wait", difference, (0, 1))]])


def print_kicker(report, results, clips):
    kicks = [([f"`{clip_name}`", build], clip_name, results[clip_name, build]) for clip_name in penalty.KICKER_CLIPS for build in penalty.CLIP_ENDINGS]
    report.measured_table("Kicker: smallest clearances (mm)", ["Clip", "Build"], penalty.KICKER_CLEARANCES, kicks)
    farthest = (("farthest boot to ball", "farthest boot, ball", penalty.CONTACT[0][2]),)
    report.measured_table("Kicker: feet and ball (mm)", ["Clip", "Build"], (*penalty.FEET, penalty.CONTACT[0], *farthest, *penalty.CONTACT[1:]), kicks)
    rows = []
    for first_cells, clip_name, extremes in kicks:
        cells = []
        for _, name, deeper in penalty.LIKE_IDLE:
            depth, idle_depth = (max(-values[name][0], 0.0) for values in (extremes.values, results["idle", first_cells[1]].values))
            text = f"{depth:.1f} ({idle_depth:.1f})" if depth or idle_depth else "0"
            if depth - idle_depth > deeper:
                report.failures.append(f"{' '.join(first_cells)}: {name} is {-depth:.1f} at {extremes.values[name][1]:.2f} s, in idle {-idle_depth:.1f}")
                text = f"**{text}**"
            cells.append(text)
        rows.append([*first_cells, *cells])
    report.table("Kicker: how deep it is in the shirt, and in brackets the same in idle (mm)", ["Clip", "Build", *(title for title, _, _ in penalty.LIKE_IDLE)], rows)
    joins = tuple((title.replace("after idle", "after `freekick_idle`"), name, limits) for title, name, limits in penalty.JOINS)
    report.measured_table("Kicker: how far he jumps from clip to clip, and how far he is from where he has to be (mm)", ["Clip", "Build"], joins, [kick for kick in kicks if kick[1] in penalty.KICKS])


def main(parts=PARTS):
    report = penalty.Report()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FRAMES_PER_SECOND
    clips = penalty.read_clips()
    details = {clip_name: clip["extras"] for clip_name, clip in clips.items()}
    penalty.ANIMATIONS_FILE = PENALTY_ANIMATIONS_FILE
    keeper_details = {clip_name: clip["extras"] for clip_name, clip in penalty.read_clips().items()}
    penalty.ANIMATIONS_FILE = ANIMATIONS_FILE
    armatures = {os.path.basename(path): penalty.load(path) for path in (penalty.AVATAR_FILE, penalty.SCENE_FILE, PENALTY_ANIMATIONS_FILE, ANIMATIONS_FILE)}
    places, properties = read_places()
    keeper_armature = armatures["penalty-scene.glb"]
    penalty.compare_skeletons(report, armatures)
    sizes = {os.path.basename(path): os.path.getsize(path) / 1000 for path in (SCENE_FILE, ANIMATIONS_FILE)}
    report.table("Download (kB)", [*(f"`{name}`" for name in sizes), "together", "limit"], [[*(f"{size:.0f}" for size in sizes.values()), f"{sum(sizes.values()):.0f}", str(DOWNLOAD_LIMIT)]])
    if sum(sizes.values()) > DOWNLOAD_LIMIT:
        report.failures.append("the files are too large")
    penalty.list_clips(report, clips)
    keeper_armature.parent.location = (0, 0, 0)  # his group stands in the goal
    flights = read_flights(details, places["ball"], keeper_details, places["goalkeeper"])
    player = WallPlayer(keeper_armature)
    check_goal(report, flights, details, keeper_details)
    check_cameras(report, places, properties, player.heights)
    if "wall" in parts:
        check_wall(report, player, details, places, properties, flights)
        list_joins_of_goalkeeper(report, keeper_armature)
    if "goalkeeper" in parts:
        keeper_results, keeper_landings = penalty.check_goalkeeper(penalty.Character(keeper_armature), details)
        players = [([f"`{clip_name}`"], clip_name, extremes) for clip_name, extremes in keeper_results.items()]
        report.measured_table("Goalkeeper and wall: smallest clearances (mm)", ["Clip"], penalty.KEEPER_CLEARANCES, players)
        report.measured_table("Goalkeeper and wall: feet, and height over the grass (mm)", ["Clip"], penalty.KEEPER_FEET, players)
    if "kicker" in parts:
        kicker_results, kicker_landings = penalty.check_kicker(penalty.Character(armatures["avatar.glb"]), *penalty.build_settings(), details)
        print_kicker(report, kicker_results, clips)
        if "goalkeeper" in parts:
            penalty.list_landings(report, kicker_landings, keeper_landings)

    print(f"\n{len(report.failures)} values out of their limits")
    for failure in report.failures:
        print(f"  {failure}")
    if report.failures:
        sys.exit(1)


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else PARTS)
