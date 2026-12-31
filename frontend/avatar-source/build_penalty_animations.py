"""Animates the penalty (three kicks with each foot and the goalkeeper) on the skeleton of the avatar and exports only the skeleton and the clips.

    blender -b frontend/avatar-source/avatar.blend --python-exit-code 1 --python frontend/avatar-source/build_penalty_animations.py

It first builds the avatar and its rig in memory (build_avatar.py and build_rig.py), so the clips always belong to the
skeleton of avatar.glb. It saves no .blend and writes only frontend/public/penalty/penalty-animations.glb.
The clips, their moments and how to play them are explained in README-penalty-animations.md.

Space of a clip: Blender's, with the character at the origin looking at -Y and his left at +X (glTF: +Z and +X).
"""
import math
import os

import bpy
import numpy
from io_scene_gltf2.io.exp import meshopt
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

if "solve_pose" not in globals():
    SOURCE_DIRECTORY = os.path.dirname(bpy.data.filepath)
    if os.path.basename(bpy.data.filepath) != "avatar.blend":
        raise RuntimeError("Open frontend/avatar-source/avatar.blend before running this script.")
    SKIP_EXPORT = True  # avatar.glb stays as it is
    for script_name in ("build_avatar.py", "build_rig.py"):
        exec(open(os.path.join(SOURCE_DIRECTORY, script_name)).read())
    PENALTY_EXPORT_PATH = os.path.join(os.path.dirname(SOURCE_DIRECTORY), "public", "penalty", "penalty-animations.glb")

PENALTY_FRAMES_PER_SECOND = 60  # a kick turns the leg up to 20 degrees per frame: 24 frames per second would make corners
BALL_RADIUS = 0.13

# --------------------------------------------------------------------- curves


def smooth_curve(keys, start_speed=0.0, end_speed=0.0):
    """A function of the seconds through (seconds, value or values) keys: its speed never jumps. It starts and ends still, or with these speeds.

    Two equal values in a row are a rest: the curve stays exactly there.
    """
    times = numpy.array([key[0] for key in keys], dtype=float)
    values = numpy.array([key[1] for key in keys], dtype=float).reshape(len(keys), -1)
    spans = numpy.diff(times)
    slopes = numpy.zeros_like(values)
    speeds = numpy.broadcast_to(start_speed, values.shape[1:]), numpy.broadcast_to(end_speed, values.shape[1:])
    for column in range(values.shape[1]):
        steps = numpy.diff(values[:, column])
        system, wanted = numpy.eye(len(keys)), numpy.zeros(len(keys))
        wanted[0], wanted[-1] = speeds[0][column], speeds[1][column]
        for index in range(1, len(keys) - 1):
            if steps[index - 1] == 0 or steps[index] == 0:
                continue
            before, after = 1 / spans[index - 1], 1 / spans[index]
            system[index, index - 1:index + 2] = before, 2 * (before + after), after
            wanted[index] = 3 * (steps[index - 1] * before ** 2 + steps[index] * after ** 2)
        slopes[:, column] = numpy.linalg.solve(system, wanted)
    is_single = numpy.ndim(keys[0][1]) == 0

    def value_at(seconds):
        index = int(numpy.clip(numpy.searchsorted(times, seconds) - 1, 0, len(spans) - 1))
        span = spans[index]
        progress = min(max((seconds - times[index]) / span, 0.0), 1.0)
        rest = 1 - progress
        value = ((1 + 2 * progress) * rest ** 2 * values[index] + progress ** 2 * (3 - 2 * progress) * values[index + 1]
                 + span * progress * rest * (rest * slopes[index] - progress * slopes[index + 1]))
        return float(value[0]) if is_single else value

    return value_at


def ease(start, end, seconds):
    """0 before start, 1 after end, soft in between."""
    progress = min(max((seconds - start) / (end - start), 0.0), 1.0)
    return progress ** 3 * (progress * (progress * 6 - 15) + 10)


# ----------------------------------------------------------------------- body
FORWARD, UP = Vector((0, -1, 0)), Vector((0, 0, 1))
HIP_JOINTS = {side_name: Vector(BONE_DEFINITIONS[f"leg_{side_name}"][0]) - Vector(BONE_DEFINITIONS["hips"][0]) for side_name in ("left", "right")}
SIDES = {"left": 1, "right": -1}


def sole_outline():
    """The lowest corners of the three boots together, seen from the side and from the ankle: from the sole to the tip, and from it to the heel.

    Boots do not bend: they roll over these corners, and the corner on the grass never slides.
    """
    places = []
    for part in armature_object.children:
        if part.parent_bone == "foot_left" and part.name.startswith("Boot"):
            # where the skeleton rests, also for the boots that are hidden (Blender does not move them); the end of the bone holds them
            foot = armature.bones["foot_left"]
            resting = Matrix.Translation(-foot.head_local) @ foot.matrix_local @ Matrix.Translation((0, foot.length, 0)) @ part.matrix_parent_inverse @ part.matrix_basis
            places += [resting @ vertex.co for vertex in part.data.vertices]
    lowest = min(places, key=lambda place: place.z)
    outline = []
    for side in (-1, 1):
        corners = [Vector((0, lowest.y, lowest.z))]
        while True:  # the next corner is the one with the flattest way to it, until the way is steeper than any foot
            ways = [(math.atan2(place.z - corners[-1].z, side * (place.y - corners[-1].y)), place) for place in places if side * (place.y - corners[-1].y) > 1e-4]
            slope, corner = min(ways, key=lambda way: way[0], default=(math.inf, None))
            if slope > math.radians(80):
                break
            corners.append(Vector((0, corner.y, corner.z)))
        outline.append(corners)
    return outline


TOE_CORNERS, HEEL_CORNERS = sole_outline()
LONGEST_LEG, SOFT_REACH = LEG_LENGTH * 0.9985, LEG_LENGTH * 0.985  # a knee that never locks does not snap either


def heading_matrix(degrees):
    return Matrix.Rotation(math.radians(degrees), 3, "Z")


def flat_heading(direction):
    """Degrees a direction turns to the left of -Y."""
    return math.degrees(math.atan2(direction[0], -direction[1]))


def leg_pose(pose, side_name, hip_place, ankle_place, knee_front, foot_rotation):
    """Bends the leg so that the ankle gets to its place, with the knee towards knee_front."""
    reach = ankle_place - hip_place
    if reach.length > SOFT_REACH:  # the last bit of the way gets slower and slower
        room = LONGEST_LEG - SOFT_REACH
        reach = reach.normalized() * (LONGEST_LEG - room * math.exp((SOFT_REACH - reach.length) / room))
    direction = reach.normalized()
    front = (knee_front - direction * knee_front.dot(direction)).normalized()
    share = (THIGH_LENGTH ** 2 - SHIN_LENGTH ** 2 + reach.length_squared) / (2 * reach.length)
    knee_place = direction * share + front * math.sqrt(max(THIGH_LENGTH ** 2 - share ** 2, 0.0))
    hinge = direction.cross(front)
    pose[f"leg_{side_name}"] = ("aim", knee_place, hinge)
    pose[f"shin_{side_name}"] = ("aim", reach - knee_place, hinge)
    pose[f"foot_{side_name}"] = ("whole", foot_rotation.to_quaternion())


def free_leg(hip_place, base, forwards, outwards, knee, toes_down, toes_out, side):
    """A leg in the air: degrees the thigh goes forwards and outwards (from base), the knee bends and the foot points down and out."""
    base = base @ Matrix.Rotation(math.radians(-side * outwards), 3, "Y")
    thigh = base @ Matrix.Rotation(math.radians(-forwards), 3, "X")
    shin = thigh @ Matrix.Rotation(math.radians(knee), 3, "X")
    ankle_place = hip_place + thigh @ Vector((0, 0, -THIGH_LENGTH)) + shin @ Vector((0, 0, -SHIN_LENGTH))
    foot = shin @ Matrix.Rotation(math.radians(side * toes_out), 3, "Z") @ Matrix.Rotation(math.radians(toes_down), 3, "X")
    return ankle_place, thigh @ FORWARD, foot


def leg_angles(reach, base, side):
    """The way back of free_leg: degrees forwards, outwards and of the knee that put the ankle there (from the hip)."""
    reach = base.inverted() @ reach
    outwards = math.degrees(math.atan2(side * reach.x, -reach.z))
    depth = math.hypot(reach.x, reach.z)
    distance = min(reach.length, LONGEST_LEG)
    knee = math.degrees(math.acos((distance ** 2 - THIGH_LENGTH ** 2 - SHIN_LENGTH ** 2) / (2 * THIGH_LENGTH * SHIN_LENGTH)))
    lead = math.degrees(math.acos((THIGH_LENGTH ** 2 + distance ** 2 - SHIN_LENGTH ** 2) / (2 * THIGH_LENGTH * distance)))
    return numpy.array((math.degrees(math.atan2(-reach.y, depth)) + lead, outwards, knee))


def rolled_to(pitch, girth=1.0):
    """The corner of the sole that is on the grass, and how far the foot has rolled to get there. girth: how much longer the boot is."""
    corners = TOE_CORNERS if pitch > 0 else HEEL_CORNERS
    corner, rolled = corners[0], corners[0].y * girth
    for next_corner in corners[1:]:
        way = (next_corner - corner) * Vector((1, girth, 1))
        if abs(pitch) < math.degrees(math.atan2(way.z, abs(way.y))):
            break
        corner, rolled = next_corner, rolled + math.copysign(way.length, way.y)
    return corner, Vector((0, rolled, corners[0].z))


def planted_foot(footprint, heading, pitch):
    """Ankle and rotation of a foot on the grass. pitch: degrees the heel is up (it rolls over the toes) or, below 0, the toes are."""
    turn = heading_matrix(heading)
    rotation = turn @ Matrix.Rotation(math.radians(pitch), 3, "X")
    corner, place_on_grass = rolled_to(pitch)
    return Vector(footprint) + turn @ place_on_grass - rotation @ corner, rotation


def blend_rotation(first, second, amount):
    return first.to_quaternion().slerp(nearest_turn(first.to_quaternion(), second.to_quaternion()), amount).to_matrix()


def swinging_arm(pose, side_name, chest_rotation, backwards, outwards, elbow_bend, inwards=0.12):
    """An arm by its angles from hanging straight down: degrees backwards and outwards, and how much the elbow folds to the front."""
    side = SIDES[side_name]
    turn = chest_rotation @ Matrix.Rotation(math.radians(backwards), 3, "X") @ Matrix.Rotation(math.radians(-side * outwards), 3, "Y")
    down = Vector((0, 0, -1))
    hinge = down.cross(Vector((-side * inwards, -1, 0))).normalized()
    upper = turn @ down
    lower = turn @ Matrix.Rotation(math.radians(elbow_bend), 3, hinge) @ down
    pose[f"arm_{side_name}"] = ("aim", upper, turn @ hinge)
    pose[f"forearm_{side_name}"] = ("aim", lower, turn @ hinge)


def arm_quaternions(pose):
    """Whole rotations of the arms and hands, to mix two poses."""
    rotations = {}
    for side_name in SIDES:
        for part in ("arm", "forearm", "hand"):
            name = f"{part}_{side_name}"
            value = pose.get(name)
            if value is None:  # the hand follows the forearm
                rotations[name] = rotations[f"forearm_{side_name}"].copy()
            else:
                rotations[name] = value[1] if value[0] == "whole" else aimed_rotation(name, *value[1:]).to_quaternion()
    return rotations


class Foot:
    """Follows the steps of one foot: planted on each footprint, and through the air from one to the next."""

    def __init__(self, steps, aside=0.0):
        self.aside = aside  # how far it swings to the left (or right, below 0) to pass the other leg
        # (lands, leaves, footprint, heading, degrees of the sole when it lands, degrees when it leaves, seconds it starts to rise)
        self.steps = steps

    def planted(self, step, seconds, heel=0.0):
        lands, leaves, footprint, heading, landing_pitch, leaving_pitch, rises = step
        pitch = landing_pitch * (1 - ease(lands, lands + 0.07, seconds)) if landing_pitch else 0.0
        if leaving_pitch and seconds > rises:
            pitch += leaving_pitch * min((seconds - rises) / (leaves - rises), 1.6) ** 1.8
        return planted_foot(footprint, heading, pitch + heel)

    def at(self, seconds, lift=0.20, fold=62.0, heel=0.0):
        """Ankle place, rotation of the foot. heel: degrees it is up besides the steps."""
        for step, next_step in zip(self.steps, [*self.steps[1:], None]):
            if seconds <= step[1] or next_step is None:
                return self.planted(step, seconds, heel)
            if seconds < next_step[0]:
                return self.flying(step, next_step, seconds, lift, fold)

    def flying(self, step, next_step, seconds, lift, fold):
        start, end = step[1], next_step[0]
        duration, progress = end - start, (seconds - start) / (end - start)
        instant = 0.004
        start_place, start_rotation = self.planted(step, start)
        end_place, end_rotation = self.planted(next_step, end)
        start_speed = (start_place - self.planted(step, start - instant)[0]) / instant
        end_speed = (self.planted(next_step, end + instant)[0] - end_place) / instant
        rest = 1 - progress
        place = ((1 + 2 * progress) * rest ** 2 * start_place + progress ** 2 * (3 - 2 * progress) * end_place
                 + duration * progress * rest * (rest * start_speed - progress * end_speed))
        height = 16 * progress ** 2 * rest ** 2 * (1.35 - 0.7 * progress)
        place.z += lift * height
        place += heading_matrix(next_step[3]) @ Vector((self.aside * height, 0, 0))
        rotation = blend_rotation(start_rotation, end_rotation, ease(0.12, 1.0, progress))
        heading = Matrix.Rotation(math.radians(step[3] + (next_step[3] - step[3]) * progress), 3, "Z")
        # the foot hangs behind the knee while it travels
        rotation = heading @ Matrix.Rotation(math.radians(fold * 16 * progress ** 2 * rest ** 2 * (1.5 - progress)), 3, "X") @ heading.inverted() @ rotation
        return place, rotation


# ---------------------------------------------------------------------- kicks
# The kicker starts at the mark, looking straight at the goal. The ball is ahead of him and to his right. All of this is written for the
# right foot: the left-footed clips are its mirror, at the end of this file.
BALL_PLACE = Vector((-0.52, -2.60, BALL_RADIUS))
CONTACT_SECONDS = 1.20
KICK_SECONDS = 2.20
# where the hips end, from the ball: every kick ends in the same place and pose, so the same clip can follow
KICK_END = Vector((0.10, -0.42))
RUN_SECONDS = (0.0, 0.12, 0.33, 0.56, 0.80, 1.05, 1.20, 1.38, 1.66, 1.94, KICK_SECONDS)
RUN_DISTANCES = (2.60, 2.575, 2.24, 1.69, 1.07, 0.46, 0.28, 0.08, -0.24, -0.41, -0.42)  # from the hips to the ball, along the run
STANDING_KICKER = standing_proud("fat", 0)  # the arms of the widest build: they are clear of the body of all three

# Everything that depends on the side the ball goes to. Sideways places are from the ball, to the left of the kicker.
#   sideways       the hips at each of RUN_SECONDS
#   plant          the ankle of the left foot next to the ball: sideways, behind it, degrees it points to the left
#   ..._heading    seconds, degrees to the left of the goal that the hips and the kicking leg turn to
#   leg_outwards   degrees the kicking leg opens at each key of KICKING_LEG
#   toes_out       seconds, degrees the kicking foot turns outwards
#   strike         the kicking foot at the contact: the center of the ball from its ankle, degrees the toes point down and to the left
#   chest_turn     seconds, degrees the chest turns on the hips
#   look           degrees the head follows the ball at the end
KICKS = {
    # Across the body: he comes from far outside, the hips turn a lot and the leg wraps around to the left.
    "left": {
        "sideways": (0.52, 0.525, 0.61, 0.71, 0.68, 0.45, 0.34, 0.25, 0.13, 0.10, 0.10),
        "plant": (0.315, 0.13, 6.0),  # sideways, behind the ball, heading

        "hips_heading": ((0, 0), (0.12, -2), (0.33, 4), (0.56, -6), (0.80, -24), (1.05, -52), (1.20, -8), (1.36, 34), (1.60, 26), (1.90, 2), (KICK_SECONDS, 0)),
        "leg_heading": ((0.90, -24), (1.05, -34), (1.20, 8), (1.36, 40), (1.60, 30), (1.80, 5)),
        "leg_outwards": (12, 14, 18, 8, -6, -4),
        "toes_out": ((0.90, 0), (1.08, 18), (1.20, 30), (1.36, 14), (1.60, 8), (1.80, 8)),
        "strike": (Vector((0.103, -0.240, 0.052)), 30.0, -22.0),
        "chest_turn": ((0, 0), (0.33, -8), (0.56, 10), (0.80, -4), (1.05, 24), (1.20, 2), (1.36, -26), (1.60, -14), (1.90, 0), (KICK_SECONDS, 0)),
        "look": 14.0,
    },
    # Straight through the ball.
    "center": {
        "sideways": (0.52, 0.52, 0.53, 0.52, 0.47, 0.36, 0.30, 0.24, 0.14, 0.10, 0.10),
        "plant": (0.285, 0.13, 0.0),

        "hips_heading": ((0, 0), (0.12, -2), (0.33, 2), (0.56, -4), (0.80, -14), (1.05, -34), (1.20, -10), (1.36, 12), (1.60, 8), (1.90, 0), (KICK_SECONDS, 0)),
        "leg_heading": ((0.90, -12), (1.05, -16), (1.20, -3), (1.36, 6), (1.60, 4), (1.80, 0)),
        "leg_outwards": (9, 11, 14, 10, 4, 3),
        "toes_out": ((0.90, 0), (1.08, 10), (1.20, 16), (1.36, 6), (1.60, 6), (1.80, 10)),
        "strike": (Vector((0.045, -0.292, 0.056)), 26.0, -14.0),
        "chest_turn": ((0, 0), (0.33, -8), (0.56, 10), (0.80, -6), (1.05, 18), (1.20, 2), (1.36, -16), (1.60, -8), (1.90, 0), (KICK_SECONDS, 0)),
        "look": 0.0,
    },
    # With the inside of the foot: he comes almost straight, the hips stay open and the leg pushes out to the right.
    "right": {
        "sideways": (0.52, 0.515, 0.47, 0.41, 0.38, 0.33, 0.29, 0.22, 0.14, 0.10, 0.10),
        "plant": (0.275, 0.14, -8.0),

        "hips_heading": ((0, 0), (0.12, -2), (0.33, 0), (0.56, -4), (0.80, -8), (1.05, -40), (1.20, -34), (1.36, -24), (1.60, -12), (1.90, 0), (KICK_SECONDS, 0)),
        "leg_heading": ((0.90, -4), (1.05, -18), (1.20, -20), (1.36, -22), (1.60, -14), (1.80, -4)),
        "leg_outwards": (9, 10, 13, 14, 13, 7),
        "toes_out": ((0.90, 0), (1.08, 40), (1.20, 62), (1.36, 46), (1.60, 14), (1.80, 12)),
        "strike": (Vector((0.174, -0.070, -0.010)), 2.0, -80.0),
        "chest_turn": ((0, 0), (0.33, -8), (0.56, 10), (0.80, -8), (1.05, 16), (1.20, 14), (1.36, 4), (1.60, 4), (1.90, 0), (KICK_SECONDS, 0)),
        "look": -14.0,
    },
}
# The kicking leg in the air. When it leaves the grass, meets the ball and lands, its angles come from where the foot has to be.
# seconds, degrees of the thigh forwards and of the knee (the degrees outwards are in each kick)
KICKING_LEG = ((1.05, -30, 88), (1.125, -4, 108), (1.235, 52, 38), (1.28, 66, 20), (1.39, 80, 10), (1.54, 56, 40))
KICKING_TOES = ((0.90, 20), (0.98, 36), (1.10, 14), (1.20, 2), (1.32, 26), (1.50, 14), (1.64, 0), (1.80, 0))
LEG_LEAVES, LEG_LANDS = 0.97, 1.70

# seconds, (degrees backwards, outwards, elbow)
KICKER_ARMS = {
    "left": ((0.0, (4, 22, 20)), (0.14, (14, 28, 52)), (0.33, (-36, 24, 88)), (0.56, (40, 37, 74)), (0.80, (-38, 26, 88)), (1.05, (38, 58, 42)),
             (1.20, (-4, 62, 36)), (1.38, (-50, 34, 48)), (1.62, (-18, 26, 34)), (1.90, (0, 24, 22)), (KICK_SECONDS, (0, 24, 20))),
    "right": ((0.0, (4, 22, 20)), (0.14, (-10, 28, 58)), (0.33, (38, 37, 74)), (0.56, (-38, 24, 90)), (0.80, (40, 37, 74)), (1.05, (-30, 36, 74)),
              (1.20, (14, 42, 52)), (1.38, (46, 44, 36)), (1.62, (24, 34, 32)), (1.90, (2, 26, 22)), (KICK_SECONDS, (0, 24, 20))),
}
STANDING_DROP = 0.0165  # a little lower than in idle: both feet reach the grass with knees that are not locked
HIPS_DROP = ((0.0, STANDING_DROP), (0.12, 0.045), (0.25, 0.046), (0.40, 0.070), (0.535, 0.044), (0.645, 0.074), (0.775, 0.048), (0.885, 0.078), (1.02, 0.066), (1.11, 0.082), (1.22, 0.048),
             (1.38, 0.030), (1.60, 0.044), (1.74, 0.062), (1.96, 0.025), (KICK_SECONDS, STANDING_DROP))
HIPS_PITCH = ((0.0, 0), (0.14, 10), (0.40, 12), (0.80, 9), (1.05, -4), (1.20, -6), (1.36, -9), (1.60, 2), (1.80, 5), (2.02, 1), (KICK_SECONDS, 0))
HIPS_ROLL = ((0.0, 0), (0.60, 0), (0.90, 2), (1.10, 12), (1.24, 12), (1.42, 6), (1.66, 0), (1.90, 0), (KICK_SECONDS, 0))
CHEST_PITCH = ((0.0, -1.3), (0.14, 7), (0.40, 8), (0.80, 7), (1.05, -2), (1.20, 12), (1.36, 22), (1.60, 12), (1.86, 2), (KICK_SECONDS, -1.3))
CHEST_ROLL = ((0.0, 1), (0.60, 0), (0.90, 0), (1.10, -4), (1.24, -5), (1.42, -3), (1.70, 0), (KICK_SECONDS, 1))
# where the face points to: down to the ball until the foot meets it, then after the ball
HEAD_PITCH = ((0.0, -1), (0.20, 6), (0.60, 10), (0.95, 20), (1.20, 24), (1.30, 20), (1.52, -2), (1.80, -3), (KICK_SECONDS, -1))


def standing_foot(side_name, hips_ground):
    """The footprint of the standing pose of idle."""
    spread, turn = next((math.radians(spread), turn) for name, spread, turn in STANDING_FEET if name == side_name)
    return Vector((hips_ground[0] + HIP_JOINTS[side_name].x - LEG_LENGTH * math.sin(spread), hips_ground[1], ankle_z)), turn


def knee_direction(side_name, hips_rotation, foot_rotation):
    return Matrix.Rotation(math.radians(SIDES[side_name] * 5), 3, "Z") @ ((hips_rotation @ FORWARD).normalized() + (foot_rotation @ FORWARD).normalized() * 0.4 + FORWARD * 0.2)


def kick_maker(direction):
    """A function of the seconds with the pose of the kick."""
    kick = KICKS[direction]
    ball_ground = Vector((BALL_PLACE.x, BALL_PLACE.y, 0))

    def from_ball(sideways, behind, height=0.0):
        return ball_ground + Vector((sideways, behind, height))

    hips_path = smooth_curve([(seconds, (BALL_PLACE.x + sideways, BALL_PLACE.y + distance)) for seconds, sideways, distance in zip(RUN_SECONDS, kick["sideways"], RUN_DISTANCES)])
    curves = {name: smooth_curve(kick[name]) for name in ("hips_heading", "leg_heading", "toes_out", "chest_turn")}
    shared = {name: smooth_curve(keys) for name, keys in (
        ("toes", KICKING_TOES), ("drop", HIPS_DROP), ("pitch", HIPS_PITCH), ("roll", HIPS_ROLL),
        ("chest_pitch", CHEST_PITCH), ("chest_roll", CHEST_ROLL), ("head_pitch", HEAD_PITCH))}
    arms = {side_name: smooth_curve(keys) for side_name, keys in KICKER_ARMS.items()}
    head_turn = smooth_curve(((0.0, 0), (0.30, -12), (1.10, -14), (1.26, -10), (1.55, kick["look"]), (1.90, kick["look"]), (KICK_SECONDS, 0)))
    standing_arms = arm_quaternions(STANDING_KICKER)

    def run_step(side_name, lands, leaves):
        """A step of the run: under the hips in the middle of the support, turned to where he runs."""
        middle = (lands + leaves) / 2
        place, ahead = hips_path(middle), hips_path(middle + 0.05) - hips_path(middle - 0.05)
        heading = flat_heading(ahead)
        aside = Matrix.Rotation(math.radians(heading), 3, "Z") @ Vector((SIDES[side_name] * 0.082, 0.045, 0))
        return (lands, leaves, Vector((place[0], place[1], ankle_z)) + aside, heading + SIDES[side_name] * 4, 0, 36, middle + 0.02)

    end_ground = from_ball(*KICK_END)
    start_left, start_right = (standing_foot(side_name, (0, 0)) for side_name in ("left", "right"))
    end_left, end_right = (standing_foot(side_name, end_ground) for side_name in ("left", "right"))
    plant_sideways, plant_behind, plant_heading = kick["plant"]
    feet = {
        "left": Foot([
            (-1, 0.27, *start_left, 0, 44, 0.12), run_step("left", 0.56, 0.735),
            (1.05, 1.70, from_ball(plant_sideways, plant_behind, ankle_z), plant_heading, -14, 52, 1.34), (2.00, 9, *end_left, 0, 0, 9)], 0.045),
        "right": Foot([
            (-1, 0.10, *start_right, 0, 26, 0.0), run_step("right", 0.33, 0.50), run_step("right", 0.80, LEG_LEAVES),
            (LEG_LANDS, 9, *end_right, -8, 0, 9)], -0.035),
    }
    strike_center, strike_pitch, strike_heading = kick["strike"]

    def strike_foot():
        """Where the ankle is and how the foot is turned at the moment it meets the ball."""
        rotation = Matrix.Rotation(math.radians(strike_heading), 3, "Z") @ Matrix.Rotation(math.radians(strike_pitch), 3, "X")
        return BALL_PLACE - rotation @ strike_center, rotation

    def body_at(seconds):
        ground = hips_path(seconds)
        hips_place = Vector((ground[0], ground[1], HIP_Z - shared["drop"](seconds)))
        return hips_place, turn_matrix(shared["pitch"](seconds), shared["roll"](seconds), curves["hips_heading"](seconds))

    def angles_to(ankle_place, seconds):
        hips_place, hips_rotation = body_at(seconds)
        return leg_angles(ankle_place - hips_place - hips_rotation @ HIP_JOINTS["right"], heading_matrix(curves["leg_heading"](seconds)), SIDES["right"])

    instant = 0.004
    strike_place, strike_rotation = strike_foot()
    leaving, landing = (angles_to(feet["right"].at(seconds)[0], seconds) for seconds in (LEG_LEAVES, LEG_LANDS))
    leaving_speed = (leaving - angles_to(feet["right"].at(LEG_LEAVES - instant)[0], LEG_LEAVES - instant)) / instant
    landing_speed = (angles_to(feet["right"].at(LEG_LANDS + instant)[0], LEG_LANDS + instant) - landing) / instant
    leg_keys = [(seconds, (thigh, outwards, knee)) for (seconds, thigh, knee), outwards in zip(KICKING_LEG, kick["leg_outwards"])]
    leg_curve = smooth_curve(sorted([(LEG_LEAVES, leaving), *leg_keys, (CONTACT_SECONDS, angles_to(strike_place, CONTACT_SECONDS)), (LEG_LANDS, landing)], key=lambda key: key[0]), leaving_speed, landing_speed)

    def pose_at(seconds):
        hips_place, hips_rotation = body_at(seconds)
        pose = {"hips": ("whole", hips_rotation.to_quaternion()), "hips_offset": hips_place - Vector((0, 0, HIP_Z))}
        # ---- legs
        for side_name, side in SIDES.items():
            hip_place = hips_place + hips_rotation @ HIP_JOINTS[side_name]
            ankle_place, foot_rotation = feet[side_name].at(seconds)
            knee_front = knee_direction(side_name, hips_rotation, foot_rotation)
            if side_name == "right" and LEG_LEAVES < seconds < LEG_LANDS:
                thigh, outwards, knee = leg_curve(seconds)
                ankle_place, air_front, air_rotation = free_leg(hip_place, heading_matrix(curves["leg_heading"](seconds)), thigh, outwards, knee, shared["toes"](seconds), curves["toes_out"](seconds), side)
                near_ball = ease(CONTACT_SECONDS - 0.09, CONTACT_SECONDS, seconds) * (1 - ease(CONTACT_SECONDS, CONTACT_SECONDS + 0.14, seconds))
                air_rotation = blend_rotation(air_rotation, strike_rotation, near_ball)
                in_air = ease(LEG_LEAVES, LEG_LEAVES + 0.12, seconds) * (1 - ease(LEG_LANDS - 0.22, LEG_LANDS, seconds))
                ground_rotation = feet["right"].planted(feet["right"].steps[-2 if seconds < CONTACT_SECONDS else -1], seconds)[1]
                foot_rotation = blend_rotation(ground_rotation, air_rotation, in_air)
                knee_front = knee_front.normalized().lerp(air_front, in_air)
            leg_pose(pose, side_name, hip_place, ankle_place, knee_front, foot_rotation)
        # ---- trunk and head
        pose["spine"] = ("turn", shared["chest_pitch"](seconds), shared["chest_roll"](seconds), curves["chest_turn"](seconds) + 3.0 * (1 - ease(0, 0.3, seconds) + ease(1.8, KICK_SECONDS, seconds)))
        chest_rotation = hips_rotation @ turn_matrix(*pose["spine"][1:])
        pose["head"] = ("whole", turn_matrix(shared["head_pitch"](seconds), -1.5 * (1 - ease(0, 0.3, seconds) + ease(1.8, KICK_SECONDS, seconds)), head_turn(seconds)).to_quaternion())
        # ---- arms
        for side_name in SIDES:
            swinging_arm(pose, side_name, chest_rotation, *arms[side_name](seconds))
        standing = 1 - ease(0.0, 0.20, seconds) + ease(1.72, KICK_SECONDS - 0.05, seconds)
        if standing > 0:
            for name, rotation in arm_quaternions(pose).items():
                pose[name] = ("whole", rotation.slerp(nearest_turn(rotation, standing_arms[name]), standing))
        return pose

    return pose_at


def exported_place(place):
    """A place of Blender in the axes of the GLB."""
    return [round(value, 4) + 0.0 for value in (place[0], place[2], -place[1])]  # + 0.0: no -0.0 in the file


# name -> seconds, pose_at (seconds -> pose) and what the frontend has to know about it (extras of the clip in the GLB)
PENALTY_CLIPS = {}
for direction in KICKS:
    PENALTY_CLIPS[f"penalty_kick_{direction}"] = {"seconds": KICK_SECONDS, "pose_at": kick_maker(direction), "extras": {
        "ballContactSeconds": CONTACT_SECONDS, "ballPlace": exported_place(BALL_PLACE), "endPlace": exported_place((BALL_PLACE.x + KICK_END.x, BALL_PLACE.y + KICK_END.y, 0))}}

# ----------------------------------------------------------------- goalkeeper
# The goalkeeper stands in the middle of the goal, looking at the kicker. Sides are the kicker's, like in the frontend: his
# right is +X here, where the goalkeeper has his own left hand. Only the dive to the right is written: the other is its mirror.
#
# Where his hands go is written as the ball each of them would hold: its center, the direction from it to the palm and where the
# fingers point. When both hold the same ball, that ball is always at the same place of both hands (see HELD_BALL).
PALM_ALONG, PALM_GAP = 0.09, 0.167  # from the wrist to the palm, and from there to the center of the ball (the gloves are thick)
# The center of a held ball in the space of each hand bone, for the frontend: the same place from both hands.
HELD_BALL = {f"heldBallIn{side_name.capitalize()}Hand": [round(value, 4) for value in rest_rotation[f"hand_{side_name}"].inverted() @ (
    rest_direction[f"hand_{side_name}"] * PALM_ALONG + rest_direction[f"hand_{side_name}"].cross(FORWARD) * SIDES[side_name] * PALM_GAP)] for side_name in SIDES}
CHEST_START = Vector(BONE_DEFINITIONS["spine"][0]) - Vector(BONE_DEFINITIONS["hips"][0])
SHOULDERS = {side_name: Vector(BONE_DEFINITIONS[f"arm_{side_name}"][0]) - Vector(BONE_DEFINITIONS["spine"][0]) for side_name in SIDES}
UPPER_ARM_LENGTH, LOWER_ARM_LENGTH = (elbow - shoulder).length, (wrist - elbow).length
LONGEST_ARM, SOFT_ARM = 0.995, 0.96  # like the legs: how much of its length an arm uses, and from where on it gets there slowly
ARM_STRETCH = 0.28
SHOULDER_RISE = 0.05  # how much the shoulders go up with the arms fully stretched


def body_matrix(roll, twist, pitch):
    """Degrees he falls to his left, turns around his own length to his left and bends forwards."""
    return Matrix.Rotation(math.radians(roll), 3, "Y") @ Matrix.Rotation(math.radians(twist), 3, "Z") @ Matrix.Rotation(math.radians(pitch), 3, "X")


def catching_arm(pose, side_name, chest_rotation, hand, elbow_side, stretch):
    """The arm that holds a ball. hand: nine numbers, the center of the ball, the way to the palm and the fingers (from the chest).

    stretch: his head is big and his arms are short, so in a dive they get this much longer (a fraction) to pass the head.
    """
    center, away, fingers = (Vector(hand[start:start + 3]) for start in (0, 3, 6))
    away.normalize()
    fingers = (fingers - away * fingers.dot(away)).normalized()
    shoulder_offset = Vector((0, 0, SHOULDER_RISE * stretch / ARM_STRETCH))
    upper_length, lower_length = UPPER_ARM_LENGTH * (1 + stretch), LOWER_ARM_LENGTH * (1 + stretch)
    reach = center + away * PALM_GAP - fingers * PALM_ALONG - SHOULDERS[side_name] - shoulder_offset
    longest, soft = (upper_length + lower_length) * LONGEST_ARM, (upper_length + lower_length) * SOFT_ARM
    distance = reach.length if reach.length < soft else longest - (longest - soft) * math.exp((soft - reach.length) / (longest - soft))
    direction = reach.normalized()
    elbow_side = Vector(elbow_side)
    elbow_side = (elbow_side - direction * elbow_side.dot(direction)).normalized()
    share = (upper_length ** 2 - lower_length ** 2 + distance ** 2) / (2 * distance)
    upper = direction * share + elbow_side * math.sqrt(max(upper_length ** 2 - share ** 2, 0.0))
    lower = (direction * distance - upper).normalized()
    upper.normalize()
    hinge, palm_hinge = elbow_side.cross(direction), -SIDES[side_name] * away
    # the turn of the hand is shared by the whole arm, so the sleeve never wrings
    turned_hinge = fingers.rotation_difference(lower) @ palm_hinge
    twist = math.atan2(lower.dot(hinge.cross(turned_hinge)), hinge.dot(turned_hinge))
    for part, bone_direction, bone_hinge in (("arm", upper, Matrix.Rotation(twist * 0.2, 3, upper) @ hinge), ("forearm", lower, Matrix.Rotation(twist * 0.6, 3, lower) @ hinge), ("hand", fingers, palm_hinge)):
        pose[f"{part}_{side_name}"] = ("aim", chest_rotation @ bone_direction, chest_rotation @ bone_hinge)
    if stretch > 0:
        pose[f"arm_{side_name}_offset"] = shoulder_offset
        for part, parent_part in (("forearm", "arm"), ("hand", "forearm")):
            start, end = (Vector(BONE_DEFINITIONS[f"{name}_{side_name}"][0]) for name in (parent_part, part))
            pose[f"{part}_{side_name}_offset"] = (end - start) * stretch


def both_hands(center, away, fingers):
    """The same place for both hands, as in a mirror: numbers for the left one."""
    return {"left": (*center, *away, *fingers), "right": tuple(value * sign for value, sign in zip((*center, *away, *fingers), (-1, 1, 1) * 3))}


# seconds -> values of everything he moves; "hands" and "elbows" are keys for each side
READY = {
    "hips": (0.0, 0.0, 0.705), "turn": (0, 0, 15), "chest": (10, 0, 0), "head": (0, 0, 3),
    "hands": both_hands((0.37, -0.40, 0.15), (-0.12, 1.0, 0.10), (0.34, -0.20, 0.92)), "elbows": {"left": (0.7, 0.5, -0.5), "right": (-0.7, 0.5, -0.5)},
}
READY_FEET = {"left": (Vector((0.27, 0.03, ankle_z)), 14), "right": (Vector((-0.27, 0.03, ankle_z)), -14)}


def keeper_maker(channels, feet, air_legs=None, lift=0.09):
    """A function of the seconds with the pose of the goalkeeper. channels: name -> keys; feet: side -> Foot; air_legs: side -> keys after the last step
    (degrees the thigh goes forwards and outwards from the hips, the knee bends and the toes point down)."""
    curves = {name: smooth_curve(keys) for name, keys in channels.items() if name not in ("hands", "elbows")}
    hands, elbows = ({side_name: smooth_curve(keys) for side_name, keys in channels[name].items()} for name in ("hands", "elbows"))
    heels, knees, stretch = (curves.get(name, lambda seconds, still=still: still) for name, still in (("heels", 0.0), ("knees", (0.0, 0.0, 0.0)), ("stretch", 0.0)))
    legs_in_air = {}

    def body_at(seconds):
        return Vector(curves["hips"](seconds)), body_matrix(*curves["turn"](seconds))

    def leg_state(side_name, seconds):
        hips_place, hips_rotation = body_at(seconds)
        ankle_place = feet[side_name].at(seconds, lift, 12)[0]
        return leg_angles(ankle_place - hips_place - hips_rotation @ HIP_JOINTS[side_name], hips_rotation, SIDES[side_name])

    for side_name, keys in (air_legs or {}).items():
        leaves = feet[side_name].steps[-1][1] if feet else None
        if leaves is None:
            legs_in_air[side_name] = (-1, smooth_curve(keys))
            continue
        instant = 0.004
        start = leg_state(side_name, leaves)
        start_speed = (start - leg_state(side_name, leaves - instant)) / instant
        legs_in_air[side_name] = (leaves, smooth_curve([(leaves, (*start, 0.0)), *keys], (*start_speed, 0.0)))

    def pose_at(seconds):
        hips_place, hips_rotation = body_at(seconds)
        chest_rotation = hips_rotation @ turn_matrix(*curves["chest"](seconds))
        pose = {"hips": ("whole", hips_rotation.to_quaternion()), "hips_offset": hips_place - Vector((0, 0, HIP_Z)),
                "spine": ("whole", chest_rotation.to_quaternion()), "head": ("whole", body_matrix(*curves["head"](seconds)).to_quaternion())}
        for side_name, side in SIDES.items():
            hip_place = hips_place + hips_rotation @ HIP_JOINTS[side_name]
            leaves, air_curve = legs_in_air.get(side_name, (math.inf, None))
            ankle_place, foot_rotation, knee_front = None, None, None
            if feet and seconds < leaves + 0.15:
                ankle_place, foot_rotation = feet[side_name].at(seconds, lift, 12, heels(seconds))
                knee_front = (hips_rotation @ FORWARD).normalized() + (foot_rotation @ FORWARD).normalized() * 0.8 + FORWARD * 0.2 + Vector((side * 0.15, 0, 0)) + Vector(knees(seconds))
            if seconds > leaves:
                forwards, outwards, knee, toes = air_curve(seconds)
                ankle_place, air_front, air_rotation = free_leg(hip_place, hips_rotation, forwards, outwards, knee, toes, 0, side)
                in_air = ease(leaves, leaves + 0.15, seconds)
                foot_rotation = air_rotation if foot_rotation is None else blend_rotation(foot_rotation, air_rotation, in_air)
                knee_front = air_front if knee_front is None else knee_front.normalized().lerp(air_front, in_air)
            leg_pose(pose, side_name, hip_place, ankle_place, knee_front, foot_rotation)
            catching_arm(pose, side_name, chest_rotation, hands[side_name](seconds), elbows[side_name](seconds), max(0.0, stretch(seconds)))
        return pose

    return pose_at


def mirrored(pose_at):
    """The same movement to the other side."""
    def mirrored_pose_at(seconds):
        result = {}
        for name, value in pose_at(seconds).items():
            other_name = name.replace("left", "RIGHT").replace("right", "left").replace("RIGHT", "right")
            if name.endswith("_offset"):
                result[other_name] = other_side(value)
                continue
            if name.endswith("_size"):
                result[other_name] = value
                continue
            if value[0] == "turn":
                result[other_name] = ("turn", value[1], -value[2], -value[3])
                continue
            rotation = aimed_rotation(name, *value[1:]).to_quaternion() if value[0] == "aim" else value[1]
            result[other_name] = ("bend" if value[0] == "bend" else "whole", Quaternion((rotation.w, rotation.x, -rotation.y, -rotation.z)))
        return result
    return mirrored_pose_at


def ball_from_chest(channels, seconds):
    """Where the ball of the left hand is, from the hips, in character space."""
    chest_rotation = body_matrix(*smooth_curve(channels["turn"])(seconds)) @ turn_matrix(*smooth_curve(channels["chest"])(seconds))
    return body_matrix(*smooth_curve(channels["turn"])(seconds)) @ CHEST_START + chest_rotation @ Vector(smooth_curve(channels["hands"]["left"])(seconds)[:3])


# ---- waiting: he bounces on his knees and moves his weight from one foot to the other
WAIT_SECONDS = 1.6


def waiting(seconds):
    turn = 2 * math.pi * seconds / WAIT_SECONDS
    sway, bounce = math.sin(turn), 0.5 - 0.5 * math.cos(2 * turn)
    hands = {side_name: numpy.array(values) + numpy.array((0.012 * sway, -0.012 * bounce, 0.035 * bounce + 0.012 * side * sway, *(0,) * 6))
             for (side_name, values), side in zip(READY["hands"].items(), (1, -1))}
    channels = {
        "hips": (0.055 * sway, -0.008 * bounce, 0.705 - 0.028 * bounce), "turn": (1.5 * sway, 2.0 * sway, 15 + 2 * bounce),
        "chest": (10 + 1.5 * bounce, 1.5 * sway, -1.5 * sway), "head": (1.0 * sway, 0, 3 + bounce)}
    still = {name: ((0, value), (1, value)) for name, value in channels.items()}
    still["hands"] = {side_name: ((0, tuple(value)), (1, tuple(value))) for side_name, value in hands.items()}
    still["elbows"] = {side_name: ((0, value), (1, value)) for side_name, value in READY["elbows"].items()}
    return keeper_maker(still, STANDING_FEET_OF_KEEPER)(0.5)


STANDING_FEET_OF_KEEPER = {side_name: Foot([(-1, 9, *place, 0, 0, 9)]) for side_name, place in READY_FEET.items()}

# ---- dive to the right of the kicker
TOUCH_SECONDS, DIVE_SECONDS = 0.60, 1.20
SAVE_POINT = Vector((2.75, -0.42, 1.15))  # the center of the ball when the gloves close around it
HOLDING_LEFT, HOLDING_RIGHT = (0.74, 0.62, -0.25, -0.12, -0.20, 1.0), (-0.74, 0.62, -0.25, 0.12, -0.20, 1.0)
# the ball between the stretched arms, from the chest
STRETCHED = ((TOUCH_SECONDS, (0.02, -0.28, 1.09)), (0.74, (0.01, -0.29, 1.08)), (0.92, (0.0, -0.31, 1.05)), (1.06, (0.0, -0.32, 1.04)), (DIVE_SECONDS, (0.0, -0.32, 1.04)))
DIVE = {
    "turn": ((0, (0, 0, 15)), (0.10, (1, 3, 22)), (0.22, (15, 9, 20)), (0.36, (43, 10, 8)), (0.48, (62, 6, -3)), (TOUCH_SECONDS, (75, 2, -8)), (0.74, (85, 0, -4)),
             (0.90, (91, 5, 2)), (1.05, (93, 9, 4)), (DIVE_SECONDS, (93, 9, 4))),
    "chest": ((0, (10, 0, 0)), (0.10, (14, -4, 4)), (0.22, (9, -9, 8)), (0.36, (0, -4, 0)), (0.48, (-6, 4, -4)), (TOUCH_SECONDS, (-8, 6, -4)), (0.74, (-5, 0, -2)),
              (0.90, (0, -7, 0)), (1.05, (3, -8, 0)), (DIVE_SECONDS, (3, -8, 0))),
    "head": ((0, (0, 0, 3)), (0.12, (3, 10, 5)), (0.36, (34, 16, 0)), (TOUCH_SECONDS, (81, 8, -20)), (0.90, (88, 8, 0)), (1.05, (86, 8, 2)), (DIVE_SECONDS, (86, 8, 2))),
    "hands": {
        "left": ((0, READY["hands"]["left"]), (0.12, (0.44, -0.36, 0.02, 0.0, 1.0, 0.2, 0.55, -0.4, 0.6)), (0.24, (0.50, -0.32, 0.42, 0.35, 0.95, 0.0, 0.5, -0.2, 0.8)),
                 (0.38, (0.26, -0.34, 0.90, 0.62, 0.78, -0.15, 0.1, -0.2, 1.0)), (0.50, (0.04, -0.30, 1.05, *HOLDING_LEFT)), *((seconds, (*place, *HOLDING_LEFT)) for seconds, place in STRETCHED)),
        "right": ((0, READY["hands"]["right"]), (0.12, (-0.30, -0.42, 0.02, 0.1, 1.0, 0.2, -0.3, -0.4, 0.7)), (0.24, (-0.12, -0.44, 0.36, -0.2, 0.98, 0.0, 0.1, -0.25, 0.9)),
                  (0.38, (-0.10, -0.45, 0.78, -0.55, 0.82, -0.15, 0.1, -0.25, 1.0)), (0.50, (0.0, -0.36, 1.03, *HOLDING_RIGHT)), *((seconds, (*place, *HOLDING_RIGHT)) for seconds, place in STRETCHED)),
    },
    "elbows": {
        "left": ((0, READY["elbows"]["left"]), (0.24, (0.6, 0.5, -0.6)), (0.42, (1.0, -0.2, -0.2)), (TOUCH_SECONDS, (1.0, -0.4, 0.0)), (0.88, (0.05, -1.0, 0.0)), (DIVE_SECONDS, (0.05, -1.0, 0.0))),
        "right": ((0, READY["elbows"]["right"]), (0.24, (-0.7, 0.3, -0.6)), (0.42, (-1.0, -0.2, -0.2)), (TOUCH_SECONDS, (-1.0, -0.4, 0.0)), (0.88, (-1.0, -0.4, 0.0)), (DIVE_SECONDS, (-1.0, -0.4, 0.0))),
    },
    "stretch": ((0, 0), (0.24, 0), (0.50, ARM_STRETCH), (0.94, ARM_STRETCH), (1.12, ARM_STRETCH * 0.8), (DIVE_SECONDS, ARM_STRETCH * 0.8)),
}
touch_hips = SAVE_POINT - ball_from_chest(DIVE, TOUCH_SECONDS)
DIVE["hips"] = ((0, READY["hips"]), (0.10, (0.03, -0.01, 0.635)), (0.22, (0.24, -0.05, 0.66)), (0.36, (0.66, -0.19, 0.80)), (0.48, (1.09, -0.335, 0.91)), (TOUCH_SECONDS, tuple(touch_hips)),
                (0.74, (touch_hips.x + 0.38, touch_hips.y - 0.045, 0.77)), (0.89, (touch_hips.x + 0.56, touch_hips.y - 0.05, 0.27)), (1.03, (touch_hips.x + 0.61, touch_hips.y - 0.05, 0.23)),
                (DIVE_SECONDS, (touch_hips.x + 0.62, touch_hips.y - 0.05, 0.23)))
DIVE_FEET = {
    "left": Foot([(-1, 0.06, *READY_FEET["left"], 0, 10, 0.0), (0.20, 0.39, Vector((0.66, 0.0, ankle_z)), 38, 0, 50, 0.27)]),
    "right": Foot([(-1, 0.235, *READY_FEET["right"], 0, 44, 0.08)]),
}
# forwards, outwards, knee, toes down
DIVE_LEGS = {
    "left": ((0.50, (-14, 8, 26, 34)), (TOUCH_SECONDS, (-8, 9, 22, 38)), (0.76, (8, 6, 34, 30)), (0.94, (30, 3, 58, 20)), (1.09, (36, 2, 64, 18)), (DIVE_SECONDS, (36, 2, 64, 18))),
    "right": ((0.47, (30, 20, 66, 30)), (0.58, (38, 27, 74, 32)), (0.75, (30, 22, 66, 30)), (0.93, (24, 5, 60, 22)), (1.09, (26, -5, 62, 20)), (DIVE_SECONDS, (26, -5, 62, 20))),
}

dive_right = keeper_maker(DIVE, DIVE_FEET, DIVE_LEGS)


def last_values(channels):
    """The end of a movement, to start the next one from there."""
    ends = {name: keys[-1][1] for name, keys in channels.items() if name not in ("hands", "elbows")}
    return {**ends, **{name: {side_name: keys[-1][1] for side_name, keys in channels[name].items()} for name in ("hands", "elbows")}}


def going_on(start, end_seconds, keys):
    """Channels that leave the values of start and go through keys (name -> keys, or side -> keys); what has no keys stays still."""
    channels = {}
    for name, value in start.items():
        if name in ("hands", "elbows"):
            channels[name] = {side_name: ((0, side_value), *keys.get(name, {}).get(side_name, ((end_seconds, side_value),))) for side_name, side_value in value.items()}
        else:
            channels[name] = ((0, value), *keys.get(name, ((end_seconds, value),)))
    return channels


def both_sides(keys):
    """Keys of the left hand (or elbow) and their mirror for the right one."""
    return {"left": tuple(keys), "right": tuple((seconds, tuple(value * (-1 if index % 3 == 0 else 1) for index, value in enumerate(values))) for seconds, values in keys)}


# ---- catching in the middle: a short jump, then the ball goes to the chest
CATCH_SECONDS = 1.40
CATCH_POINT = Vector((0.0, -0.52, 1.30))
HUG = (0.0, -0.272, 0.25, 0.70, -0.71, 0.0, -0.42, -0.42, 0.80)  # the gloves cover the front of the ball
CATCH = {
    "turn": ((0, (0, 0, 15)), (0.13, (0, 0, 25)), (0.36, (0, 0, 7)), (TOUCH_SECONDS, (0, 0, -3)), (0.80, (0, 0, 12)), (0.94, (0, 0, 17)), (1.22, (0, 0, 3)), (CATCH_SECONDS, (0, 0, 3))),
    "chest": ((0, (10, 0, 0)), (0.13, (16, 0, 0)), (0.36, (2, 0, 0)), (TOUCH_SECONDS, (-4, 0, 0)), (0.80, (10, 0, 0)), (0.94, (15, 0, 0)), (1.22, (4, 0, 0)), (CATCH_SECONDS, (4, 0, 0))),
    "head": ((0, (0, 0, 3)), (0.13, (0, 0, 4)), (0.36, (0, 0, -6)), (TOUCH_SECONDS, (0, 0, 4)), (0.92, (0, 0, 20)), (1.25, (0, 0, 2)), (CATCH_SECONDS, (0, 0, 2))),
    "hands": both_sides((
        (0, READY["hands"]["left"]), (0.14, (0.42, -0.34, 0.02, 0.0, 1.0, 0.2, 0.4, -0.4, 0.7)), (0.36, (0.18, -0.44, 0.28, 0.45, 0.88, 0.0, 0.0, -0.25, 0.95)),
        (0.52, (0.0, -0.46, 0.31, 0.62, 0.76, -0.12, -0.2, -0.2, 0.95)), (TOUCH_SECONDS, (0.0, -0.46, 0.31, 0.66, 0.73, -0.12, -0.2, -0.2, 0.95)),
        (0.74, (0.0, -0.37, 0.27, 0.98, 0.10, -0.05, -0.15, -0.55, 0.80)), (0.90, (0.0, -0.285, 0.20, 0.72, -0.68, 0.04, -0.55, -0.55, 0.62)), (1.05, HUG), (CATCH_SECONDS, HUG))),
    "elbows": both_sides(((0, READY["elbows"]["left"]), (0.36, (0.9, 0.2, -0.7)), (TOUCH_SECONDS, (0.9, 0.2, -0.7)), (0.95, (1.0, 0.3, -0.5)), (CATCH_SECONDS, (1.0, 0.3, -0.5)))),
}
catch_hips = CATCH_POINT - ball_from_chest(CATCH, TOUCH_SECONDS)
CATCH["hips"] = ((0, READY["hips"]), (0.13, (0, -0.01, 0.60)), (0.36, (0, -0.02, 0.80)), (TOUCH_SECONDS, tuple(catch_hips)), (0.80, (0, -0.03, 0.72)), (0.94, (0, -0.02, 0.655)), (1.22, (0, 0.0, 0.752)), (CATCH_SECONDS, (0, 0.0, 0.752)))
CATCH_FEET = {side_name: Foot([(-1, 0.38, *place, 0, 46, 0.22), (0.78, 9, *place, 24, 0, 9)]) for side_name, place in READY_FEET.items()}

# ---- holding the ball on his feet (after the catch)
SAVE_SECONDS = BREATH_SECONDS


def holding_ball(seconds):
    breath = breath_amount(seconds)
    values = last_values(CATCH)
    moved = {name: numpy.array(values[name]) + numpy.array(change) * breath for name, change in (("hips", (0, 0, 0.004)), ("chest", (-1.5, 0, 0)), ("head", (0, 0, -1.0)))}
    channels = {name: ((0, tuple(moved.get(name, value))), (1, tuple(moved.get(name, value)))) for name, value in values.items() if name not in ("hands", "elbows")}
    channels.update({name: {side_name: ((0, value), (1, value)) for side_name, value in values[name].items()} for name in ("hands", "elbows")})
    return keeper_maker(channels, STANDING_FEET_OF_KEEPER)(0.5)


# ---- after a dive with the ball: he pulls it to the chest and curls around it
CURL_SECONDS = 1.20
CURLED_LEFT = (-0.069, -0.358, 0.231, 0.849, -0.432, 0.305, 0.746, -0.367, 0.555)  # this arm lies on the grass
CURLED_RIGHT = (-0.069, -0.358, 0.231, -0.703, -0.112, -0.702, 0.459, -0.839, -0.293)
CURL_LEGS = {
    "left": ((0, DIVE_LEGS["left"][-1][1]), (0.50, (74, 2, 104, 14)), (0.80, (78, 2, 108, 14)), (CURL_SECONDS, (78, 2, 108, 14))),
    "right": ((0, DIVE_LEGS["right"][-1][1]), (0.50, (58, -4, 92, 16)), (0.80, (62, -4, 98, 16)), (CURL_SECONDS, (62, -4, 98, 16))),
}
CURL = going_on(last_values(DIVE), CURL_SECONDS, {
    "hips": ((0.45, (DIVE["hips"][-1][1][0] + 0.03, DIVE["hips"][-1][1][1], 0.23)), (CURL_SECONDS, (DIVE["hips"][-1][1][0] + 0.03, DIVE["hips"][-1][1][1], 0.23))),
    "chest": ((0.45, (20, -7, 0)), (0.80, (24, -7, 0)), (CURL_SECONDS, (24, -7, 0))),
    "head": ((0.45, (86, 8, 34)), (0.80, (86, 8, 38)), (CURL_SECONDS, (86, 8, 38))),
    "stretch": ((0.40, 0.045), (CURL_SECONDS, 0.045)),
    "hands": {"left": ((0.22, (-0.04, -0.44, 0.66, 0.94, 0.10, -0.10, -0.1, -0.35, 0.90)), (0.44, (-0.10, -0.47, 0.33, 0.95, -0.20, -0.05, 0.40, -0.48, 0.70)), (0.66, CURLED_LEFT), (CURL_SECONDS, CURLED_LEFT)),
              "right": ((0.22, (-0.04, -0.44, 0.66, -0.94, 0.20, -0.20, 0.1, -0.5, 0.85)), (0.44, (-0.10, -0.47, 0.33, -0.87, -0.25, -0.35, 0.15, -0.78, 0.20)), (0.66, CURLED_RIGHT), (CURL_SECONDS, CURLED_RIGHT))},
    "elbows": {"left": ((0.15, (0.09, -0.60, -0.79)), (0.30, (0.13, 0.42, -0.90)), (0.46, (0.18, 0.22, -0.96)), (0.70, (0.128, -0.059, -0.99)), (CURL_SECONDS, (0.128, -0.059, -0.99))), "right": ((0.36, (-0.9, -0.3, -0.2)), (0.66, (-0.506, -0.202, -0.839)), (CURL_SECONDS, (-0.506, -0.202, -0.839)))},
})

# ---- beaten on his feet: the arms fall, he sinks to his knees and the head drops
BEATEN_SECONDS = 1.60
KNEELING_HANDS = (0.265, -0.31, -0.42, 0.10, 0.10, 1.0, -0.25, -0.95, -0.1)  # flat on the thighs
BEATEN = going_on({**READY, "heels": 0.0, "knees": (0.0, 0.0, 0.0)}, BEATEN_SECONDS, {
    "hips": ((0.26, (0, 0.03, 0.765)), (0.48, (0, -0.02, 0.70)), (0.86, (0, -0.52, 0.355)), (1.04, (0, -0.50, 0.325)), (BEATEN_SECONDS, (0, -0.49, 0.318))),
    "turn": ((0.26, (0, 0, 0)), (0.48, (0, 0, 4)), (0.86, (0, 0, 6)), (1.10, (0, 0, 10)), (BEATEN_SECONDS, (0, 0, 12))),
    "chest": ((0.26, (-4, 0, 0)), (0.48, (2, 0, 0)), (0.86, (6, 0, 0)), (1.12, (20, 0, 0)), (BEATEN_SECONDS, (24, 0, 0))),
    "head": ((0.26, (0, 0, -14)), (0.50, (0, 0, -8)), (0.88, (0, 0, 14)), (1.18, (0, 0, 40)), (BEATEN_SECONDS, (0, 0, 42))),
    "heels": ((0.30, 0), (0.86, 82), (1.0, 84), (BEATEN_SECONDS, 84)),
    "knees": ((0.30, (0, 0, 0)), (0.80, (0, -1.0, -2.5)), (BEATEN_SECONDS, (0, -1.0, -2.5))),
    "hands": both_sides(((0.26, (0.36, -0.30, 0.0, -0.3, 0.6, 0.6, 0.4, -0.5, 0.3)), (0.55, (0.34, -0.24, -0.22, -0.3, 0.3, 0.9, 0.2, -0.8, -0.2)), (0.92, (0.30, -0.26, -0.40, 0.0, 0.2, 1.0, -0.1, -0.9, -0.2)), (1.15, KNEELING_HANDS), (BEATEN_SECONDS, KNEELING_HANDS))),
    "elbows": both_sides(((0.30, (0.8, 0.5, -0.2)), (1.0, (1.0, 0.4, 0.0)), (BEATEN_SECONDS, (1.0, 0.4, 0.0)))),
})

# ---- beaten after a dive: the face goes down to the grass and the upper hand hits it twice
DESPAIR_SECONDS = 1.60
DESPAIR_LEGS = {
    "left": ((0, DIVE_LEGS["left"][-1][1]), (0.55, (22, 2, 44, 24)), (DESPAIR_SECONDS, (22, 2, 44, 24))),
    "right": ((0, DIVE_LEGS["right"][-1][1]), (0.55, (34, 6, 66, 24)), (0.80, (32, 6, 62, 24)), (DESPAIR_SECONDS, (32, 6, 62, 24))),
}
DESPAIR_TURN, DESPAIR_CHEST = (93, 17, 4), (4, -8, 0)


def palm_down(aside, height, fingers):
    """A hand of the lying goalkeeper with the palm to the grass. aside: from where the chest starts, along the goal and towards the kicker."""
    chest_start = body_matrix(*DESPAIR_TURN) @ CHEST_START
    chest_rotation = body_matrix(*DESPAIR_TURN) @ turn_matrix(*DESPAIR_CHEST)
    palm = Vector((chest_start.x + aside[0], chest_start.y - aside[1], height + 0.053 - DIVE["hips"][-1][1][2]))
    return tuple(value for vector in (palm - UP * PALM_GAP - chest_start, UP, Vector(fingers)) for value in chest_rotation.inverted() @ vector)


GRASS, RAISED = palm_down((0.53, 0.40), 0.0, (0.8, -0.5, 0)), palm_down((0.40, 0.44), 0.34, (0.8, -0.5, 0.4))
LOWER_HAND = (0.154, -0.698, 0.409, -0.956, 0.291, 0.041, 0.006, -0.120, 0.993)  # on the grass, in front of the face

DESPAIR = going_on(last_values(DIVE), DESPAIR_SECONDS, {
    "turn": ((0.50, DESPAIR_TURN), (DESPAIR_SECONDS, DESPAIR_TURN)),
    "chest": ((0.25, (-4, -9, 0)), (0.55, DESPAIR_CHEST), (DESPAIR_SECONDS, DESPAIR_CHEST)),
    "head": ((0.25, (80, 6, -4)), (0.62, (85, 43, 6.5)), (DESPAIR_SECONDS, (85, 43, 6.5))),
    "stretch": ((0.60, 0.09), (DESPAIR_SECONDS, 0.09)),
    "hands": {"left": ((0.20, (-0.087, -0.498, 0.851, -0.131, 0.979, -0.156, 0.50, 0.12, 2.02)), (0.40, (0.115, -0.562, 0.666, *LOWER_HAND[3:6], 1.13, 0.45, 3.04)), (0.76, LOWER_HAND), (DESPAIR_SECONDS, LOWER_HAND)),
              "right": ((0.32, RAISED), (0.50, RAISED), (0.64, GRASS), (0.72, GRASS), (0.90, RAISED), (1.06, GRASS), (DESPAIR_SECONDS, GRASS))},
    "elbows": {"left": ((0.24, (0.41, 0.05, -0.91)), (0.46, (0.12, -0.84, -0.53)), (0.70, (0.17, 0.03, -0.98)), (DESPAIR_SECONDS, (0.17, 0.03, -0.98))), "right": ((0.30, (-1.0, 0.4, -0.3)), (DESPAIR_SECONDS, (-1.0, 0.4, -0.3)))},
})

# ---- the kicker after his kick: he breathes where the kick left him
WATCH_SECONDS = BREATH_SECONDS


def breathing_at(hips_ground):
    """A function of the seconds with the pose in which every kick starts and ends, breathing at a place of the grass."""

    def pose_at(seconds):
        pose = standing_proud("fat", seconds, look=lambda moment: 0.0)
        breath = pose["hips_offset"][2] - STANDING_KICKER["hips_offset"][2]
        pose["hips_offset"] = Vector((*hips_ground, breath - STANDING_DROP))
        hips_place = pose["hips_offset"] + Vector((0, 0, HIP_Z))
        for side_name in SIDES:
            foot_rotation = heading_matrix(standing_foot(side_name, hips_ground)[1])
            leg_pose(pose, side_name, hips_place + HIP_JOINTS[side_name], standing_foot(side_name, hips_ground)[0], knee_direction(side_name, Matrix.Identity(3), foot_rotation), foot_rotation)
        return pose

    return pose_at


def add_clip(name, seconds, pose_at, **extras):
    PENALTY_CLIPS[name] = {"seconds": seconds, "pose_at": pose_at, "extras": extras}


def add_both_sides(name, seconds, pose_at, ball_place=None, **extras):
    """Written for the right of the kicker. ball_place: where the gloves meet the ball."""
    for side_name, side in (("right", 1), ("left", -1)):
        if ball_place is not None:
            extras["ballTouchPlace"] = exported_place((ball_place.x * side, ball_place.y, ball_place.z))
        add_clip(name.format(side_name), seconds, pose_at if side == 1 else mirrored(pose_at), **extras)


add_clip("kicker_watch", WATCH_SECONDS, breathing_at(BALL_PLACE.xy + KICK_END))
add_clip("keeper_wait", WAIT_SECONDS, waiting)
add_both_sides("keeper_dive_{}", DIVE_SECONDS, dive_right, SAVE_POINT, ballTouchSeconds=TOUCH_SECONDS, **HELD_BALL)
add_clip("keeper_jump_center", CATCH_SECONDS, keeper_maker(CATCH, CATCH_FEET, lift=0.15), ballTouchSeconds=TOUCH_SECONDS, ballTouchPlace=exported_place(CATCH_POINT), **HELD_BALL)
add_clip("keeper_save_pose", SAVE_SECONDS, holding_ball, **HELD_BALL)
add_both_sides("keeper_save_pose_{}", CURL_SECONDS, keeper_maker(CURL, None, CURL_LEGS), **HELD_BALL)
add_clip("keeper_beaten", BEATEN_SECONDS, keeper_maker(BEATEN, STANDING_FEET_OF_KEEPER))
add_both_sides("keeper_beaten_{}", DESPAIR_SECONDS, keeper_maker(DESPAIR, None, DESPAIR_LEGS))

# ----------------------------------------------------------------- the builds
# The frontend makes the legs of the lean and of the fat kicker thinner and thicker with the size of the leg bones. The bent shin and
# the boot below get it askew. With the angles of the medium build the boots would float 3 cm over the grass or sink into it, and the
# kick would miss the ball or go through it. So these builds have their own version of each clip, as they have of idle.
LEG_GIRTHS = {"lean": 0.92, "fat": 1.10}  # BUILD_BONE_SCALES in Avatar3dModel.tsx, across the bone
RIGHT = FORWARD.cross(UP)
SHIN_STIFFNESS = 25.0  # degrees: where the size of the shin can do little for the boot, it does less and not more


def nearest_of_boot(place):
    """The point of the right boot that is nearest to a place. Both are seen from the ankle of the resting pose."""
    bpy.context.view_layer.update()
    # Blender does not move the boots that are hidden. The one that is visible is as thick as the others.
    boot, = (child for child in armature_object.children if child.parent_bone == "foot_right" and child.name.split(".")[0] == "Boot" and child.visible_get())
    posed_foot = armature_object.matrix_world @ pose_bones["foot_right"].matrix
    to_ankle = Matrix.Translation(-Vector(BONE_DEFINITIONS["foot_right"][0])) @ armature.bones["foot_right"].matrix_local @ posed_foot.inverted() @ boot.matrix_world
    tree = BVHTree.FromPolygons([to_ankle @ vertex.co for vertex in boot.data.vertices], [polygon.vertices[:] for polygon in boot.data.polygons])
    return tree.find_nearest(place)[0]


def turned_to(rotation, direction, new_direction):
    """The rotation, with the least turn that brings one of its directions to another one."""
    return (rotation @ direction).rotation_difference(new_direction).to_matrix() @ rotation


def slant_of_sole(parent, foot):
    """Degrees between the sides of a boot and a right angle to its length, when it hangs on parent and has to point and lie like foot."""
    ahead = (parent.inverted() @ foot @ FORWARD).normalized()
    side = parent.inverted() @ foot @ RIGHT
    return math.degrees(math.asin((parent @ (side - ahead * ahead.dot(side))).normalized().dot(foot @ FORWARD)))


def fitted_leg(girth, thigh, shin, foot, boot_contact, near_ball):
    """Solves a leg of the medium build again for another girth: the sole keeps its slope and rolls over the same grass.

    It gets the rotations of the three parts in the space of the clip. It returns the one of the thigh like that, the ones of the shin
    and of the foot from their parent, and the sizes of the shin and of the foot. The sizes take away what the angle of the thigh does to
    the boot: without them it would get longer, shorter and slanted while it stands, and it would slide on the grass. The one of the foot
    makes it as in idle: girth times as long and wide, and as high as in the medium build. The one of the shin (a few percent wider and
    flatter, or the other way) keeps its sides straight.
    near_ball: 0 to 1, how much boot_contact (the point that meets the ball) keeps its place, and not the sole.
    """
    thickness = Matrix.Diagonal((girth, girth, 1))
    down = Vector((0, 0, -1))
    knee = thigh @ down * THIGH_LENGTH
    ankle = medium_ankle = knee + shin @ down * SHIN_LENGTH  # from the hip, like all places here
    bent_shin = thigh.inverted() @ shin
    pitch = math.asin(min(max(-(foot @ FORWARD).z, -1.0), 1.0))
    ahead = (foot @ FORWARD * math.cos(pitch) + foot @ UP * math.sin(pitch)) * Vector((1, 1, 0))  # where the foot points to, also when it stands on its tip
    (corner, place_on_grass), (new_corner, new_place_on_grass) = (rolled_to(math.degrees(pitch), size) for size in (1.0, girth))
    # a longer boot rolls farther from the same footprint
    new_place_on_grass = medium_ankle + foot @ corner - ahead.normalized() * (new_place_on_grass.y - place_on_grass.y)
    for _ in range(12):  # the boot depends on the angles and the angles on the boot: it settles at once
        distance, direction = min(ankle.length, LONGEST_LEG), ankle.normalized()
        front = (knee - direction * knee.dot(direction)).normalized()
        # The shin is stretched across the thigh. lead: the cosine between the thigh and the way to the ankle that gives the shin its length.
        squeeze = 1 - 1 / girth ** 2
        excess = THIGH_LENGTH ** 2 - SHIN_LENGTH ** 2 + (distance / girth) ** 2
        lead = min(excess / (distance * (THIGH_LENGTH + math.sqrt(THIGH_LENGTH ** 2 - squeeze * excess))), 1.0)
        thigh_direction = direction * lead + front * math.sqrt(1 - lead ** 2)
        new_thigh = turned_to(thigh, down, thigh_direction)
        new_shin = turned_to(bent_shin, down, thickness.inverted() @ new_thigh.inverted() @ (direction * distance - thigh_direction * THIGH_LENGTH))
        parent = new_thigh @ thickness @ new_shin
        slant, slant_of_wider_shin = slant_of_sole(parent, foot), slant_of_sole(parent @ Matrix.Diagonal((1.01, 0.99, 1)), foot)
        change = (slant_of_wider_shin - slant) / 0.01
        wider = -slant * change / (change ** 2 + SHIN_STIFFNESS ** 2)
        shin_size = Vector((1 + wider, 1 - wider, 1))
        parent = parent @ Matrix.Diagonal(shin_size)
        # what the foot has to be before the stretch, so that it points and lies as in the medium build after it
        toes_direction, side_direction = (parent.inverted() @ foot @ axis for axis in (FORWARD, RIGHT))
        toes_direction.normalize()
        sole_direction = side_direction.cross(toes_direction).normalized()
        new_foot = (Matrix((toes_direction, toes_direction.cross(sole_direction), sole_direction)).transposed()
                    @ Matrix((FORWARD, RIGHT, UP)))
        boot = parent @ new_foot
        size = Vector((girth / (boot @ RIGHT).length, girth / (boot @ FORWARD).length, 1 / (boot @ UP).dot(foot @ UP)))
        boot = boot @ Matrix.Diagonal(size)
        ankle = new_place_on_grass - boot @ new_corner
        if near_ball:
            ankle = ankle.lerp(medium_ankle + foot @ boot_contact - boot @ boot_contact, near_ball)
    return new_thigh, new_shin, new_foot, shin_size, size


def fitted_clip(pose_at, girth, boot_contact=None):
    """The same clip for a build with other legs. boot_contact: the point of the right boot that kicks, from its ankle."""

    def fitted_pose_at(seconds):
        pose = dict(pose_at(seconds))
        local, _ = solve_pose(pose)
        turns = {name: rest_rotation[name] @ local[name].to_matrix() @ rest_rotation[name].inverted() for name in ("hips", *(f"{part}_{side_name}" for part in ("leg", "shin", "foot") for side_name in SIDES))}
        for side_name in SIDES:
            thigh = turns["hips"] @ turns[f"leg_{side_name}"]
            shin = thigh @ turns[f"shin_{side_name}"]
            near_ball = ease(CONTACT_SECONDS - 0.12, CONTACT_SECONDS, seconds) * (1 - ease(CONTACT_SECONDS, CONTACT_SECONDS + 0.16, seconds)) if boot_contact and side_name == "right" else 0.0
            thigh, shin, foot, *sizes = fitted_leg(girth, thigh, shin, shin @ turns[f"foot_{side_name}"], boot_contact, near_ball)
            for part, turn in (("leg", turns["hips"].inverted() @ thigh), ("shin", shin), ("foot", foot)):
                pose[f"{part}_{side_name}"] = ("bend", turn.to_quaternion())
            # along the axes of the bones: their X is the one of the character, their Y points down and their Z backwards
            for part, size in zip(("shin", "foot"), sizes):
                pose[f"{part}_{side_name}_size"] = (size.x, size.z, size.y)
        return pose

    return fitted_pose_at


for build, girth in LEG_GIRTHS.items():
    for name in (*(f"penalty_kick_{direction}" for direction in KICKS), "kicker_watch"):
        clip = PENALTY_CLIPS[name]
        boot_contact = nearest_of_boot(KICKS[name.rsplit("_", 1)[1]]["strike"][0]) if "ballContactSeconds" in clip["extras"] else None
        add_clip(f"{name}_{build}", clip["seconds"], fitted_clip(clip["pose_at"], girth, boot_contact), **clip["extras"])

# ----------------------------------------------------------------- left-footed
# The mirror of the clips above, with the ball at the same place: a left-footed kicker comes from the right of the ball. The names tell
# where the ball goes, so each kick is the mirror of the one to the other side: to his left he pushes it with the inside of the foot,
# and to his right he kicks across the body.
MIRRORED_DIRECTIONS = {"left": "right", "center": "center", "right": "left"}
LEFT_FOOTED_START = Vector((2 * BALL_PLACE.x, 0, 0))  # the group of the kicker does not move, so the clips start this far from it


def left_footed(pose_at):
    """The mirror of a movement of the right-footed kicker, at the other side of the ball."""
    mirrored_pose_at = mirrored(pose_at)

    def pose_beside_ball(seconds):
        pose = mirrored_pose_at(seconds)
        pose["hips_offset"] = LEFT_FOOTED_START + Vector(pose["hips_offset"])
        return pose

    return pose_beside_ball


# idle stands at the start of the right-footed kicker. This is what he does at the other start until he kicks.
right_footed_wait = breathing_at((0.0, 0.0))
for build, girth in {"medium": None, **LEG_GIRTHS}.items():
    ending = "" if girth is None else f"_{build}"
    for direction, mirrored_direction in MIRRORED_DIRECTIONS.items():
        clip = PENALTY_CLIPS[f"penalty_kick_{mirrored_direction}{ending}"]
        add_clip(f"penalty_kick_left_footed_{direction}{ending}", clip["seconds"], left_footed(clip["pose_at"]), **{
            **clip["extras"], "startPlace": exported_place(LEFT_FOOTED_START), "endPlace": exported_place((BALL_PLACE.x - KICK_END.x, BALL_PLACE.y + KICK_END.y, 0))})
    add_clip(f"kicker_idle_left_footed{ending}", WATCH_SECONDS, left_footed(fitted_clip(right_footed_wait, girth) if girth else right_footed_wait))
    add_clip(f"kicker_watch_left_footed{ending}", WATCH_SECONDS, left_footed(PENALTY_CLIPS[f"kicker_watch{ending}"]["pose_at"]))

# --------------------------------------------------------------------- export


def key_sizes(action_name, poses):
    """The sizes of the shins and feet, in the clips that have them. The other clips have no track for a size."""
    for bone_name in (f"{part}_{side_name}" for part in ("shin", "foot") for side_name in SIDES):
        if f"{bone_name}_size" in poses[0][1]:
            for frame, pose in poses:
                pose_bones[bone_name].scale = pose[f"{bone_name}_size"]
                pose_bones[bone_name].keyframe_insert("scale", frame=frame)
            pose_bones[bone_name].scale = (1, 1, 1)
            MOVING_TRACKS.add((action_name, bone_name, "scale"))


def build_penalty_actions():
    """One action per clip, with its extras as custom properties."""
    armature_object.animation_data.action = None
    for avatar_action in list(bpy.data.actions):  # only here in memory
        bpy.data.actions.remove(avatar_action)
    MOVING_TRACKS.clear()
    scene.render.fps, scene.render.fps_base = PENALTY_FRAMES_PER_SECOND, 1.0
    for name, clip in PENALTY_CLIPS.items():
        frame_count = round(clip["seconds"] * PENALTY_FRAMES_PER_SECOND)
        poses = [(1 + frame, clip["pose_at"](frame / PENALTY_FRAMES_PER_SECOND)) for frame in range(frame_count + 1)]
        action = build_action(name, poses)
        key_sizes(name, poses)
        for extra_name, value in clip["extras"].items():
            action[extra_name] = value


def export_penalty_clips(path, other_objects=()):
    """Only the skeleton and its clips: the meshes stay in avatar.glb and penalty-scene.glb. other_objects: what goes into the file besides them."""
    armature_object.animation_data.action = None
    reset_pose()
    scene.frame_set(1)
    bpy.ops.object.select_all(action="DESELECT")
    armature_object.hide_set(False)
    for exported_object in (armature_object, *other_objects):
        exported_object.select_set(True)
    bpy.context.view_layer.objects.active = armature_object
    exporter_settings = (meshopt.QUAT_FILTER_BITS, meshopt.EXP_FILTER_BITS, meshopt.ENCODE_EXP_SHARED_VECTOR)
    try:
        # The exporter's own 8 and 12 bits are steps of half a degree and of a millimeter: the planted feet would tremble.
        meshopt.QUAT_FILTER_BITS, meshopt.EXP_FILTER_BITS, meshopt.ENCODE_EXP_SHARED_VECTOR = 16, 20, meshopt.ENCODE_EXP_SHARED_COMPONENT
        bpy.ops.export_scene.gltf(
            filepath=path,
            export_format="GLB",
            use_selection=True,
            export_animations=True,
            export_animation_mode="ACTIONS",
            export_force_sampling=True,
            export_anim_slide_to_zero=True,
            export_extras=True,
            export_meshopt_compression_enable=True,
            export_meshopt_extension="EXT_meshopt_compression",
            export_cameras=False,
            export_lights=False,
        )
        remove_still_tracks(path)
    finally:
        meshopt.QUAT_FILTER_BITS, meshopt.EXP_FILTER_BITS, meshopt.ENCODE_EXP_SHARED_VECTOR = exporter_settings


if PENALTY_EXPORT_PATH:
    build_penalty_actions()
    export_penalty_clips(PENALTY_EXPORT_PATH)
    print("Penalty clips:", {name: clip["seconds"] for name, clip in PENALTY_CLIPS.items()}, os.path.getsize(PENALTY_EXPORT_PATH), "bytes")
