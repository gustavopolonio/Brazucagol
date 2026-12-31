"""Animates the player juggling the ball (embaixadinhas) on the skeleton of the avatar, with the ball in the same clip.

    blender -b frontend/avatar-source/avatar.blend --python-exit-code 1 --python frontend/avatar-source/build_juggle_animation.py

It first builds the avatar and its rig in memory, and then everything of build_penalty_animations.py except its file: the legs, the
arms, the builds and the export are the same functions. It saves no .blend and writes only frontend/public/avatar/juggle-animations.glb:
the skeleton, the ball and the clips juggle, juggle_lean and juggle_fat. How to play them is explained in README-juggle.md.

Space of a clip: Blender's, with the character at the origin looking at -Y and his left at +X (glTF: +Z and +X).
"""
import json
import math
import os
import struct

import bpy
import numpy
from mathutils import Matrix, Quaternion, Vector

if "keeper_maker" not in globals():
    SOURCE_DIRECTORY = os.path.dirname(bpy.data.filepath)
    if os.path.basename(bpy.data.filepath) != "avatar.blend":
        raise RuntimeError("Open frontend/avatar-source/avatar.blend before running this script.")
    SKIP_EXPORT = True  # avatar.glb stays as it is
    PENALTY_EXPORT_PATH = None  # and penalty-animations.glb too
    for script_name in ("build_avatar.py", "build_rig.py", "build_penalty_animations.py"):
        exec(open(os.path.join(SOURCE_DIRECTORY, script_name)).read())
    JUGGLE_EXPORT_PATH = os.path.join(os.path.dirname(SOURCE_DIRECTORY), "public", "avatar", "juggle-animations.glb")
PENALTY_CLIPS.clear()

# ------------------------------------------------------------------- the touches
# The sides always take turns, so the weight goes from one leg to the other. Seconds are whole frames: the ball turns back in one of them.
JUGGLE_SECONDS = 216 / 60
TOUCHES = (  # second, side, part of the leg, turns of the ball until the next touch
    (0.0, "right", "foot", 0.50),
    (36 / 60, "left", "foot", 0.50),
    (72 / 60, "right", "foot", 0.45),  # higher: it goes up to the thigh
    (117 / 60, "left", "thigh", 0.15),
    (145 / 60, "right", "thigh", 0.10),
    (180 / 60, "left", "foot", 0.30),
)
GRAVITY = 9.81
BALL_NAME = "juggle_ball"
BALL_TILT = Quaternion((0, 0, 1), math.radians(14)) @ Quaternion((0, 1, 0), math.radians(18))  # it does not turn straight

# seconds before the touch in which the foot leaves the grass, and after it in which it lands
LEAVES = {"foot": 0.26, "thigh": 0.24}
LANDS = {"foot": 0.25, "thigh": 0.22}
# seconds from the touch, (degrees of the thigh forwards and outwards, and of the knee), degrees the toes point down and outwards
SWINGS = {
    "foot": ((-0.14, (54, 5, 87), -2, 6), (-0.06, (56, 4, 60), 0, 7), (0.0, (57, 3, 27), 21, 8), (0.05, (60, 3, 25), 22, 8), (0.15, (44, 5, 60), 2, 6)),
    "thigh": ((-0.13, (59, 7, 88), 4, 4), (0.0, (78, 6, 92), 22, 4), (0.045, (82, 6, 94), 24, 4), (0.13, (50, 7, 84), 8, 4)),
}
# where the ball lies on the leg: forwards from the ankle, or from the hip along the thigh
FOOT_SPOT, THIGH_SPOT = 0.190, 1.10

FOOTPRINTS = {side_name: (Vector((side * 0.112, 0.0, ankle_z + 0.0004)), side * 9.0) for side_name, side in SIDES.items()}


def around_the_loop(keys):
    """A smooth curve through keys that repeat every JUGGLE_SECONDS."""
    keys = sorted(((seconds % JUGGLE_SECONDS, values) for seconds, values in keys), key=lambda key: key[0])
    curve = smooth_curve([(seconds + turn * JUGGLE_SECONDS, values) for turn in (-1, 0, 1) for seconds, values in keys])
    return lambda seconds: curve(seconds % JUGGLE_SECONDS)


def by_touch(keys_of_part):
    """A curve with the same keys around every touch. keys_of_part: part of the leg -> (seconds from the touch, function of the side of that leg)."""
    return around_the_loop([(touch + after, values(SIDES[side_name])) for touch, side_name, part, _ in TOUCHES for after, values in keys_of_part[part]])


# side: 1 when he touches the ball with the left leg, -1 with the right one
BODY = {
    # sideways over the leg that stands, backwards when the thigh goes up, and how much lower than with straight legs
    "hips": by_touch({
        "foot": ((-0.17, lambda side: (-0.050 * side, 0.004, 0.060)), (0.04, lambda side: (-0.066 * side, 0.024, 0.022))),
        "thigh": ((-0.19, lambda side: (-0.050 * side, -0.010, 0.062)), (0.05, lambda side: (-0.068 * side, -0.020, 0.018)))}),
    # pitch, roll (the hip of the free leg goes up) and heading (it goes forwards)
    "hips_turn": by_touch({
        "foot": ((-0.17, lambda side: (4, 0, 2 * side)), (0.03, lambda side: (-3, -4 * side, -8 * side))),
        "thigh": ((-0.19, lambda side: (-1, 0, 2 * side)), (0.04, lambda side: (-8, -5 * side, -6 * side)))}),
    "chest": by_touch({
        "foot": ((-0.17, lambda side: (8, 0, -3 * side)), (0.04, lambda side: (11, 6 * side, 13 * side))),
        "thigh": ((-0.19, lambda side: (-1, 0, -2 * side)), (0.05, lambda side: (-3, 6 * side, 9 * side)))}),
}
# degrees backwards, outwards and of the elbow: the arm of the free leg goes back and the other one comes forwards, both open for balance
ARMS = {side_name: by_touch({
    "foot": ((-0.17, lambda side, arm=arm: (6, 36, 74)), (0.05, lambda side, arm=arm: (24, 56, 60) if side == arm else (-10, 60, 76))),
    "thigh": ((-0.19, lambda side, arm=arm: (4, 40, 74)), (0.06, lambda side, arm=arm: (16, 66, 62) if side == arm else (-6, 66, 76)))})
    for side_name, arm in SIDES.items()}


def body_at(seconds):
    sideways, backwards, drop = BODY["hips"](seconds)
    return Vector((sideways, backwards, HIP_Z - drop)), turn_matrix(*BODY["hips_turn"](seconds))


class JugglingLeg:
    """A leg that stands on its footprint, goes up to every touch of its side and comes back to the same place."""

    def __init__(self, side_name):
        self.side_name, self.side = side_name, SIDES[side_name]
        touches = [(touch, part) for touch, touching_side, part, _ in TOUCHES if touching_side == side_name]
        self.stands = []  # as the steps of Foot
        for (touch, part), (next_touch, next_part) in zip(touches, [*touches[1:], (touches[0][0] + JUGGLE_SECONDS, touches[0][1])]):
            lands, leaves = touch + LANDS[part], next_touch - LEAVES[next_part]
            self.stands.append((lands, leaves, *FOOTPRINTS[side_name], 10, 30, leaves - 0.13))
        self.swings = [self.swing(touch, part, self.stands[index - 1], self.stands[index]) for index, (touch, part) in enumerate(touches)]

    def planted(self, stand, seconds):
        return Foot.planted(None, stand, seconds)

    def angles_on_grass(self, stand, seconds):
        """The angles of the leg while the foot stands."""
        hips_place, hips_rotation = body_at(seconds)
        return leg_angles(self.planted(stand, seconds)[0] - hips_place - hips_rotation @ HIP_JOINTS[self.side_name], Matrix.Identity(3), self.side)

    def swing(self, touch, part, stand_before, stand_after):
        if stand_before[0] > touch:  # it is the one at the end of the loop
            lands, leaves, footprint, heading, landing_pitch, leaving_pitch, rises = stand_before
            stand_before = (lands - JUGGLE_SECONDS, leaves - JUGGLE_SECONDS, footprint, heading, landing_pitch, leaving_pitch, rises - JUGGLE_SECONDS)
        instant = 0.004
        leaves, lands = stand_before[1], stand_after[0]
        start, end = self.angles_on_grass(stand_before, leaves), self.angles_on_grass(stand_after, lands)
        start_speed = (start - self.angles_on_grass(stand_before, leaves - instant)) / instant
        end_speed = (self.angles_on_grass(stand_after, lands + instant) - end) / instant
        angles = smooth_curve([(leaves, start), *((touch + after, values) for after, values, _, _ in SWINGS[part]), (lands, end)], start_speed, end_speed)
        # the foot starts and ends as steep as it is on the grass
        toes = smooth_curve([(leaves, (stand_before[5] - start[2] + start[0], 6)), *((touch + after, (down, out)) for after, _, down, out in SWINGS[part]), (lands, (stand_after[4] - end[2] + end[0], 6))])
        return leaves, lands, stand_before, stand_after, angles, toes

    def at(self, seconds):
        """Ankle, rotation of the foot and where the knee points to."""
        hips_place, hips_rotation = body_at(seconds)
        for leaves, lands, stand_before, stand_after, angles, toes in self.swings:
            for moment in (seconds, seconds - JUGGLE_SECONDS, seconds + JUGGLE_SECONDS):
                if leaves < moment < lands:
                    ankle_place, knee_front, air_rotation = free_leg(hips_place + hips_rotation @ HIP_JOINTS[self.side_name], Matrix.Identity(3), *angles(moment), *toes(moment), self.side)
                    is_rising = moment < (leaves + lands) / 2
                    ground_rotation = self.planted(stand_before if is_rising else stand_after, moment if is_rising else lands)[1]
                    in_air = ease(leaves, leaves + 0.12, moment) * (1 - ease(lands - 0.14, lands, moment))
                    foot_rotation = blend_rotation(ground_rotation, air_rotation, in_air)
                    return ankle_place, foot_rotation, knee_direction(self.side_name, hips_rotation, foot_rotation).normalized().lerp(knee_front, in_air)
        for stand in self.stands:
            for moment in (seconds, seconds + JUGGLE_SECONDS):
                if stand[0] <= moment <= stand[1]:
                    ankle_place, foot_rotation = self.planted(stand, moment)
                    return ankle_place, foot_rotation, knee_direction(self.side_name, hips_rotation, foot_rotation)
        raise RuntimeError(f"the {self.side_name} foot is nowhere at {seconds}")


LEGS = {side_name: JugglingLeg(side_name) for side_name in SIDES}


def juggling(seconds):
    """The pose without the look: that one needs the way of the ball, which needs the legs."""
    seconds %= JUGGLE_SECONDS
    hips_place, hips_rotation = body_at(seconds)
    pose = {"hips": ("whole", hips_rotation.to_quaternion()), "hips_offset": hips_place - Vector((0, 0, HIP_Z))}
    for side_name in SIDES:
        leg_pose(pose, side_name, hips_place + hips_rotation @ HIP_JOINTS[side_name], *(LEGS[side_name].at(seconds)[index] for index in (0, 2, 1)))
    pose["spine"] = ("turn", *BODY["chest"](seconds))
    chest_rotation = hips_rotation @ turn_matrix(*pose["spine"][1:])
    for side_name in SIDES:
        swinging_arm(pose, side_name, chest_rotation, *ARMS[side_name](seconds))
    return pose


# --------------------------------------------------------------------- the ball
# It lies on the boot or on the thigh of each build at the touches, and falls freely between them.


def set_pose(pose):
    for name, (quaternion, offset) in ((name, (values[0][name], values[1][name])) for values in (solve_pose(pose),) for name in BONE_ORDER):
        pose_bones[name].rotation_quaternion, pose_bones[name].location = quaternion, offset
        pose_bones[name].scale = pose.get(f"{name}_size", (1, 1, 1))


def set_build(build, girth):
    """As Avatar3dModel.tsx does: the shape keys of the build. The size of the legs is a part of the pose here."""
    for mesh_object in armature_object.children:
        for key_block in mesh_object.data.shape_keys.key_blocks[1:] if mesh_object.type == "MESH" and mesh_object.data.shape_keys else ():
            key_block.value = 1.0 if key_block.name == f"build_{build}" else 0.0
    for side_name in SIDES:
        pose_bones[f"leg_{side_name}"].scale = (girth, 1, girth)


def surface_points(side_name, part):
    """The vertices of everything the ball can meet: all boots, or the thigh with the shorts and the long socks."""
    dependency_graph = bpy.context.evaluated_depsgraph_get()
    points = []
    for mesh_object in armature_object.children:
        if part == "foot" and mesh_object.parent_bone == f"foot_{side_name}" and mesh_object.name.startswith("Boot"):
            # Blender does not move the boots that are hidden; the end of the bone holds them
            foot = pose_bones[f"foot_{side_name}"]
            matrix = foot.matrix @ Matrix.Translation((0, foot.length, 0)) @ mesh_object.matrix_parent_inverse @ mesh_object.matrix_basis
            points += [matrix @ vertex.co for vertex in mesh_object.data.vertices]
        elif part == "thigh" and mesh_object.name.startswith(("ShortsWaist", "ShortsTrim", "LegSkin")) and mesh_object.visible_get():
            evaluated_object = mesh_object.evaluated_get(dependency_graph)
            points += [evaluated_object.matrix_world @ vertex.co for vertex in evaluated_object.data.vertices]
    return numpy.array(points)


def ball_on(side_name, part, pose, build, girth):
    """The center of the ball that lies on that part of the leg, a millimeter over it."""
    set_pose(pose)
    set_build(build, girth)
    bpy.context.view_layer.update()
    if part == "foot":
        foot = pose_bones[f"foot_{side_name}"].matrix
        spot = foot @ rest_rotation[f"foot_{side_name}"].inverted().to_4x4() @ (FORWARD * FOOT_SPOT)
    else:
        hip_place, knee_place = pose_bones[f"leg_{side_name}"].head, pose_bones[f"shin_{side_name}"].head
        spot = hip_place.lerp(knee_place, THIGH_SPOT)
    points = surface_points(side_name, part)
    aside = numpy.hypot(points[:, 0] - spot.x, points[:, 1] - spot.y)
    reach = BALL_RADIUS + 0.001
    below = aside < reach
    return Vector((spot.x, spot.y, (points[below, 2] + numpy.sqrt(reach ** 2 - aside[below] ** 2)).max()))


def ball_way(places):
    """A function of the seconds with the center of the ball. places: its center at every touch."""
    def ball_at(seconds):
        seconds %= JUGGLE_SECONDS
        index = max(index for index, touch in enumerate(TOUCHES) if touch[0] <= seconds + 1e-6)
        start, end = TOUCHES[index][0], [*(touch[0] for touch in TOUCHES), JUGGLE_SECONDS][index + 1]
        passed, duration = seconds - start, end - start
        place = places[index].lerp(places[(index + 1) % len(places)], passed / duration)
        place.z += GRAVITY / 2 * passed * (duration - passed)
        return place
    return ball_at


def ball_turn(seconds):
    """It turns backwards, as the instep makes it. After the loop it has turned a whole number of times."""
    turned = 0.0
    for (start, _, _, turns), end in zip(TOUCHES, [*(touch[0] for touch in TOUCHES[1:]), JUGGLE_SECONDS]):
        turned += turns * min(max((seconds - start) / (end - start), 0.0), 1.0)
    return Quaternion((1, 0, 0), -2 * math.pi * turned) @ BALL_TILT


assert abs(sum(touch[3] for touch in TOUCHES) % 1.0) < 1e-6

# --------------------------------------------------------------------- the look
EYES_PLACE = Vector((0, -0.12, 1.67))
HEAD_FOLLOWS, LEVEL_LOOK = 0.44, 24.0  # the head takes this share of the way down to the ball, and is level this many degrees above it
LOOK_SMOOTHNESS = 0.10  # seconds before and after that the look takes the mean of
EYES_DOWN, EYES_ASIDE = (-2.0, 8.0), 6.0


def with_look(pose_at, ball_at):
    """The head and the eyes follow the ball."""
    def direction_at(seconds):
        way = sum((ball_at(seconds + LOOK_SMOOTHNESS * share) for share in (-1.0, -0.5, 0.0, 0.5, 1.0)), Vector()) / 5 - EYES_PLACE
        return math.degrees(math.atan2(-way.z, -way.y)), math.degrees(math.atan2(way.x, -way.y))

    def pose_with_look_at(seconds):
        pose = pose_at(seconds)
        down, aside = direction_at(seconds)
        head_down = (down - LEVEL_LOOK) * HEAD_FOLLOWS
        pose["head"] = ("whole", turn_matrix(head_down, 0.18 * aside, 0.45 * aside).to_quaternion())
        eyes_down = min(max((down - head_down) * 0.25 - 2.0, EYES_DOWN[0]), EYES_DOWN[1])
        for side_name in SIDES:
            pose[f"eye_{side_name}"] = ("turn", eyes_down, 0, min(max(0.3 * aside, -EYES_ASIDE), EYES_ASIDE))
        return pose

    return pose_with_look_at


# -------------------------------------------------------------------- the clips
BALL_WAYS = {}  # clip name -> where the ball is
for build, girth in {"medium": 1.0, **LEG_GIRTHS}.items():
    clip_name = "juggle" if build == "medium" else f"juggle_{build}"
    body_pose_at = juggling if build == "medium" else fitted_clip(juggling, girth)
    touch_places = [ball_on(side_name, part, body_pose_at(seconds), build, girth) for seconds, side_name, part, _ in TOUCHES]
    if build == "medium":
        medium_ball_at = ball_way(touch_places)  # all builds look at the same places
    BALL_WAYS[clip_name] = ball_way(touch_places)
    looking = with_look(juggling, medium_ball_at)
    add_clip(clip_name, JUGGLE_SECONDS, looking if build == "medium" else fitted_clip(looking, girth), **{
        "ballNode": BALL_NAME, "touchSeconds": [round(touch[0], 4) for touch in TOUCHES], "touchParts": [f"{side_name}_{part}" for _, side_name, part, _ in TOUCHES]})
    print(clip_name, "ball at the touches", [tuple(round(value, 3) for value in place) for place in touch_places], "highest", round(max(BALL_WAYS[clip_name](frame / 60).z for frame in range(216)), 3))
set_build("medium", 1.0)
reset_pose()


# --------------------------------------------------------------------- export
def load_ball():
    """The ball of the penalty, with another name for its node."""
    with bpy.data.libraries.load(os.path.join(SOURCE_DIRECTORY, "penalty-scene.blend")) as (source, wanted):
        wanted.meshes = ["Ball"]
    mesh, = wanted.meshes
    tree = mesh.materials[0].node_tree  # the exporter only writes the vertex colors that the material uses
    color = tree.nodes.new("ShaderNodeVertexColor")
    color.layer_name = mesh.color_attributes.active_color.name
    tree.links.new(color.outputs["Color"], tree.nodes["Principled BSDF"].inputs["Base Color"])
    ball = bpy.data.objects.new(BALL_NAME, mesh)
    ball.rotation_mode = "QUATERNION"
    scene.collection.objects.link(ball)
    return ball


def add_ball_tracks(path):
    """Moves the node of the ball in every clip of the file. The exporter puts the clips of an armature and of an object in different animations."""
    with open(path, "rb") as file:
        content = file.read()
    json_length = struct.unpack("<I", content[12:16])[0]
    document = json.loads(content[20:20 + json_length])
    binary = bytearray(content[20 + json_length + 8:][:document["buffers"][0]["byteLength"]])

    def add_values(values, kind, **bounds):
        values = numpy.asarray(values, dtype="<f4")
        binary.extend(bytes(-len(binary) % 4))
        document["bufferViews"].append({"buffer": 0, "byteOffset": len(binary), "byteLength": values.nbytes})
        document["accessors"].append({"bufferView": len(document["bufferViews"]) - 1, "componentType": 5126, "count": len(values), "type": kind, **bounds})
        binary.extend(values.tobytes())
        return len(document["accessors"]) - 1

    ball_node, = (index for index, node in enumerate(document["nodes"]) if node.get("name") == BALL_NAME)
    moments = [frame / PENALTY_FRAMES_PER_SECOND for frame in range(round(JUGGLE_SECONDS * PENALTY_FRAMES_PER_SECOND) + 1)]
    times = add_values(moments, "SCALAR", min=[0.0], max=[float(numpy.float32(moments[-1]))])
    turns = [ball_turn(seconds) for seconds in moments]
    turns = add_values([(turn.x, turn.z, -turn.y, turn.w) for turn in turns], "VEC4")
    for animation in document["animations"]:
        ball_at = BALL_WAYS[animation["name"]]
        places = add_values([exported_place(ball_at(seconds)) for seconds in moments], "VEC3")
        for path_name, values in (("translation", places), ("rotation", turns)):
            animation["samplers"].append({"input": times, "output": values})
            animation["channels"].append({"sampler": len(animation["samplers"]) - 1, "target": {"node": ball_node, "path": path_name}})
    document["nodes"][ball_node]["translation"] = exported_place(BALL_WAYS["juggle"](0.0))
    binary.extend(bytes(-len(binary) % 4))
    document["buffers"][0]["byteLength"] = len(binary)
    text = json.dumps(document, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as file:
        file.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(binary)))
        file.write(struct.pack("<I4s", len(text), b"JSON") + text)
        file.write(struct.pack("<I4s", len(binary), b"BIN\0") + bytes(binary))


if JUGGLE_EXPORT_PATH:
    build_penalty_actions()
    export_penalty_clips(JUGGLE_EXPORT_PATH, [load_ball()])
    add_ball_tracks(JUGGLE_EXPORT_PATH)
    print("Juggling clips:", {name: clip["seconds"] for name, clip in PENALTY_CLIPS.items()}, os.path.getsize(JUGGLE_EXPORT_PATH), "bytes")
