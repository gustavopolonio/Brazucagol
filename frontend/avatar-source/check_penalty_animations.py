"""Measures the penalty animations on the files the game loads, and fails when a number is worse than its limit.

    blender -b --factory-startup --python-exit-code 1 --python frontend/avatar-source/check_penalty_animations.py

It opens public/avatar/avatar.glb, public/penalty/penalty-scene.glb and public/penalty/penalty-animations.glb, puts every clip on the
character that plays it, and looks at all of its 60 poses per second:
  - the kicker in the three builds and with each foot, wearing everything there is at the same time (both shirts, all boots, socks,
    beards and hairs);
  - the goalkeeper, who has only one body.
A clearance is the smallest distance from the vertices of one part to the surface of the other. It is negative when the part is inside.
The tables are Markdown: "Results" in README-penalty-animations.md is a copy of them, and the numbers of its text come from there.
Nothing is written to disk. It takes about eight minutes.
"""
import json
import math
import os
import re
import struct
import sys

import bpy
import numpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

FRONTEND_FOLDER = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AVATAR_FILE, SCENE_FILE, ANIMATIONS_FILE = (os.path.join(FRONTEND_FOLDER, "public", *parts) for parts in (
    ("avatar", "avatar.glb"), ("penalty", "penalty-scene.glb"), ("penalty", "penalty-animations.glb")))
AVATAR_COMPONENT = os.path.join(FRONTEND_FOLDER, "components", "avatar3d", "Avatar3dModel.tsx")

FRAMES_PER_SECOND = 60
BALL_RADIUS = 0.13
SHOULDER_SEAM, SLEEVE_LENGTH = 0.13, 0.24  # from the shoulder
SIDES = ("left", "right")
OTHER_SIDE = {"left": "right", "right": "left"}
# Each build has its own version of the clips of the kicker.
CLIP_ENDINGS = {"lean": "_lean", "medium": "", "fat": "_fat"}
RIGHT_FOOTED_KICKS = ("penalty_kick_left", "penalty_kick_center", "penalty_kick_right")
# Each one with the right-footed kick it is the mirror of.
LEFT_FOOTED_KICKS = {"penalty_kick_left_footed_left": "penalty_kick_right", "penalty_kick_left_footed_center": "penalty_kick_center", "penalty_kick_left_footed_right": "penalty_kick_left"}
KICKS = (*RIGHT_FOOTED_KICKS, *LEFT_FOOTED_KICKS)
KICKING_FOOT = {**{kick: "right" for kick in RIGHT_FOOTED_KICKS}, **{kick: "left" for kick in LEFT_FOOTED_KICKS}}
CLIP_BEFORE_KICK = {"right": "idle", "left": "kicker_idle_left_footed"}  # idle is in avatar.glb
CLIP_AFTER_KICK = {"right": "kicker_watch", "left": "kicker_watch_left_footed"}
KICKER_CLIPS = (*RIGHT_FOOTED_KICKS, "kicker_watch", "kicker_idle_left_footed", *LEFT_FOOTED_KICKS, "kicker_watch_left_footed")
SAVES = ("keeper_dive_left", "keeper_dive_right", "keeper_jump_center")
KEEPER_CLIPS = (*SAVES, "keeper_wait", "keeper_save_pose", "keeper_save_pose_left", "keeper_save_pose_right",
                "keeper_beaten", "keeper_beaten_left", "keeper_beaten_right")
# Seconds in which a foot stands on the grass or rolls over its toes (moments of README-penalty-animations.md).
ALWAYS = ((0.0, 9.0),)
STANDS_ALWAYS = {side: ALWAYS for side in SIDES}
OTHER_FOOT_STANDS, KICKING_FOOT_STANDS = ((0.0, 0.26), (0.56, 0.73), (1.05, 1.69), (2.0, 2.2)), ((0.0, 0.10), (0.33, 0.50), (0.80, 0.96), (1.70, 2.2))
FIRST_FOOT, SECOND_FOOT = ((0.0, 0.06), (0.20, 0.38)), ((0.0, 0.23),)
CLIP_STANDS = {
    **{kick: {foot: KICKING_FOOT_STANDS, OTHER_SIDE[foot]: OTHER_FOOT_STANDS} for kick, foot in KICKING_FOOT.items()},
    "kicker_watch": STANDS_ALWAYS, "kicker_watch_left_footed": STANDS_ALWAYS, "kicker_idle_left_footed": STANDS_ALWAYS, "keeper_wait": STANDS_ALWAYS,
    "keeper_dive_right": {"left": FIRST_FOOT, "right": SECOND_FOOT}, "keeper_dive_left": {"left": SECOND_FOOT, "right": FIRST_FOOT},
    "keeper_jump_center": {side: ((0.0, 0.38), (0.78, 1.4)) for side in SIDES}, "keeper_save_pose": STANDS_ALWAYS,
}

# ---- how it measures, in millimeters
SEARCH_DISTANCE = 60.0  # farther than this the tables only say "> 60"
STANDING_HEIGHT = 1.5  # what is this close to the lowest point of a standing sole stands on the grass, and has to stay where it is until it leaves
FOOT_LANDS, FOOT_IS_UP = 2.0, 20.0  # a foot lands when it gets this low, after it was this high
BODY_LANDS = 5.0  # the shirt or the shorts

# ---- limits: the lowest and the highest value that is right. They are explained in README-penalty-animations.md.
CLEAR = (-0.5, math.inf)
KICKER_CLEARANCES = (  # title, what is measured, limits
    ("arm to shirt", "arm, shirt", CLEAR), ("to shorts", "arm, shorts", CLEAR), ("to legs", "arm, legs", CLEAR), ("to head", "arm, head", CLEAR),
    ("to sleeve", "arm, sleeve", CLEAR), ("to other arm", "arm, arm", CLEAR),
    ("boot to other boot", "boot, boot", CLEAR), ("to other leg", "boot, leg", CLEAR), ("to shorts", "boot, shorts", CLEAR))
FEET = (("toes drift", "drift of the toes", (0, 1)), ("heel drifts", "drift of the heel", (0, 1.5)),
        ("sole, lowest", "sole, lowest", (0, math.inf)), ("standing, highest", "standing sole, highest", (0, 3)))
CONTACT = (("boot to ball", "boot, ball", (-3, 9)), ("one frame before", "boot before the contact, ball", (20, math.inf)), ("standing boot to ball", "standing boot, ball", (20, math.inf)))
JOINS = (("hips, after idle", "hips, after idle", (0, 15)), ("feet, after idle", "feet, after idle", (0, 15)), ("hips off the start", "hips, start", (0, 1)),
         ("hips, before watching", "hips, before watching", (0, 3)), ("feet, before watching", "feet, before watching", (0, 3)), ("hips off `endPlace`", "hips, endPlace", (0, 1)),
         ("off the mirrored kick", "bones, mirrored kick", (0, 0.5)))
# These touch the shirt in idle too: how much deeper than there they may be.
LIKE_IDLE = (("sleeve", "sleeve, shirt", 1), ("long hair", "hair_long, shirt", 4), ("dreads", "hair_dreads, shirt", 1), ("braids", "hair_braids, shirt", 1),
             ("full beard", "beard_full, shirt", 1), ("goatee", "beard_goatee, shirt", 1), ("other hair", "other hair, shirt", 1))
KEEPER_CLEARANCES = (*(column for column in KICKER_CLEARANCES if column[1] != "arm, sleeve"), ("upper sleeve to shirt", "sleeve, shirt", CLEAR))
KEEPER_FEET = (*FEET, ("boot, lowest", "legs, grass", (0, math.inf)), ("shirt", "shirt, grass", CLEAR), ("shorts", "shorts, grass", CLEAR), ("arms", "arm, grass", CLEAR), ("head", "head, grass", CLEAR),
               ("arms longer, %", "arm stretch", (0, 0.1)))
KEEPER_BALL = (("left glove to ball", "left glove, ball", (-1, 9)), ("right glove to ball", "right glove, ball", (-1, 9)), ("left hand off its place", "left hand, place of the ball", (0, 1)),
               ("right hand off its place", "right hand, place of the ball", (0, 1)), ("then between the hands", "held ball, two hands", (0, 10)),
               ("held ball to body", "held ball, body", CLEAR), ("to grass", "held ball, grass", CLEAR))
# Accepted: see "Known issues" in README-penalty-animations.md.
KNOWN_ISSUES = {
    **{(f"keeper_dive_{side}", "sleeve, shirt"): (-6, math.inf) for side in SIDES}, **{(f"keeper_save_pose_{side}", "sleeve, shirt"): (-22, math.inf) for side in SIDES},
    ("keeper_beaten", "sleeve, shirt"): (-11, math.inf), **{(f"keeper_beaten_{side}", "sleeve, shirt"): (-2, math.inf) for side in SIDES},
    **{(f"keeper_{clip}_{side}", "shorts, grass"): (-7, math.inf) for side in SIDES for clip in ("dive", "save_pose")},
    **{(f"keeper_save_pose_{side}", "arm, grass"): (-6, math.inf) for side in SIDES},
    **{(f"keeper_dive_{side}", "arm stretch"): (0, 28.1) for side in SIDES}, **{(f"keeper_{clip}_{side}", "arm stretch"): (0, 22.5) for side in SIDES for clip in ("save_pose", "beaten")},
}


# ---- reading the files

def read_clips():
    """Clip name -> its seconds, how many tracks it has and its extras: the moments and places that the frontend uses."""
    with open(ANIMATIONS_FILE, "rb") as file:
        content = file.read()
    json_length = struct.unpack("<I", content[12:16])[0]
    gltf = json.loads(content[20:20 + json_length])
    return {animation["name"]: {
        "seconds": max(gltf["accessors"][sampler["input"]]["max"][0] for sampler in animation["samplers"]),
        "tracks": len(animation["channels"]),
        "extras": animation.get("extras") or {},
    } for animation in gltf["animations"]}


def build_settings():
    """What the frontend does for each build: the values of the shape keys, and the size of the bones by the first part of their name."""
    with open(AVATAR_COMPONENT, encoding="utf-8") as file:
        code = file.read()
    settings = []
    for constant_name, value_pattern in (("BUILD_MORPHS", r"(\w+): ([\d.]+)"), ("BUILD_BONE_SCALES", r"(\w+): (\[[^\]]*\])")):
        constant = re.search(rf"const {constant_name}\b.*?= \{{(.*?)\n\}};", code, re.DOTALL).group(1)
        settings.append({build: {name: json.loads(value) for name, value in re.findall(value_pattern, values)}
                         for build, values in re.findall(r"(\w+): \{(.*?)\}", constant)})
    shape_keys, bone_sizes = settings
    if not set(shape_keys) == set(bone_sizes) == set(CLIP_ENDINGS) or "build_fat" not in shape_keys["fat"] or "leg" not in bone_sizes["fat"]:
        raise RuntimeError(f"cannot read the builds in {os.path.basename(AVATAR_COMPONENT)}")
    return shape_keys, bone_sizes


def blender_place(place):
    """From the axes of the GLB (Y is up) to the ones of Blender (Z is up)."""
    return numpy.array((place[0], -place[2], place[1]))


def load(path):
    """Imports a GLB and returns its armature."""
    known_objects = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    armature, = (scene_object for scene_object in bpy.data.objects if scene_object not in known_objects and scene_object.type == "ARMATURE")
    return armature


# ---- the characters

class Surface:
    """One mesh of a character, or the area of it that follows some bones. The positions are those of the current frame."""

    def __init__(self, mesh_object, bone_filter=None, away_from=None):
        """away_from: a place of the resting pose and a distance; what is nearer is left out."""
        mesh = mesh_object.data
        self.mesh_object = mesh_object
        group_names = [group.name for group in mesh_object.vertex_groups]
        # the boots and the hair are not skinned: they hang on one bone
        self.main_bones = numpy.array([mesh_object.parent_bone if mesh_object.parent_type == "BONE"
                                       else group_names[max(vertex.groups, key=lambda membership: membership.weight).group] for vertex in mesh.vertices])
        kept = numpy.ones(len(mesh.vertices), dtype=bool) if bone_filter is None else numpy.array([bone_filter(name) for name in self.main_bones])
        if away_from:
            place, distance = away_from
            kept &= numpy.array([(vertex.co - place).length > distance for vertex in mesh.vertices])
        mesh.calc_loop_triangles()
        triangles = numpy.empty(len(mesh.loop_triangles) * 3, dtype=int)
        mesh.loop_triangles.foreach_get("vertices", triangles)
        triangles = triangles.reshape(-1, 3)
        self.vertices = numpy.flatnonzero(kept)
        self.triangles = (numpy.cumsum(kept) - 1)[triangles[kept[triangles].all(axis=1)]]
        self.style = mesh_object.get("option")


class Character:
    def __init__(self, armature):
        self.armature = armature
        self.meshes = {}
        for child in armature.children:
            if child.type == "MESH":
                self.meshes.setdefault(child.name.split(".")[0], []).append(child)
        self.bone_sizes = {}
        self.forget_frame()

    def forget_frame(self):
        self.positions, self.trees = {}, {}

    def surfaces(self, *mesh_names, bone_filter=None, away_from=None):
        """mesh_names may end with a star."""
        surfaces = []
        for mesh_name in mesh_names:
            names = [name for name in self.meshes if name == mesh_name or (mesh_name.endswith("*") and name.startswith(mesh_name[:-1]))]
            if not names:
                raise RuntimeError(f"no mesh {mesh_name} in {self.armature.name}")
            surfaces += [Surface(mesh_object, bone_filter, away_from) for name in names for mesh_object in self.meshes[name]]
        return [surface for surface in surfaces if len(surface.vertices)]

    def upper_arm(self, side, start, *mesh_names):
        """The part of the upper arm that is farther from the shoulder than start."""
        return self.surfaces(*mesh_names, bone_filter=lambda bone_name: bone_name == f"arm_{side}", away_from=(self.armature.data.bones[f"arm_{side}"].head_local, start))

    def keep_only(self, surfaces):
        """Blender does not have to move the meshes that nobody looks at."""
        used = {surface.mesh_object for surface in surfaces}
        for mesh_name, mesh_objects in self.meshes.items():
            self.meshes[mesh_name] = [mesh_object for mesh_object in mesh_objects if mesh_object in used]
            for mesh_object in set(mesh_objects) - used:
                bpy.data.objects.remove(mesh_object)

    def set_build(self, shape_keys, bone_sizes):
        for mesh_objects in self.meshes.values():
            for mesh_object in mesh_objects:
                for key_block in mesh_object.data.shape_keys.key_blocks[1:] if mesh_object.data.shape_keys else ():
                    key_block.value = shape_keys.get(key_block.name, 0.0)
        self.bone_sizes = bone_sizes

    def play(self, clip_name):
        """The clip on the resting pose. Bones without a track stay at rest, like in three.js."""
        for bone in self.armature.pose.bones:
            bone.rotation_mode = "QUATERNION"
            bone.location, bone.rotation_quaternion = (0, 0, 0), (1, 0, 0, 0)
            bone.scale = self.bone_sizes.get(bone.name.split("_")[0], (1, 1, 1))
        action = bpy.data.actions[clip_name]
        animation_data = self.armature.animation_data or self.armature.animation_data_create()
        animation_data.action = action
        animation_data.action_slot = action.slots[0]
        return round(action.frame_range[1])

    def go_to(self, frame):
        bpy.context.scene.frame_set(frame)
        self.dependency_graph = bpy.context.evaluated_depsgraph_get()
        self.forget_frame()

    def points(self, surface):
        """The vertices of a surface in the current frame, in the space of the group of the character."""
        name = surface.mesh_object.name
        if name not in self.positions:
            evaluated_object = surface.mesh_object.evaluated_get(self.dependency_graph)
            coordinates = numpy.empty(len(evaluated_object.data.vertices) * 3)
            evaluated_object.data.vertices.foreach_get("co", coordinates)
            matrix = numpy.array(evaluated_object.matrix_world)
            self.positions[name] = coordinates.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3]
        return self.positions[name][surface.vertices]

    def tree(self, surface):
        if surface not in self.trees:
            self.trees[surface] = BVHTree.FromPolygons(self.points(surface).tolist(), surface.triangles.tolist())
        return self.trees[surface]

    def bone_matrix(self, bone_name):
        return numpy.array(self.armature.matrix_world @ self.armature.pose.bones[bone_name].matrix)

    def bone_places(self):
        """Bone name -> where it starts."""
        return {bone.name: self.bone_matrix(bone.name)[:3, 3] for bone in self.armature.pose.bones}


# ---- measuring

def is_inside(point, corners):
    """From the angle that each triangle covers, seen from the point: together they are the whole sphere only from the inside (the winding number)."""
    first, second, third = (corners[:, corner] - point for corner in range(3))
    first_length, second_length, third_length = (numpy.linalg.norm(vectors, axis=1) for vectors in (first, second, third))
    volume = (first * numpy.cross(second, third)).sum(axis=1)
    size = (first_length * second_length * third_length + (first * second).sum(axis=1) * third_length
            + (second * third).sum(axis=1) * first_length + (third * first).sum(axis=1) * second_length)
    return abs(numpy.arctan2(volume, size).sum()) > math.pi


def clearance(character, parts, obstacles):
    """Millimeters from the vertices of the parts to the obstacles, negative inside of them. SEARCH_DISTANCE when it is farther."""
    smallest = SEARCH_DISTANCE
    for obstacle in obstacles:
        obstacle_points = character.points(obstacle)
        lowest, highest = obstacle_points.min(axis=0), obstacle_points.max(axis=0)
        for part in parts:
            points = character.points(part)
            # nothing outside of this box is closer than what is already known
            margin = max(smallest, 0.0) / 1000
            points = points[((points > lowest - margin) & (points < highest + margin)).all(axis=1)]
            if not len(points):
                continue
            find_nearest = character.tree(obstacle).find_nearest
            behind = []
            for point in points.tolist():
                nearest, normal, _, distance = find_nearest(point, SEARCH_DISTANCE / 1000)
                if nearest is None:
                    continue
                if (Vector(point) - nearest).dot(normal) < 0:
                    behind.append((distance * 1000, point))
                smallest = min(smallest, distance * 1000)
            # the deepest one that is really inside, and not only behind an edge
            corners = obstacle_points[obstacle.triangles]
            smallest = min(smallest, next((-distance for distance, point in sorted(behind, reverse=True) if distance > -smallest and is_inside(numpy.array(point), corners)), smallest))
    return smallest


def ball_gap(character, surfaces, center):
    """Millimeters from the surface of a ball to the nearest of the surfaces."""
    return (min(character.tree(surface).find_nearest(Vector(center))[3] for surface in surfaces) - BALL_RADIUS) * 1000


def is_arm(side):
    """Forearm, hand and fingers."""
    return lambda bone_name: bone_name.endswith(side) and not bone_name.startswith(("arm", "leg", "shin", "foot", "eye"))


def is_hand(side):
    return lambda bone_name: is_arm(side)(bone_name) and not bone_name.startswith("forearm")


def on_side(side):
    return lambda bone_name: bone_name.endswith(side)


def farthest(places, other_places, bone_names):
    """Millimeters between two poses, of the bone that is farthest."""
    return max(numpy.linalg.norm(places[name] - other_places[name]) for name in bone_names) * 1000


def mirrored_places(places, middle):
    """The places of the bones of the mirrored pose. middle: the x of the mirror."""
    def other_name(name):
        side = name.rsplit("_", 1)[-1]
        return name.removesuffix(side) + OTHER_SIDE[side] if side in SIDES else name

    return {other_name(name): numpy.array((2 * middle - place[0], *place[1:])) for name, place in places.items()}


class Extremes:
    """The worst value of each thing that is measured, and when it happens."""

    def __init__(self):
        self.values = {}

    def note(self, name, value, seconds, worst=min):
        known = self.values.get(name)
        if known is None or worst(value, known[0]) != known[0]:
            self.values[name] = (value, seconds)


class Soles:
    """What the feet do on the grass during a clip."""

    def __init__(self, character, soles, stands):
        self.character, self.soles, self.stands = character, soles, stands
        self.started_at = {}
        self.was_up, self.landings = {side: False for side in SIDES}, {side: [] for side in SIDES}
        character.armature.data.pose_position = "REST"
        character.go_to(0)
        lengthwise = {side: numpy.concatenate([character.points(surface)[:, 1] for surface in soles[side]]) for side in SIDES}
        character.armature.data.pose_position = "POSE"
        # the character looks at -Y: the first quarter of the sole are the toes
        self.is_toe = {side: places < places.min() + 0.25 * numpy.ptp(places) for side, places in lengthwise.items()}

    def look(self, extremes, seconds):
        for side in SIDES:
            points = numpy.concatenate([self.character.points(surface) for surface in self.soles[side]]) * 1000
            heights = points[:, 2]
            extremes.note("sole, lowest", heights.min(), seconds)
            if self.was_up[side] and heights.min() < FOOT_LANDS:
                self.landings[side].append(seconds)
                self.was_up[side] = False
            self.was_up[side] |= bool(heights.min() > FOOT_IS_UP)
            is_standing = any(start - 1e-6 <= seconds <= end + 1e-6 for start, end in self.stands[side])
            if not is_standing:
                self.started_at.pop(side, None)
                continue
            extremes.note("standing sole, highest", heights.min(), seconds, max)
            touches = heights < heights.min() + STANDING_HEIGHT
            started_at, touched = self.started_at.get(side, (points, numpy.zeros(len(points), dtype=bool)))
            started_at = numpy.where((touches & touched)[:, None], started_at, points)
            self.started_at[side] = started_at, touches
            drift = numpy.linalg.norm((points - started_at)[:, :2], axis=1)
            extremes.note("drift of the toes", drift[self.is_toe[side]].max(), seconds, max)
            extremes.note("drift of the heel", drift[~self.is_toe[side]].max(), seconds, max)


# ---- the kicker

def check_kicker(kicker, shape_keys, bone_sizes, details):
    """(clip, build) -> Extremes, and (clip, build) -> when the feet land. The clearances of the hair and the beards are compared with those of idle."""
    boot_parts = ("Boot", "BootHeel", "BootSole", "BootStud", "BootStudTip", "BootShaft")
    arms, hands, sleeves, legs, boots, soles = ({side: kicker.surfaces(*names, bone_filter=bone_filter(side)) for side in SIDES} for names, bone_filter in (
        (("ArmSkin",), is_arm), (("ArmSkin",), is_hand), (("SleeveCloth", "SleeveCuff"), on_side),
        (("LegSkin", "Sock*", "ShinGuard"), on_side), (boot_parts, on_side), (("BootSole", "BootStud", "BootStudTip"), on_side)))
    torso, shorts = kicker.surfaces("Torso", "CollarTrim"), kicker.surfaces("ShortsWaist", "ShortsWaistBand", "ShortsTrim", "ShortsTrimSide")
    head = kicker.surfaces("Head", "Ear", "Nose", "BeardFull", "Goatee")
    upper_sleeves = {side: kicker.upper_arm(side, SHOULDER_SEAM, "SleeveCloth", "SleeveCuff") for side in SIDES}  # the seam is always inside of the shirt
    for side in SIDES:
        arms[side] += kicker.upper_arm(side, SLEEVE_LENGTH, "ArmSkin")  # the elbow
    head = [surface for surface in head if surface.style not in ("eye_02", "eye_03")]  # the same head with other eyes
    hairs = [surface for surface in kicker.surfaces("Hair*", "BeardFull", "Goatee") if not surface.mesh_object.name.startswith(("HairFade", "HairCap"))]
    kicker.keep_only([*torso, *shorts, *head, *hairs, *(surface for group in (arms, hands, sleeves, legs, boots, soles) for side in SIDES for surface in group[side])])
    results, landings = {}, {}
    movements = {}  # (clip, build) -> the places of the bones in all of its poses

    def look_at_contact(extremes, extras, seconds, kicking_foot):
        for style in sorted({boot.style for boot in boots[kicking_foot]}):
            gap = ball_gap(kicker, [boot for boot in boots[kicking_foot] if boot.style == style], blender_place(extras["ballPlace"]))
            extremes.note("boot, ball", gap, seconds)
            extremes.note("farthest boot, ball", gap, seconds, max)

    def look_at_hair(extremes, seconds):
        for hair in hairs:
            name = f"{hair.style}, shirt"
            extremes.note(name if any(name == measured_name for _, measured_name, _ in LIKE_IDLE) else "other hair, shirt", clearance(kicker, [hair], torso), seconds)

    def look_at_joins(build):
        """How far he jumps where one clip follows another, and whether a left-footed kick still is the mirror of the right-footed one."""
        for clip_name, foot in KICKING_FOOT.items():
            extremes, extras, places = results[clip_name, build], details[clip_name + CLIP_ENDINGS[build]], movements[clip_name, build]
            last_second = (len(places) - 1) / FRAMES_PER_SECOND
            for when, seconds, place_name, own, other in (("after idle", 0.0, "start", places[0], movements[CLIP_BEFORE_KICK[foot], build][0]),
                                                          ("before watching", last_second, "endPlace", places[-1], movements[CLIP_AFTER_KICK[foot], build][0])):
                extremes.note(f"hips, {when}", farthest(own, other, ("hips",)), seconds, max)
                extremes.note(f"feet, {when}", farthest(own, other, ("foot_left", "foot_right")), seconds, max)
                place = blender_place(extras["endPlace"] if place_name == "endPlace" else extras.get("startPlace", (0, 0, 0)))
                extremes.note(f"hips, {place_name}", numpy.linalg.norm((own["hips"] - place)[:2]) * 1000, seconds, max)
            if clip_name in LEFT_FOOTED_KICKS:
                middle = blender_place(extras["ballPlace"])[0]
                for frame, (own, right_footed) in enumerate(zip(places, movements[LEFT_FOOTED_KICKS[clip_name], build], strict=True)):
                    extremes.note("bones, mirrored kick", farthest(own, mirrored_places(right_footed, middle), own), frame / FRAMES_PER_SECOND, max)

    for build in CLIP_ENDINGS:
        kicker.set_build(shape_keys[build], bone_sizes[build])
        idle = Extremes()
        idle_frames = kicker.play("idle" + CLIP_ENDINGS[build])
        for frame in range(0, idle_frames + 1, 30):
            kicker.go_to(frame)
            if frame == 0:
                movements["idle", build] = [kicker.bone_places()]
            look_at_hair(idle, frame / FRAMES_PER_SECOND)
            for side in SIDES:
                idle.note("sleeve, shirt", clearance(kicker, upper_sleeves[side], torso), frame / FRAMES_PER_SECOND)
        results["idle", build] = idle
        for clip_name in KICKER_CLIPS:
            extremes, clip_soles = Extremes(), Soles(kicker, soles, CLIP_STANDS[clip_name])
            extras = details[clip_name + CLIP_ENDINGS[build]]
            kicking_foot, movements[clip_name, build] = KICKING_FOOT.get(clip_name), []
            for frame in range(kicker.play(clip_name + CLIP_ENDINGS[build]) + 1):
                kicker.go_to(frame)
                movements[clip_name, build].append(kicker.bone_places())
                seconds = frame / FRAMES_PER_SECOND
                for side, other_side in OTHER_SIDE.items():
                    for name, parts, obstacles in (
                            ("arm, shirt", arms[side], torso), ("arm, shorts", arms[side], shorts), ("arm, legs", arms[side], legs["left"] + legs["right"]),
                            ("arm, head", arms[side], head), ("arm, sleeve", arms[side], sleeves[other_side]), ("arm, sleeve", hands[side], sleeves[side]),
                            ("arm, arm", arms[side], arms[other_side]), ("sleeve, shirt", upper_sleeves[side], torso), ("boot, boot", boots[side], boots[other_side]),
                            ("boot, leg", boots[side], legs[other_side]), ("boot, shorts", boots[side], shorts + torso)):
                        extremes.note(name, clearance(kicker, parts, obstacles), seconds)
                clip_soles.look(extremes, seconds)
                look_at_hair(extremes, seconds)
                if kicking_foot:
                    ball = blender_place(extras["ballPlace"])
                    is_contact = frame == round(extras["ballContactSeconds"] * FRAMES_PER_SECOND)
                    if seconds <= extras["ballContactSeconds"]:
                        extremes.note("standing boot, ball", ball_gap(kicker, boots[OTHER_SIDE[kicking_foot]], ball), seconds)
                    if is_contact:
                        look_at_contact(extremes, extras, seconds, kicking_foot)
                    elif seconds < extras["ballContactSeconds"]:
                        extremes.note("boot before the contact, ball", ball_gap(kicker, boots[kicking_foot], ball), seconds)
            results[clip_name, build], landings[clip_name, build] = extremes, clip_soles.landings
        look_at_joins(build)
        # what would happen without the versions of each build
        results["clips of medium", build] = extremes = Extremes()
        for clip_name in RIGHT_FOOTED_KICKS:
            clip_soles, extras = Soles(kicker, soles, CLIP_STANDS[clip_name]), details[clip_name]
            for frame in range(kicker.play(clip_name) + 1):
                kicker.go_to(frame)
                clip_soles.look(extremes, frame / FRAMES_PER_SECOND)
                if frame == round(extras["ballContactSeconds"] * FRAMES_PER_SECOND):
                    look_at_contact(extremes, extras, frame / FRAMES_PER_SECOND, KICKING_FOOT[clip_name])
    return results, landings


# ---- the goalkeeper

def check_goalkeeper(goalkeeper, details):
    """clip -> Extremes, and clip -> when the feet land. He has long sleeves and gloves instead of bare arms."""
    arm_meshes, leg_meshes, boot_meshes = ("Gloves", "Body_gk_shirt"), ("Socks_gk_sock", "Body_skin"), ("Boots_boot", "Boots_boot_sole", "Boots_boot_accent")
    arms, gloves, legs, boots, soles = ({side: goalkeeper.surfaces(*names, bone_filter=bone_filter(side)) for side in SIDES} for names, bone_filter in (
        (arm_meshes, is_arm), (("Gloves",), on_side),
        (leg_meshes, on_side), (boot_meshes, on_side), (("Boots_boot_sole",), on_side)))
    shirt, shorts = goalkeeper.surfaces("Shirt_gk_shirt"), goalkeeper.surfaces("Body_gk_shorts", "Body_gk_trim")
    upper_sleeves = {side: goalkeeper.upper_arm(side, SHOULDER_SEAM, "Body_gk_shirt") for side in SIDES}  # the seam is always inside of the shirt
    head = goalkeeper.surfaces("Head", "HairKeeper", "Ears_skin", "Nose_skin")
    goalkeeper.keep_only([*shirt, *shorts, *head, *(surface for group in (arms, gloves, upper_sleeves, legs, boots, soles) for side in SIDES for surface in group[side])])
    ball_obstacles = shirt + shorts + head + legs["left"] + legs["right"]
    results, landings = {}, {}
    for clip_name in KEEPER_CLIPS:
        extremes, extras = Extremes(), details[clip_name]
        clip_soles = Soles(goalkeeper, soles, CLIP_STANDS[clip_name]) if clip_name in CLIP_STANDS else None
        last_frame = goalkeeper.play(clip_name)
        for frame in range(last_frame + 1):
            goalkeeper.go_to(frame)
            seconds = frame / FRAMES_PER_SECOND
            for side, other_side in OTHER_SIDE.items():
                for name, parts, obstacles in (
                        ("arm, shirt", arms[side], shirt), ("arm, shorts", arms[side], shorts), ("arm, legs", arms[side], legs["left"] + legs["right"]),
                        ("arm, head", arms[side], head), ("arm, arm", arms[side], arms[other_side]), ("sleeve, shirt", upper_sleeves[side], shirt),
                        ("boot, boot", boots[side], boots[other_side]), ("boot, leg", boots[side], legs[other_side]), ("boot, shorts", boots[side], shorts + shirt)):
                    extremes.note(name, clearance(goalkeeper, parts, obstacles), seconds)
            if clip_soles:
                clip_soles.look(extremes, seconds)
            for name, surfaces in (("shirt, grass", shirt), ("shorts, grass", shorts), ("arm, grass", arms["left"] + arms["right"]), ("head, grass", head),
                                   ("legs, grass", legs["left"] + legs["right"] + boots["left"] + boots["right"])):
                extremes.note(name, min(goalkeeper.points(surface)[:, 2].min() for surface in surfaces) * 1000, seconds)
            for side in SIDES:
                shoulder, elbow, wrist = (goalkeeper.bone_matrix(f"{part}_{side}")[:3, 3] for part in ("arm", "forearm", "hand"))
                bones = goalkeeper.armature.data.bones
                rest_length = sum((bones[f"{end}_{side}"].head_local - bones[f"{start}_{side}"].head_local).length for start, end in (("arm", "forearm"), ("forearm", "hand")))
                length = numpy.linalg.norm(elbow - shoulder) + numpy.linalg.norm(wrist - elbow)
                for name, is_moment in (("arm stretch", True), ("arm stretch at the start", frame == 0), ("arm stretch at the end", frame == last_frame)):
                    if is_moment:
                        extremes.note(name, (length / rest_length - 1) * 100, seconds, max)
                extremes.note("gloves, sideways", max(numpy.abs(goalkeeper.points(glove)[:, 0]).max() for glove in gloves[side]), seconds, max)
            if clip_name.startswith("keeper_dive") and min(goalkeeper.points(surface)[:, 2].min() for surface in shirt + shorts) * 1000 < BODY_LANDS:
                extremes.note("body on the grass", seconds, seconds)
            if "heldBallInLeftHand" in extras and seconds >= extras.get("ballTouchSeconds", 0.0):
                held_balls = {side: (goalkeeper.bone_matrix(f"hand_{side}") @ (*extras[f"heldBallIn{side.capitalize()}Hand"], 1.0))[:3] for side in SIDES}
                extremes.note("held ball, two hands", numpy.linalg.norm(held_balls["left"] - held_balls["right"]) * 1000, seconds, max)
                extremes.note("held ball, body", ball_gap(goalkeeper, ball_obstacles, held_balls["left"]), seconds)
                extremes.note("held ball, grass", (held_balls["left"][2] - BALL_RADIUS) * 1000, seconds)
                if "ballTouchPlace" in extras and frame == round(extras["ballTouchSeconds"] * FRAMES_PER_SECOND):
                    ball = blender_place(extras["ballTouchPlace"])
                    for side in SIDES:
                        extremes.note(f"{side} glove, ball", ball_gap(goalkeeper, gloves[side], ball), seconds)
                        extremes.note(f"{side} hand, place of the ball", numpy.linalg.norm(held_balls[side] - ball) * 1000, seconds)
        results[clip_name] = extremes
        if clip_soles:
            landings[clip_name] = clip_soles.landings
    return results, landings


# ---- the report

class Report:
    """Prints tables and remembers what is out of its limits."""

    def __init__(self):
        self.failures = []

    def cell(self, row_name, measured_name, measured, limits):
        if measured is None:
            return "-"
        value, seconds = measured
        lowest, highest = limits
        text = f"> {SEARCH_DISTANCE:.0f}" if value >= SEARCH_DISTANCE else f"{value:.1f}".replace("-0.0", "0.0")
        if not lowest <= value <= highest:
            self.failures.append(f"{row_name}: {measured_name} is {value:.1f} at {seconds:.2f} s, it has to be {'at least' if highest == math.inf else 'between'} {lowest}{'' if highest == math.inf else f' and {highest}'}")
            return f"**{text}**"
        return text

    @staticmethod
    def table(title, header, rows):
        print(f"\n**{title}**\n\n| {' | '.join(header)} |\n|{' --- |' * len(header)}")
        for row in rows:
            print(f"| {' | '.join(row)} |")

    def measured_table(self, title, first_header, columns, results):
        """results: (cells of the first columns, clip, Extremes)"""
        self.table(title, [*first_header, *(column[0] for column in columns)], [
            [*first_cells, *(self.cell(" ".join(first_cells), name, extremes.values.get(name), KNOWN_ISSUES.get((clip_name, name), limits)) for _, name, limits in columns)]
            for first_cells, clip_name, extremes in results])


def compare_skeletons(report, armatures):
    """The clips move the bones by their name, so all skeletons need the same names, parents and resting places."""
    first_armature, *other_armatures = armatures.values()
    rows = []
    for file_name, armature in armatures.items():
        difference = 0.0
        if armature in other_armatures:
            if {bone.name: bone.parent and bone.parent.name for bone in armature.data.bones} != {bone.name: bone.parent and bone.parent.name for bone in first_armature.data.bones}:
                report.failures.append(f"{file_name}: other bones")
                continue
            difference = max(numpy.abs(numpy.array(bone.matrix_local) - numpy.array(armature.data.bones[bone.name].matrix_local)).max() for bone in first_armature.data.bones)
            if difference > 1e-4:
                report.failures.append(f"{file_name}: the resting pose is another one")
        rows.append([file_name, armature.name.split(".")[0], str(len(armature.data.bones)), f"{difference:.6f}"])
    report.table("Skeletons", ["File", "Root", "Bones", "Largest difference of the resting pose"], rows)


def inner_side_of_post():
    """Meters from the middle of the goal."""
    goal_frame = bpy.data.objects["GoalFrame"]
    places = numpy.array([goal_frame.matrix_world @ vertex.co for vertex in goal_frame.data.vertices])
    return numpy.abs(places[places[:, 2] < 1.0][:, 0]).min()


def list_clips(report, clips):
    """What is in the file: the numbers that the frontend uses."""
    def written(name, value):
        if name.startswith("heldBall"):  # they only make sense in the space of the hands
            return f"`{name}`"
        return f"`{name}` ({', '.join(f'{number:g}' for number in value)})" if isinstance(value, list) else f"`{name}` {value:g}"

    report.table(f"Clips ({len(clips)} in {os.path.getsize(ANIMATIONS_FILE) / 1e6:.2f} MB)", ["Clip", "Seconds", "Tracks", "Moments and places"], [
        [f"`{clip_name}`", f"{clip['seconds']:.1f}", str(clip["tracks"]), ", ".join(written(name, value) for name, value in sorted(clip["extras"].items())) or "-"]
        for clip_name, clip in clips.items()])


def list_landings(report, kicker_landings, keeper_landings):
    def written(landings):
        return [", ".join(f"{seconds:.2f}" for seconds in landings[side]) or "-" for side in SIDES]

    for (clip_name, build), landings in kicker_landings.items():
        if landings != kicker_landings[clip_name, "medium"]:
            report.failures.append(f"{clip_name} {build}: the feet land at other moments than in the medium build")
    report.table("When the feet land (seconds)", ["Clip", "left foot", "right foot"], [
        [f"`{clip_name}`", *written(landings)]
        for clip_name, landings in (*((clip_name, kicker_landings[clip_name, "medium"]) for clip_name in KICKS), *((clip_name, keeper_landings[clip_name]) for clip_name in SAVES))])


def main():
    report = Report()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FRAMES_PER_SECOND  # so a frame of Blender is a pose of the file
    clips = read_clips()
    details = {clip_name: clip["extras"] for clip_name, clip in clips.items()}
    kicker_armature, keeper_armature, animations_armature = load(AVATAR_FILE), load(SCENE_FILE), load(ANIMATIONS_FILE)
    compare_skeletons(report, {"avatar.glb": kicker_armature, "penalty-scene.glb": keeper_armature, "penalty-animations.glb": animations_armature})
    list_clips(report, clips)
    post = inner_side_of_post()
    keeper_armature.parent.location = (0, 0, 0)  # his group stands in the goal
    kicker_results, kicker_landings = check_kicker(Character(kicker_armature), *build_settings(), details)
    keeper_results, keeper_landings = check_goalkeeper(Character(keeper_armature), details)
    list_landings(report, kicker_landings, keeper_landings)

    kicks = [([f"`{clip_name}`", build], clip_name, kicker_results[clip_name, build]) for clip_name in KICKER_CLIPS for build in CLIP_ENDINGS]
    report.measured_table("Kicker: smallest clearances (mm)", ["Clip", "Build"], KICKER_CLEARANCES, kicks)
    farthest = (("farthest boot to ball", "farthest boot, ball", CONTACT[0][2]),)
    report.measured_table("Kicker: feet and ball (mm)", ["Clip", "Build"], (*FEET, CONTACT[0], *farthest, *CONTACT[1:]), kicks)
    rows = []
    for first_cells, clip_name, extremes in kicks:
        cells = []
        for _, name, deeper in LIKE_IDLE:
            depth, idle_depth = (max(-values[name][0], 0.0) for values in (extremes.values, kicker_results["idle", first_cells[1]].values))
            text = f"{depth:.1f} ({idle_depth:.1f})" if depth or idle_depth else "0"
            if depth - idle_depth > deeper:
                report.failures.append(f"{' '.join(first_cells)}: {name} is {-depth:.1f} at {extremes.values[name][1]:.2f} s, in idle {-idle_depth:.1f}")
                text = f"**{text}**"
            cells.append(text)
        rows.append([*first_cells, *cells])
    report.table("Kicker: how deep it is in the shirt, and in brackets the same in idle (mm)", ["Clip", "Build", *(title for title, _, _ in LIKE_IDLE)], rows)
    report.measured_table("Kicker: how far he jumps from clip to clip, and how far he is from where he has to be (mm)", ["Clip", "Build"], JOINS, [kick for kick in kicks if kick[1] in KICKS])

    saves = [([f"`{clip_name}`"], clip_name, extremes) for clip_name, extremes in keeper_results.items()]
    report.measured_table("Goalkeeper: smallest clearances (mm)", ["Clip"], KEEPER_CLEARANCES, saves)
    report.measured_table("Goalkeeper: feet, and height over the grass (mm)", ["Clip"], KEEPER_FEET, saves)
    report.measured_table("Goalkeeper: ball (mm)", ["Clip"], KEEPER_BALL, [save for save in saves if "held ball, two hands" in save[2].values])

    report.table("Goalkeeper: on the grass", ["Clip", "body lands (s)", "gloves reach x (m)", "inner side of the post (m)", "arms longer at the start, %", "at the end, %"], [
        [*first_cells, *(f"{extremes.values[name][0]:.{digits}f}" if name in extremes.values else "-" for name, digits in (("body on the grass", 2), ("gloves, sideways", 2))),
         f"{post:.2f}", *(f"{extremes.values[f'arm stretch at the {end}'][0]:.1f}".replace("-0.0", "0.0") for end in ("start", "end"))]
        for first_cells, clip_name, extremes in saves if clip_name.endswith(SIDES)])
    report.failures += [f"{clip_name}: the gloves reach the post" for clip_name, extremes in keeper_results.items() if extremes.values["gloves, sideways"][0] >= post]

    without_versions = [(build, kicker_results["clips of medium", build].values) for build in CLIP_ENDINGS if CLIP_ENDINGS[build]]
    report.table("The right-footed kicks of the medium build played by the others (mm): why they have their own", ["Build", *(title for title, _, _ in FEET), "boot to ball", "farthest boot to ball"], [
        [build, *(f"{values[name][0]:.1f}" for name in (*(name for _, name, _ in FEET), "boot, ball", "farthest boot, ball"))] for build, values in without_versions])

    report.table("Known issues: the worst value of today and the limit it has instead of the general one", ["Clip", "What", "Value", "Second", "Limit"], [
        [f"`{clip_name}`", name, f"{keeper_results[clip_name].values[name][0]:.1f}", f"{keeper_results[clip_name].values[name][1]:.2f}", f"{lowest if highest == math.inf else highest}"]
        for (clip_name, name), (lowest, highest) in KNOWN_ISSUES.items()])

    print(f"\n{len(report.failures)} values out of their limits")
    for failure in report.failures:
        print(f"  {failure}")
    if report.failures:
        sys.exit(1)


if __name__ == "__main__":
    main()
