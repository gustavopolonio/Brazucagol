"""Adds the skeleton, skin weights, body-build shape keys and animation clips, then exports the GLB.

Open frontend/avatar-source/avatar.blend (so the export lands in frontend/public/avatar/avatar.glb),
then run AFTER build_avatar.py in the same Blender session:
    exec(open("build_avatar.py").read()); exec(open("build_rig.py").read())
Set EXPORT_PATH to export elsewhere, or SKIP_EXPORT = True to only pose the scene for previews.

Clothes, arms and legs are skinned (smooth elbows, knees and shoulders); everything else is parented to one bone.
"""
import json
import math
import os
import struct

import bpy
import numpy
from io_scene_gltf2.blender.exp import accessors, primitive_attributes, primitive_extract
from io_scene_gltf2.io.exp import meshopt
from io_scene_gltf2.io.exp.meshopt import MeshoptEncoder
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree


def compact_triangle_order(indices):
    """Walk the surface triangle by triangle, so neighbours are stored together (meshopt compresses that far better)."""
    triangles = indices.reshape(-1, 3).tolist()
    triangles_of_edge = {}
    for triangle_index, (first, second, third) in enumerate(triangles):
        for edge in ((first, second), (second, third), (third, first)):
            triangles_of_edge.setdefault(edge, []).append(triangle_index)
    visited = [False] * len(triangles)
    ordered = []
    for seed in range(len(triangles)):
        pending = [(seed, 0)]
        while pending:
            triangle_index, rotation = pending.pop()
            if visited[triangle_index]:
                continue
            visited[triangle_index] = True
            corners = triangles[triangle_index]
            corners = corners[rotation:] + corners[:rotation]
            ordered.append(corners)
            # the last two edges are the freshest ones in the encoder's memory: continue there
            for start, end in ((corners[0], corners[1]), (corners[2], corners[0]), (corners[1], corners[2])):
                for neighbour in triangles_of_edge.get((end, start), ()):
                    if not visited[neighbour]:
                        pending.append((neighbour, triangles[neighbour].index(end)))
    return numpy.array(ordered, dtype=indices.dtype).ravel()


def with_compact_order(primitive):
    """Same triangles, stored in walking order with vertices numbered by first use."""
    if primitive["indices"] is None:
        return primitive
    indices = compact_triangle_order(primitive["indices"])
    used, first_positions = numpy.unique(indices, return_index=True)
    order = used[numpy.argsort(first_positions)]
    new_numbers = numpy.zeros(int(indices.max()) + 1, dtype=indices.dtype)
    new_numbers[order] = numpy.arange(len(order))
    primitive["indices"] = new_numbers[indices]
    for name, attribute in primitive["attributes"].items():
        if isinstance(attribute, dict):
            attribute["data"] = attribute["data"][order]
        else:  # joints and weights are flat lists, four values per vertex
            primitive["attributes"][name] = numpy.array(attribute).reshape(-1, 4)[order].ravel().tolist()
    return primitive


def turned_normals(function, points, normals, step=0.0005):
    """Normals of a surface after its points were moved by function: inverse transpose of the local deformation."""
    columns = [(function(points + offset) - function(points - offset)) / (2 * step) for offset in numpy.eye(3) * step]
    turned = numpy.linalg.solve(numpy.stack(columns, axis=1), normals[:, :, None])[:, :, 0]  # rows = d(moved)/d(axis)
    return turned / numpy.linalg.norm(turned, axis=1, keepdims=True)


def restore_sculpted_normals(mesh, primitive):
    """The exporter forgets custom normals when a mesh has shape keys: nose and lips would show a border."""
    corner_normals = numpy.empty(len(mesh.loops) * 3)
    mesh.corner_normals.foreach_get("vector", corner_normals)
    loop_vertices = numpy.empty(len(mesh.loops), dtype=int)
    mesh.loops.foreach_get("vertex_index", loop_vertices)
    vertex_normals = numpy.zeros((len(mesh.vertices), 3))
    vertex_normals[loop_vertices] = corner_normals.reshape(-1, 3)
    tree = KDTree(len(mesh.vertices))
    for vertex in mesh.vertices:
        tree.insert(vertex.co, vertex.index)
    tree.balance()
    attributes = primitive["attributes"]
    exported = attributes["POSITION"]["data"]
    points = numpy.column_stack([exported[:, 0], -exported[:, 2], exported[:, 1]]).astype(float)  # glTF is Y up
    points -= points.min(axis=0) - mesh_points(mesh).min(axis=0)  # skinned meshes are exported in the space of the body
    normals = vertex_normals[[tree.find(point)[1] for point in points]]

    def y_up(vectors):
        return numpy.column_stack([vectors[:, 0], vectors[:, 2], -vectors[:, 1]]).astype(numpy.float32)

    attributes["NORMAL"]["data"] = y_up(normals)
    for index, shape_key in enumerate(mesh.shape_keys.key_blocks[1:]):
        attributes[f"MORPH_NORMAL_{index}"]["data"] = y_up(turned_normals(shape_function(mesh.name, shape_key.name), points, normals) - normals)


# (animation, bone, "rotation" | "translation") of everything that ever leaves the rest pose
MOVING_TRACKS = set()


def remove_still_tracks(path):
    """The exporter writes three tracks for every bone, but most of them stay in the rest pose."""
    with open(path, "rb") as file:
        content = file.read()
    json_length = struct.unpack("<I", content[12:16])[0]
    document = json.loads(content[20:20 + json_length])
    binary = content[20 + json_length + 8:]
    for animation in document["animations"]:
        channels = [channel for channel in animation["channels"]
                    if (animation["name"], document["nodes"][channel["target"]["node"]]["name"], channel["target"]["path"]) in MOVING_TRACKS]
        used_samplers = sorted({channel["sampler"] for channel in channels})
        animation["samplers"] = [animation["samplers"][index] for index in used_samplers]
        animation["channels"] = [{**channel, "sampler": used_samplers.index(channel["sampler"])} for channel in channels]

    # forget the accessors and buffer views nobody uses any more
    holders = [(sampler, key) for animation in document["animations"] for sampler in animation["samplers"] for key in ("input", "output")]
    holders += [(skin, "inverseBindMatrices") for skin in document.get("skins", ())]
    for mesh in document.get("meshes", ()):
        for primitive in mesh["primitives"]:
            holders.append((primitive, "indices"))
            holders += [(attributes, key) for attributes in (primitive["attributes"], *primitive.get("targets", [])) for key in attributes]
    used_accessors = sorted({holder[key] for holder, key in holders})
    new_accessor = {old: new for new, old in enumerate(used_accessors)}
    for holder, key in holders:
        holder[key] = new_accessor[holder[key]]
    document["accessors"] = [document["accessors"][index] for index in used_accessors]
    assert "images" not in document
    # morph targets that move few vertices are sparse: they point to two more views
    view_holders = [holder for accessor in document["accessors"] for holder in (accessor, *(accessor.get("sparse", {}).get(key) for key in ("indices", "values"))) if holder and "bufferView" in holder]
    used_views = sorted({holder["bufferView"] for holder in view_holders})
    for holder in view_holders:
        holder["bufferView"] = used_views.index(holder["bufferView"])
    document["bufferViews"] = [document["bufferViews"][index] for index in used_views]
    # Shorter text: the target of a view is only a hint, the fallback buffer has no content (its views can all start at 0),
    # LINEAR is what a sampler does anyway and a hundredth of a millimeter is enough for the bounds.
    for view in document["bufferViews"]:
        view.pop("target", None)
        if document["buffers"][view["buffer"]].get("extensions"):
            view.pop("byteOffset", None)
    for animation in document["animations"]:
        for sampler in animation["samplers"]:
            if sampler.get("interpolation") == "LINEAR":
                del sampler["interpolation"]
    for accessor in document["accessors"]:
        for bound in ("min", "max"):
            if bound in accessor and accessor["type"] == "VEC3":
                accessor[bound] = [round(value, 5) for value in accessor[bound]]
    packed = bytearray()
    offsets = {}  # equal data is stored once: the three idle clips breathe the same way
    for view in document["bufferViews"]:
        stored = view.get("extensions", {}).get("EXT_meshopt_compression", view)
        if stored["buffer"] != 0:
            continue
        start = stored.get("byteOffset", 0)
        data = binary[start:start + stored["byteLength"]]
        if data in offsets:
            stored["byteOffset"] = offsets[data]
            continue
        packed += bytes(-len(packed) % 16)
        stored["byteOffset"] = offsets[data] = len(packed)
        packed += data
    packed += bytes(-len(packed) % 4)
    document["buffers"][0]["byteLength"] = len(packed)
    text = json.dumps(document, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as file:
        file.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(packed)))
        file.write(struct.pack("<I4s", len(text), b"JSON") + text)
        file.write(struct.pack("<I4s", len(packed), b"BIN\0") + bytes(packed))


def default_export_path():
    """frontend/public/avatar/avatar.glb when run from frontend/avatar-source/avatar.blend."""
    if bpy.data.filepath:
        source_directory = os.path.dirname(bpy.data.filepath)
        if os.path.basename(source_directory) == "avatar-source":
            return os.path.join(os.path.dirname(source_directory), "public", "avatar", "avatar.glb")
    raise RuntimeError(
        "Open frontend/avatar-source/avatar.blend before running this script, "
        "or set EXPORT_PATH explicitly (refusing to export the avatar to an unknown location)."
    )


SKIP_EXPORT = bool(globals().get("SKIP_EXPORT"))
EXPORT_PATH = None if SKIP_EXPORT else (globals().get("EXPORT_PATH") or default_export_path())

scene = bpy.context.scene
for stale_action in list(bpy.data.actions):
    bpy.data.actions.remove(stale_action)

# ------------------------------------------------------------------ armature
skeleton = json.loads(scene["avatar_skeleton"])
shoulder, elbow, wrist, knuckles = (Vector(skeleton[key]) for key in ("shoulder", "elbow", "wrist", "knuckles"))
# finger name: joints of the left hand from the palm to the tip
FINGER_JOINTS = {finger_name: [Vector(joint) for joint in joints] for finger_name, joints in skeleton["fingers"].items()}
# Only the bones a ring needs: the ring finger bends with the middle one and the end of the little finger stays as it is.
FINGER_PARTS = {"thumb": ("base", "middle", "tip"), "index": ("base", "middle", "tip"), "middle": ("base", "middle", "tip"), "little": ("base", "middle")}
FINGER_BONES = {**{finger_name: finger_name for finger_name in FINGER_PARTS}, "ring": "middle"}
leg_x, knee_z, ankle_z = skeleton["leg_x"], skeleton["knee_z"], skeleton["ankle_z"]
HIP_Z = 0.80


def other_side(position):
    return Vector((-position[0], position[1], position[2]))


BONE_DEFINITIONS = {
    # name: (head, tail, parent)
    "hips": ((0, 0, HIP_Z), (0, 0, 0.94), None),
    "spine": ((0, 0, 0.94), (0, 0, 1.40), "hips"),
    "head": ((0, 0.005, 1.46), (0, 0.005, 1.95), "spine"),
}
for side_name, mirror in (("left", Vector), ("right", other_side)):
    # the pupils turn around the center of the eyeball
    eye_center = next(candidate for candidate in bpy.data.objects if candidate.name.startswith("Iris") and (candidate.location.x > 0) == (side_name == "left")).location
    BONE_DEFINITIONS[f"eye_{side_name}"] = (eye_center.copy(), eye_center + Vector((0, 0, 0.05)), "head")
    BONE_DEFINITIONS[f"arm_{side_name}"] = (mirror(shoulder), mirror(elbow), "spine")
    BONE_DEFINITIONS[f"forearm_{side_name}"] = (mirror(elbow), mirror(wrist), f"arm_{side_name}")
    BONE_DEFINITIONS[f"hand_{side_name}"] = (mirror(wrist), mirror(knuckles), f"forearm_{side_name}")
    for finger_name, parts in FINGER_PARTS.items():
        neighbours = [joints for name, joints in FINGER_JOINTS.items() if FINGER_BONES[name] == finger_name]
        joints = [sum(places, Vector((0, 0, 0))) / len(places) for places in zip(*neighbours)]
        for part, start, end, parent_name in zip(parts, joints, joints[1:], ("hand", f"{finger_name}_base", f"{finger_name}_middle")):
            BONE_DEFINITIONS[f"{finger_name}_{part}_{side_name}"] = (mirror(start), mirror(end), f"{parent_name}_{side_name}")
    BONE_DEFINITIONS[f"leg_{side_name}"] = (mirror((leg_x, 0, HIP_Z)), mirror((leg_x, 0, knee_z)), "hips")
    BONE_DEFINITIONS[f"shin_{side_name}"] = (mirror((leg_x, 0, knee_z)), mirror((leg_x, 0, ankle_z)), f"leg_{side_name}")
    BONE_DEFINITIONS[f"foot_{side_name}"] = (mirror((leg_x, 0, ankle_z)), mirror((leg_x, 0, 0.02)), f"shin_{side_name}")

armature = bpy.data.armatures.new("AvatarArmature")
armature_object = bpy.data.objects.new("AvatarArmature", armature)
scene.collection.objects.link(armature_object)
bpy.context.view_layer.objects.active = armature_object
bpy.ops.object.mode_set(mode="EDIT")
for bone_name, (head_position, tail_position, parent_name) in BONE_DEFINITIONS.items():
    bone = armature.edit_bones.new(bone_name)
    bone.head = head_position
    bone.tail = tail_position
    if parent_name:
        bone.parent = armature.edit_bones[parent_name]
bpy.ops.object.mode_set(mode="OBJECT")

# -------------------------------------------------------------- skin weights


def ramp(low, high, value):
    ratio = numpy.clip((value - low) / (high - low), 0.0, 1.0)
    return ratio * ratio * (3.0 - 2.0 * ratio)


def mesh_points(mesh):
    coordinates = numpy.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", coordinates)
    return coordinates.reshape(-1, 3)


def arm_distance(points, side):
    direction = numpy.array((elbow - shoulder).normalized())
    folded = points * numpy.array([side, 1, 1])
    return (folded - numpy.array(shoulder)) @ direction


def trunk_weights(lowest, highest):
    """The sleeves are pieces of their own, so the body of the shirt only follows the trunk: the hem follows the hips."""
    def weights(points):
        lower = 1 - ramp(lowest, highest, points[:, 2])
        return {"hips": lower, "spine": 1 - lower}
    return weights


shirt_weights = trunk_weights(0.87, 1.02)
tucked_shirt_weights = trunk_weights(0.925, 1.07)  # the waistband holds it


def is_tucked(mesh_name):
    """The shirt and the numbers of the option "tucked" (Torso_tucked, CollarNumberBack_tucked...)."""
    return mesh_name.split(".")[0].endswith("_tucked")


def smooth_weights(mesh, points, weights, passes=4):
    """Average the weights with the neighbours, so the cloth folds softly instead of in spikes."""
    # vertices split along colour borders share a position: they have to stay together
    _, shared = numpy.unique(numpy.round(points, 5), axis=0, return_inverse=True)
    shared = shared.ravel()
    edges = numpy.empty(len(mesh.edges) * 2, dtype=int)
    mesh.edges.foreach_get("vertices", edges)
    first, second = shared[edges.reshape(-1, 2)].T
    count = shared.max() + 1
    neighbours = numpy.bincount(first, minlength=count) + numpy.bincount(second, minlength=count)
    smoothed = {}
    for group_name, values in weights.items():
        merged = numpy.zeros(count)
        merged[shared] = values
        for _ in range(passes):
            total = numpy.bincount(first, merged[second], count) + numpy.bincount(second, merged[first], count)
            merged = 0.5 * merged + 0.5 * total / numpy.maximum(neighbours, 1)
        smoothed[group_name] = merged[shared]
    return smoothed


def sleeve_weights(points):
    """The sleeve and the armband turn with the upper arm, inside the round shoulder of the shirt."""
    is_left = (points[:, 0] > 0).astype(float)
    return {"arm_left": is_left, "arm_right": 1 - is_left}


def shorts_weights(points):
    weights = {}
    leg_amount = 1 - ramp(0.690, 0.845, points[:, 2])
    left_share = ramp(-0.012, 0.012, points[:, 0])
    weights["leg_left"] = leg_amount * left_share
    weights["leg_right"] = leg_amount * (1 - left_share)
    weights["hips"] = 1 - leg_amount
    return weights


def arm_weights(side_name, side):
    def weights(points):
        distance = arm_distance(points, side)
        elbow_distance = (elbow - shoulder).length
        wrist_distance = (wrist - shoulder).length
        forearm = ramp(elbow_distance - 0.075, elbow_distance + 0.075, distance)
        hand = ramp(wrist_distance - 0.036, wrist_distance + 0.034, distance)  # a long soft bend, without a knob
        return {f"arm_{side_name}": 1 - forearm, f"forearm_{side_name}": forearm - hand,
                **{name: hand * share for name, share in finger_shares(points * numpy.array([side, 1, 1]), side_name).items()}}
    return weights


def finger_place(points, joints):
    """Distance to a finger and the place along it (below 0 in the palm, over the whole length past the tip)."""
    nearest, place, travelled = numpy.full(len(points), numpy.inf), numpy.zeros(len(points)), 0.0
    for index, (start, end) in enumerate(zip(joints, joints[1:])):
        length = (end - start).length
        direction = numpy.array(end - start) / length
        along = numpy.clip((points - numpy.array(start)) @ direction, -0.030 if index == 0 else 0.0, 0.030 if index == len(joints) - 2 else length)
        distance = numpy.linalg.norm(points - numpy.array(start) - along[:, None] * direction, axis=1)
        is_closer = distance < nearest
        nearest, place = numpy.where(is_closer, distance, nearest), numpy.where(is_closer, travelled + along, place)
        travelled += length
    return nearest, place


# half of the length of skin that bends around each joint, from the palm to the tip
JOINT_SOFTNESS = {"thumb": (0.028, 0.0160, 0.0125)}
FINGER_SOFTNESS = (0.0140, 0.0125, 0.0090)


def finger_shares(points, side_name):
    """How much of the hand follows each finger bone."""
    places = {finger_name: finger_place(points, joints) for finger_name, joints in FINGER_JOINTS.items()}
    nearest = numpy.min([distance for distance, _ in places.values()], axis=0)
    # two fingers share the skin of the groove between them
    closeness = {finger_name: numpy.exp(-(distance - nearest) / 0.0012) for finger_name, (distance, _) in places.items()}
    total = sum(closeness.values())
    shares = {f"{finger_name}_{part}_{side_name}": 0 for finger_name, parts in FINGER_PARTS.items() for part in parts}
    for finger_name, (_, place) in places.items():
        joints = FINGER_JOINTS[finger_name]
        joint_places = numpy.cumsum([0.0, *((end - start).length for start, end in zip(joints[:-2], joints[1:]))])
        bent = [ramp(joint_place - softness, joint_place + softness, place) for joint_place, softness in zip(joint_places, JOINT_SOFTNESS.get(finger_name, FINGER_SOFTNESS))]
        parts = FINGER_PARTS[FINGER_BONES[finger_name]]
        for part, before, after in zip(parts, bent, [*bent[1:len(parts)], 0]):
            shares[f"{FINGER_BONES[finger_name]}_{part}_{side_name}"] += closeness[finger_name] / total * (before - after)
    shares[f"hand_{side_name}"] = 1 - sum(shares.values())
    return shares


def smooth_fingers(mesh, points, weights, passes=32):
    """The skin between two fingers that bend differently stretches evenly. A vertex can follow four bones: the strongest stay."""
    fingers = [name for name in weights if name.split("_")[0] in FINGER_JOINTS]
    hand_name = next(name for name in weights if name.startswith("hand_"))
    whole_hand = weights[hand_name] + sum(weights[name] for name in fingers)
    smoothed = smooth_weights(mesh, points, {name: weights[name] for name in fingers}, passes)
    weights = {**weights, **smoothed, hand_name: numpy.maximum(whole_hand - sum(smoothed.values()), 0)}
    table = numpy.stack(list(weights.values()))
    table = numpy.where(table >= numpy.sort(table, axis=0)[-4], table, 0)
    return dict(zip(weights, table / table.sum(axis=0)))


def leg_weights(side_name):
    def weights(points):
        shin = 1 - ramp(knee_z - 0.050, knee_z + 0.050, points[:, 2])
        return {f"leg_{side_name}": 1 - shin, f"shin_{side_name}": shin}
    return weights


def long_hair_weights(points):
    """The tips of the long hair rest on the back: they follow the head less and less on the way down."""
    head_share = ramp(1.36, 1.54, points[:, 2])
    return {"head": head_share, "spine": 1 - head_share}


# Character faces -Y, so its left side is +X.
PUPIL_PARTS = ("Iris", "Pupil")  # the white of the eye and the reflections of the lamp stay with the head
HEAD_PARTS = ("Head", "Eye", "Brow", "Nose", "Ear", "Mouth", "Hair", "Goatee", "Beard")
SPINE_PARTS = ("Neck", "Collar")
SHIN_PARTS = ("ShinGuard", "Sock")
FOOT_PARTS = ("Boot",)


def binding_for(object_name, center_x):
    """(bone name, None) for rigid parts or (None, weight function) for skinned ones."""
    side_name, side = ("left", 1) if center_x > 0 else ("right", -1)
    if object_name.startswith("Sleeve"):
        return None, sleeve_weights
    if object_name.startswith("Armband"):  # a rigid ring on the upper arm, in front of the folds of the sleeve
        return None, sleeve_weights
    if object_name.startswith("Torso"):
        return None, shirt_weights
    if object_name.startswith("Shorts"):
        return None, shorts_weights
    if object_name.startswith("ArmSkin"):
        return None, arm_weights(side_name, side)
    if object_name.startswith(("LegSkin", "SockOverKnee")):  # the long sock bends exactly like the skin under it
        return None, leg_weights(side_name)
    if object_name.startswith(FOOT_PARTS):
        return f"foot_{side_name}", None
    if object_name.startswith(SHIN_PARTS):
        return f"shin_{side_name}", None
    if object_name.startswith(PUPIL_PARTS):
        return f"eye_{side_name}", None
    if object_name.startswith(("HairLong", "HairCapLong")):
        return None, long_hair_weights
    if object_name.startswith(HEAD_PARTS):
        return "head", None
    if object_name.startswith(SPINE_PARTS):
        return "spine", None
    return None, None


bpy.context.view_layer.update()
unassigned = []
mesh_objects = [candidate for candidate in bpy.data.objects if candidate.type == "MESH"]
for mesh_object in mesh_objects:
    clean_name = mesh_object.name.split(".")[0]
    points = mesh_points(mesh_object.data)
    bone_name, weight_function = binding_for(clean_name, mesh_object.location.x + points[:, 0].mean() * mesh_object.scale.x)
    if weight_function is not None:
        if clean_name.startswith("Torso"):
            weight_function = tucked_shirt_weights if is_tucked(mesh_object.data.name) else shirt_weights
        weights = weight_function(points)
        if clean_name.startswith("Torso"):
            weights = smooth_weights(mesh_object.data, points, weights, passes=9)
        if clean_name.startswith("ArmSkin"):
            weights = smooth_fingers(mesh_object.data, points, weights)
        for group_name, values in weights.items():
            group = mesh_object.vertex_groups.new(name=group_name)
            for vertex_index in numpy.nonzero(values > 0.004)[0]:
                group.add([int(vertex_index)], float(values[vertex_index]), "REPLACE")
        mesh_object.parent = armature_object
        modifier = mesh_object.modifiers.new("Armature", "ARMATURE")
        modifier.object = armature_object
    elif bone_name is not None:
        world_matrix = Matrix.LocRotScale(mesh_object.location, mesh_object.rotation_euler, mesh_object.scale)
        bone = armature.bones[bone_name]
        mesh_object.parent = armature_object
        mesh_object.parent_type = "BONE"
        mesh_object.parent_bone = bone_name
        # bone children hang from the bone TAIL
        tail_matrix = bone.matrix_local @ Matrix.Translation((0, bone.length, 0))
        mesh_object.matrix_parent_inverse = Matrix.Identity(4)
        mesh_object.matrix_basis = tail_matrix.inverted() @ world_matrix
    else:
        unassigned.append(mesh_object.name)

# ---------------------------------------------------------------- shape keys


def lean_build(points):
    waist = numpy.exp(-((points[:, 2] - 1.03) / 0.16) ** 2)
    neck_guard = 1 - ramp(1.24, 1.34, points[:, 2])  # the neck keeps its size, so the collar must too
    legs_guard = ramp(0.74, 0.88, points[:, 2])  # the thighs keep their size, so the shorts' legs must too
    scale = 1 - (0.045 + 0.115 * waist) * neck_guard * legs_guard
    return points * numpy.column_stack([scale, scale, numpy.ones(len(points))])


def fat_build(points):
    """Round belly that hangs a little to the front, wider hips and chest."""
    belly = numpy.exp(-((points[:, 2] - 0.985) / 0.155) ** 2)
    hips = numpy.exp(-((points[:, 2] - 0.80) / 0.13) ** 2)
    chest = numpy.exp(-((points[:, 2] - 1.24) / 0.12) ** 2)
    neck_guard = 1 - ramp(1.30, 1.38, points[:, 2])
    legs_guard = ramp(0.58, 0.70, points[:, 2])
    scale_x = 1 + (0.27 * belly + 0.12 * hips * legs_guard + 0.07 * chest) * neck_guard
    front = points[:, 1] < 0
    scale_y = 1 + ((0.46 * front + 0.20 * ~front) * belly + 0.15 * hips * legs_guard + 0.10 * chest) * neck_guard
    return points * numpy.column_stack([scale_x, scale_y, numpy.ones(len(points))])


def tucked_fat_build(points):
    """The tucked shirt lies close to the waist. The belly needs more cloth, which hangs a little over the waistband."""
    room = numpy.exp(-((points[:, 2] - 0.995) / 0.065) ** 2)
    room_y = numpy.where(points[:, 1] < 0, 0.115, 0.070) * room
    return fat_build(points * numpy.column_stack([1 + 0.095 * room, 1 + room_y, numpy.ones(len(points))]))


def arm_girth(points, girth):
    """Thinner or thicker arms with their sleeves, fading out towards the shoulder and the wrist."""
    side = numpy.where(points[:, 0] > 0, 1, -1)
    folded = points * numpy.column_stack([side, numpy.ones((len(points), 2))]) - numpy.array(shoulder)
    direction = numpy.array((elbow - shoulder).normalized())
    distance = folded @ direction
    across = folded - distance[:, None] * direction
    elbow_distance, wrist_distance = (elbow - shoulder).length, (wrist - shoulder).length
    amount = (girth - 1) * ramp(0.0, 0.09, distance) * numpy.clip((wrist_distance - distance) / (wrist_distance - elbow_distance), 0, 1)
    amount = amount * (1 - ramp(0.074, 0.092, numpy.linalg.norm(across, axis=1)))  # not the side of the chest
    return points + across * amount[:, None] * numpy.column_stack([side, numpy.ones((len(points), 2))])


def leg_girth(calf, knee, thigh):
    """Thinner or thicker legs with their socks and guards. The ankle keeps its size, so it always fits in the boot."""
    def build(points):
        girth = numpy.interp(points[:, 2], (0.14, 0.22, 0.30, 0.42, 0.50, 0.55, 0.62), (1, (1 + calf) / 2, calf, calf, knee, knee, thigh))
        return points * numpy.column_stack([girth, girth, numpy.ones(len(points))])
    return build


def cheeks(amount):
    """Fuller (positive) or thinner (negative) cheeks and jaw. Eyes, nose, ears and the back of the head stay in place.

    Works on the points of the head as it was sculpted (before HEAD_DROP), the same for skin, lips and beards.
    """
    def build(points):
        side = numpy.abs(points[:, 0])
        weight = numpy.exp(-((points[:, 2] - 1.566) / 0.072) ** 2) * ramp(0.015, 0.110, side)
        weight = weight * (1 - ramp(1.585, 1.720, points[:, 2])) * (1 - ramp(-0.110, 0.030, points[:, 1]))
        changed = points.copy()
        changed[:, 0] *= 1 + 0.15 * amount * weight
        changed[:, 1] -= 0.012 * amount * weight
        return changed
    return build


def front_of_face():
    """Depth of the face around the mouth as a smooth function of x and z, before HEAD_DROP."""
    head_mesh = next(mesh_object for mesh_object in mesh_objects if mesh_object.name.split(".")[0] == "Head").data
    tree = BVHTree.FromPolygons(mesh_points(head_mesh).tolist(), [tuple(polygon.vertices) for polygon in head_mesh.polygons])
    samples = []
    for x in numpy.linspace(0, 0.097, 50):
        for z in numpy.linspace(MOUTH_HEIGHT - 0.058, MOUTH_HEIGHT + 0.058, 60):
            hit = tree.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))[0]
            if hit is not None and mouth_distance(numpy.array([[x, 0, z]]))[0] < SMILE_REACH:
                samples.append(hit)
    samples = numpy.array(samples)

    def terms(points):
        across, up = (points[:, 0] / 0.1) ** 2, (points[:, 2] - MOUTH_HEIGHT) / 0.06
        return numpy.column_stack([across ** first * up ** second for first in range(5) for second in range(5)])
    weights = numpy.linalg.lstsq(terms(samples), samples[:, 1], rcond=None)[0]
    return lambda points: terms(points) @ weights


MOUTH_HEIGHT = 1.573
SMILE_REACH = 1.45


def mouth_distance(points):
    """1 around the lips, more outside."""
    return numpy.hypot(points[:, 0] / 0.068, (points[:, 2] - MOUTH_HEIGHT) / 0.040)


def smile():
    """A happier mouth of the same shape: the corners go out and up and the lower lip a little down. The beard follows, over the skin."""
    face_depth = front_of_face()

    def build(points):
        weight = (1 - ramp(1.0, SMILE_REACH, mouth_distance(points))) * (points[:, 1] < -0.06)
        corner = numpy.clip(numpy.abs(points[:, 0]) / 0.056, 0, 1.15) ** 2
        below = 1 - ramp(1.555, 1.580, points[:, 2])
        changed = points.copy()
        changed[:, 0] *= 1 + 0.13 * weight
        changed[:, 2] += weight * (0.0090 * corner - 0.0045 * below * numpy.maximum(1 - corner, 0))
        changed[:, 1] += numpy.where(weight > 0, face_depth(changed) - face_depth(points), 0)
        return changed
    return build


PUPIL_SHRINK = 0.78


def small_pupil(points):
    """A smaller pupil, and the bright ring of the iris closer to it: the hands of the celebration hide the rest of the iris."""
    gaze = points.mean(axis=0) / numpy.linalg.norm(points.mean(axis=0))
    radius = numpy.linalg.norm(points, axis=1)
    height = points @ gaze
    sideways = points - height[:, None] * gaze
    sideways = sideways / numpy.maximum(numpy.linalg.norm(sideways, axis=1), 1e-9)[:, None]
    angle = numpy.arccos(numpy.clip(height / radius, -1, 1))
    inner, outer = angle.min(), angle.max()
    if inner < 0.01:  # the pupil itself
        changed = angle * PUPIL_SHRINK
    else:
        changed = inner * PUPIL_SHRINK + (outer - inner * PUPIL_SHRINK) * ((angle - inner) / (outer - inner)) ** 2
    return radius[:, None] * (gaze * numpy.cos(changed)[:, None] + sideways * numpy.sin(changed)[:, None])


# shape key name: how it moves the resting points. Arms and sleeves only change their girth.
SHAPE_FUNCTIONS = {"build_lean": lean_build, "build_fat": fat_build, "cheeks_thin": cheeks(-0.50), "cheeks_full": cheeks(0.60), "celebrating": smile()}
EYE_SHAPE_FUNCTIONS = {"celebrating": small_pupil}
ARM_SHAPE_FUNCTIONS = {"build_lean": lambda points: arm_girth(points, 0.92), "build_fat": lambda points: arm_girth(points, 1.12)}
ARM_PARTS = ("Sleeve", "Armband", "ArmSkin")
# on top of the size of the leg bones (BUILD_BONE_SCALES in Avatar3dModel.tsx), which the shorts and the boots share
LEG_SHAPE_FUNCTIONS = {"build_lean": leg_girth(0.94, 0.95, 0.95), "build_fat": leg_girth(1.05, 1.07, 1.05)}
LEG_PARTS = ("LegSkin", "Sock", "ShinGuard")


def shape_function(mesh_name, key_name):
    if mesh_name.startswith(LEG_PARTS):
        return LEG_SHAPE_FUNCTIONS[key_name]
    if key_name == "build_fat" and is_tucked(mesh_name):
        return tucked_fat_build
    if mesh_name.startswith(PUPIL_PARTS):
        return EYE_SHAPE_FUNCTIONS[key_name]
    return (ARM_SHAPE_FUNCTIONS if mesh_name.startswith(ARM_PARTS) else SHAPE_FUNCTIONS)[key_name]


BUILD_TARGETS = (*LEG_PARTS, "Torso", "Sleeve", "Armband", "ArmSkin", "ShortsWaist", "ShortsTrim", "ShortsNumber", "CollarCrest", "CollarNumber")
CHEEK_TARGETS = ("Head", "Nose", "Ear", "Mouth", "Goatee", "Beard")
SMILE_TARGETS = ("Mouth", "Goatee", "Beard")
for mesh_object in mesh_objects:
    if mesh_object.data.shape_keys:  # the left and the right one share the mesh
        continue
    clean_name = mesh_object.name.split(".")[0]
    key_names = (("build_lean", "build_fat") if clean_name.startswith(BUILD_TARGETS)
                 else ("cheeks_thin", "cheeks_full", "celebrating") if clean_name.startswith(SMILE_TARGETS)
                 else ("celebrating",) if clean_name.startswith(PUPIL_PARTS)
                 else ("cheeks_thin", "cheeks_full") if clean_name.startswith(CHEEK_TARGETS) else ())
    points = mesh_points(mesh_object.data)
    moved = {key_name: shape_function(mesh_object.data.name, key_name)(points) for key_name in key_names}
    if all(numpy.abs(moved_points - points).max() < 0.0002 for moved_points in moved.values()):
        continue
    mesh_object.shape_key_add(name="Basis", from_mix=False)
    for key_name, moved_points in moved.items():
        shape_key = mesh_object.shape_key_add(name=key_name, from_mix=False)
        shape_key.data.foreach_set("co", moved_points.ravel())
        shape_key.value = 0.0

# ----------------------------------------------------------------- animations
# Poses are written in character space. Each bone gets either
#   ("turn", x, y, z)          degrees around the character axes, relative to its parent, or
#   ("aim", direction, hinge)  the direction the bone points to and its bending axis, in character space, or
#   ("whole", rotation)        its whole rotation from the rest pose, in character space, or
#   ("bend", rotation)         its rotation from the rest pose, relative to its parent.
# "<bone>_offset" moves it (in the space of its parent).
# Turning around X: negative swings a leg or arm forward, positive backward.
armature_object.animation_data_create()
pose_bones = armature_object.pose.bones
for pose_bone in pose_bones:
    pose_bone.rotation_mode = "QUATERNION"

BONE_ORDER = list(BONE_DEFINITIONS)
rest_rotation = {name: armature.bones[name].matrix_local.to_3x3() for name in BONE_ORDER}
rest_direction = {name: (armature.bones[name].tail_local - armature.bones[name].head_local).normalized() for name in BONE_ORDER}
previous_quaternion = {}


def frame_from(direction, hinge):
    direction = Vector(direction).normalized()
    hinge = Vector(hinge)
    hinge = (hinge - direction * hinge.dot(direction)).normalized()
    return Matrix((direction, hinge, direction.cross(hinge))).transposed()


def rest_hinge(name):
    """Elbows fold forward: the hinge is perpendicular to the arm and to the front."""
    return rest_direction[name].cross(Vector((0, -1, 0)))


def turn_matrix(x_degrees, y_degrees, z_degrees):
    return (Matrix.Rotation(math.radians(z_degrees), 3, "Z") @ Matrix.Rotation(math.radians(y_degrees), 3, "Y")
            @ Matrix.Rotation(math.radians(x_degrees), 3, "X"))


def aimed_rotation(name, direction, hinge):
    return frame_from(direction, hinge) @ frame_from(rest_direction[name], rest_hinge(name)).inverted()


def solve_pose(pose):
    """Local quaternion and offset (space of its parent) for every bone."""
    global_rotation, local, offsets = {}, {}, {}
    for name in BONE_ORDER:
        parent_name = BONE_DEFINITIONS[name][2]
        parent_rotation = global_rotation[parent_name] if parent_name else Matrix.Identity(3)
        offsets[name] = rest_rotation[name].inverted() @ Vector(pose.get(f"{name}_offset", (0, 0, 0)))
        value = pose.get(name, ("turn", 0, 0, 0))
        if value[0] == "turn":
            relative = turn_matrix(*value[1:])
        elif value[0] == "bend":
            relative = value[1].to_matrix()
        else:
            relative = parent_rotation.inverted() @ (aimed_rotation(name, *value[1:]) if value[0] == "aim" else value[1].to_matrix())
        global_rotation[name] = parent_rotation @ relative
        local[name] = (rest_rotation[name].inverted() @ relative @ rest_rotation[name]).to_quaternion()
    return local, offsets


def key_frame(action_name, frame, pose):
    local, offsets = solve_pose(pose)
    for name in BONE_ORDER:
        quaternion = local[name]
        if name in previous_quaternion and previous_quaternion[name].dot(quaternion) < 0:
            quaternion = -quaternion
        previous_quaternion[name] = quaternion.copy()
        pose_bones[name].rotation_quaternion = quaternion
        pose_bones[name].keyframe_insert("rotation_quaternion", frame=frame)
        pose_bones[name].location = offsets[name]
        pose_bones[name].keyframe_insert("location", frame=frame)
        moves = {"rotation": quaternion.angle > 1e-5, "translation": offsets[name].length > 1e-6}
        MOVING_TRACKS.update((action_name, name, path) for path, is_moving in moves.items() if is_moving)


def build_action(name, frames):
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    armature_object.animation_data.action = action
    previous_quaternion.clear()
    for frame, pose in frames:
        key_frame(name, frame, pose)
    return action


LEG_LENGTH = HIP_Z - ankle_z
STANCE = 8.0
STANCE_DROP = -LEG_LENGTH * (1 - math.cos(math.radians(STANCE)))


# Arms that hang beside the body: degrees away from it and forwards. The hips and the belly of each build need their own room.
HANGING_ARMS = {
    "lean": {"arm": (17.5, -4), "forearm": (4, 13), "hand": (0.5, 9)},
    "medium": {"arm": (18.5, -4), "forearm": (4.5, 13), "hand": (1, 9)},
    "fat": {"arm": (23.5, -3), "forearm": (9, 13), "hand": (4, 9)},
}
# Degrees the thumb turns towards the thigh. The forearm takes half of it, so the skin does not twist at the wrist.
HANGING_ARM_TURNS = {"arm": 4, "forearm": 12, "hand": 24}


def hanging_arms(build, swings=None, body_turn=0.0):
    """Relaxed arms. swings: extra degrees away from the body and forwards for each part; body_turn: where the body faces."""
    pose = {}
    for side_name, side in (("left", 1), ("right", -1)):
        for part, (away, forwards) in HANGING_ARMS[build].items():
            extra_away, extra_forwards = swings[part] if swings else (0, 0)
            slope_away, slope_forwards = (math.tan(math.radians(angle)) for angle in (away + extra_away, forwards + extra_forwards))
            thumb_side = Matrix.Rotation(math.radians(-side * HANGING_ARM_TURNS[part]), 3, "Z") @ Vector((0, -1, 0))
            direction = Vector((side * slope_away, -slope_forwards, -1)).normalized()
            turn = Matrix.Rotation(math.radians(body_turn), 3, "Z")
            pose[f"{part}_{side_name}"] = ("aim", turn @ direction, turn @ direction.cross(thumb_side))
    return pose


FRAMES_PER_SECOND = scene.render.fps
BREATH_SECONDS = 3.5
IDLE_SECONDS = 4 * BREATH_SECONDS  # one look to each side takes four breaths, then everything repeats
# Degrees to each side. With the chest, the head and the eyes together the look never passes 30 degrees.
CHEST_LOOK, HEAD_LOOK, EYE_LOOK = 4.0, 17.0, 6.0
# seconds, side: the look goes from one point to the next and rests while the side is the same
LOOK_POINTS = ((0.0, 0), (0.8, 0), (3.4, 1), (5.2, 1), (8.8, -1), (10.6, -1), (13.2, 0), (IDLE_SECONDS, 0))
THIGH_LENGTH, SHIN_LENGTH = HIP_Z - knee_z, knee_z - ankle_z


def glide(points, seconds):
    """Goes through (seconds, value) points and rests an instant on each of them: no sudden start or stop."""
    for (start, start_value), (end, end_value) in zip(points, points[1:]):
        if seconds <= end:
            progress = max(0.0, (seconds - start) / (end - start))
            return start_value + (end_value - start_value) * progress ** 3 * (progress * (progress * 6 - 15) + 10)
    return points[-1][1]


def look_side(seconds):
    """Where the player looks: -1 (his right) to 1 (his left)."""
    return glide(LOOK_POINTS, seconds % IDLE_SECONDS)


def breath_amount(seconds):
    """0 = empty, 1 = full lungs. Breathing out takes a little longer than breathing in."""
    angle = 2 * math.pi * seconds / BREATH_SECONDS
    return 0.5 - 0.5 * math.cos(angle + 0.7 * math.sin(angle / 2) ** 2)


# side, degrees the leg opens and degrees the foot turns
STANDING_FEET = (("left", -7.0, 4), ("right", 9.0, -20))


def standing_proud(build, seconds, look=look_side):
    """Relaxed contrapposto: the weight rests on one leg, that foot opens and the head tilts back a little."""
    breath = breath_amount(seconds)
    # the eyes start to turn first, then the head, and the chest follows
    chest_look, head_look, eye_look = look(seconds - 0.30), look(seconds), look(seconds + 0.18)
    # the breath opens the hanging arms a little and they turn along with the chest; the lower a part is, the later it follows
    swings = {}
    for part, delay, away, forwards in (("arm", 0.12, 1.2, 0.0), ("forearm", 0.30, 1.2, 0.7), ("hand", 0.50, 1.6, 1.4)):
        late_breath = breath_amount(seconds - delay)
        swings[part] = (away * late_breath, forwards * late_breath)
    pose = hanging_arms(build, swings, body_turn=3.0 + CHEST_LOOK * look(seconds - 0.60))
    # breathing out, the body sinks into the knees; both feet stay where they are
    drop = 0.0003 + 0.0016 * (1 - breath)
    knee_offset = math.sqrt(2 * drop / (1 / THIGH_LENGTH + 1 / SHIN_LENGTH))
    thigh, shin = math.degrees(math.asin(knee_offset / THIGH_LENGTH)), math.degrees(math.asin(knee_offset / SHIN_LENGTH))
    for side_name, spread, foot_turn in STANDING_FEET:
        pose[f"leg_{side_name}"] = ("turn", -thigh, spread, 0)
        pose[f"shin_{side_name}"] = ("turn", thigh + shin, 0, 0)
        pose[f"foot_{side_name}"] = ("turn", -shin, -spread, foot_turn)
    pose["hips_offset"] = (0, 0, STANCE_DROP - drop)
    pose["spine_offset"] = (0, 0, 0.0035 * breath)
    for side_name in ("left", "right"):  # the shoulders rise
        pose[f"arm_{side_name}_offset"] = (0, -0.0015 * breath, 0.0025 * breath)
    pose["spine"] = ("turn", -1.3 - 1.2 * breath, 1.0, 3.0 + CHEST_LOOK * chest_look)
    pose["head"] = ("turn", 0.3 + 1.0 * breath, -2.5 + 1.2 * head_look, -3.0 + HEAD_LOOK * head_look)
    for side_name in ("left", "right"):
        pose[f"eye_{side_name}"] = ("turn", 0, 0, EYE_LOOK * eye_look)
    return pose


# the arms of each build hang beside their own hips: one clip per build
for clip_name, build in (("idle", "medium"), ("idle_lean", "lean"), ("idle_fat", "fat")):
    build_action(clip_name, [(1 + frame, standing_proud(build, frame / FRAMES_PER_SECOND)) for frame in range(round(IDLE_SECONDS * FRAMES_PER_SECOND) + 1)])


def run_pose(phase):
    """phase 0..1 of a full stride (two steps)."""
    pose = {}
    for side_name, side, leg_phase in (("left", 1, phase), ("right", -1, phase + 0.5)):
        angle = 2 * math.pi * leg_phase
        swing = -8 - 42 * math.cos(angle)  # negative = thigh forward
        recovery = max(0.0, math.sin(angle + math.pi + 0.35)) ** 1.2  # knee folds while the leg travels forward
        bend = 14 + 84 * recovery
        support = max(0.0, math.sin(angle))  # this leg carries the body: the sole lies flat instead of digging the toe in
        pose[f"leg_{side_name}"] = ("turn", swing, 0, 0)
        pose[f"shin_{side_name}"] = ("turn", bend, 0, 0)
        pose[f"foot_{side_name}"] = ("turn", 8 + 24 * recovery - 6 * math.cos(angle) - 19 * support, 0, 0)
        arm_swing = 44 * math.cos(angle)  # arms oppose the legs
        upper = Vector((side * 0.34, math.sin(math.radians(arm_swing + 6)), -math.cos(math.radians(arm_swing + 6))))
        elbow_bend = 84 - 14 * math.cos(angle)
        hinge = upper.cross(Vector((-side * 0.25, -1, 0.0))).normalized()
        lower = Matrix.Rotation(math.radians(elbow_bend), 3, hinge) @ upper
        pose[f"arm_{side_name}"] = ("aim", upper, hinge)
        pose[f"forearm_{side_name}"] = ("aim", lower, hinge)
    pose["hips"] = ("turn", 7, 0, 7 * math.cos(2 * math.pi * phase))
    pose["spine"] = ("turn", 6, 0, -13 * math.cos(2 * math.pi * phase))
    pose["head"] = ("turn", -9, 0, 6 * math.cos(2 * math.pi * phase))
    pose["hips_offset"] = (0, 0, 0.025 + 0.030 * math.cos(4 * math.pi * phase + 0.5))
    return pose


build_action("run", [(1 + step * 2, run_pose(step / 10)) for step in range(11)])


# ------------------------------------------------ celebration: Pedri's glasses
# Each hand curls into a ring around an eye: the index finger over it, the thumb below it, the tips at the side of the nose.
CELEBRATION_SECONDS = 3.25
# The head of the player is big and his fingers are short: while the rings are closed the phalanges are this much longer
# (the hands keep their size), so his pupils fit in.
FINGER_STRETCH = {"thumb": 1.31, "index": 1.387, "middle": 1.19, "little": 1.19}
# degrees each phalanx bends more than at rest: the last fingers open a little, so they do not hide the eyes from the side
RING_BENDS = {"index": (37, 34.7, 35.6), "middle": (17.5, 28.3, 30.2), "little": (10, 12.3)}
# degrees each finger leaves the one before it
RING_SPREAD = {"index": -1.1, "middle": -1.3, "little": -3}
# where the phalanges of the thumb point: degrees from the direction of the hand towards the palm, and towards the face
RING_THUMB = ((80.7, 2.3), (30.7, 5.3), (-17.1, 7.6))
# in the space of the hand (along it from the wrist, towards the thumb, out of its back)
RING_CENTER = Vector((0.060, 0.027, -0.0335))
# the ring of the left hand in front of the face at rest
RING_PLACE = Vector((0.083, -0.202, 1.660))
# degrees the hand points up, the ring turns away from the nose (so the eyes also show from the side) and its lower edge comes forward
RING_HAND_RISE, RING_TURN, RING_TILT = 56.4, 15.6, -9.5


def from_hand_space(along, forward, outward):
    """A direction of the left arm at rest."""
    return along * rest_direction["hand_left"] + forward * Vector((0, -1, 0)) + outward * Vector((0, -1, 0)).cross(rest_direction["hand_left"])


def ring_fingers():
    """Rotations of the finger bones of both hands when the ring is closed."""
    bends = {}
    for finger_name, angles in RING_BENDS.items():
        for part, angle in zip(FINGER_PARTS[finger_name], angles):
            bends[f"{finger_name}_{part}"] = Matrix.Rotation(math.radians(angle), 3, "Y").to_quaternion()
        spread = Matrix.Rotation(math.radians(RING_SPREAD[finger_name]), 3, from_hand_space(0, 0, 1))
        bends[f"{finger_name}_base"] = spread.to_quaternion() @ bends[f"{finger_name}_base"]
    turned = Matrix.Identity(3)
    for part, (angle, inwards) in zip(FINGER_PARTS["thumb"], RING_THUMB):
        angle, inwards = math.radians(angle), math.radians(inwards)
        target = from_hand_space(math.cos(angle) * math.cos(inwards), math.sin(inwards), -math.sin(angle) * math.cos(inwards))
        bend = rest_direction[f"thumb_{part}_left"].rotation_difference(turned.inverted() @ target)
        bends[f"thumb_{part}"] = bend
        turned = turned @ bend.to_matrix()
    result = {}
    for name, bend in bends.items():
        result[f"{name}_left"] = bend
        result[f"{name}_right"] = Quaternion((bend.w, bend.x, -bend.y, -bend.z))
    return result


RING_FINGERS = ring_fingers()


def body_place(pose, bone_name):
    """Where a bone starts, in character space, and how its parent is turned. Only for bones that hang on turned ones."""
    parent_name = BONE_DEFINITIONS[bone_name][2]
    if parent_name is None:
        return Vector(BONE_DEFINITIONS[bone_name][0]) + Vector(pose.get(f"{bone_name}_offset", (0, 0, 0))), Matrix.Identity(3)
    parent_place, rotation = body_place(pose, parent_name)
    rotation = rotation @ turn_matrix(*pose.get(parent_name, ("turn", 0, 0, 0))[1:])
    step = Vector(BONE_DEFINITIONS[bone_name][0]) - Vector(BONE_DEFINITIONS[parent_name][0]) + Vector(pose.get(f"{bone_name}_offset", (0, 0, 0)))
    return parent_place + rotation @ step, rotation


def glasses_arms(pose):
    """Whole rotations of the arms that hold the rings in front of the eyes, wherever the head of this pose is."""
    head_place, neck_rotation = body_place(pose, "head")
    head_rotation = neck_rotation @ turn_matrix(*pose["head"][1:])
    head_start = Vector(BONE_DEFINITIONS["head"][0])
    rotations = {}
    for side_name, side in (("left", 1), ("right", -1)):
        mirror = Matrix.Diagonal((side, 1, 1))
        rise = math.radians(RING_HAND_RISE)
        turn = Matrix.Rotation(math.radians(RING_TURN), 3, "Z") @ Matrix.Rotation(math.radians(RING_TILT), 3, "X")
        along, forward = turn @ Vector((-math.cos(rise), 0, math.sin(rise))), turn @ Vector((0, 1, 0))  # the thumbs are on the side of the face
        outward = forward.cross(along)
        ring_center = RING_CENTER.x * along + RING_CENTER.y * forward + RING_CENTER.z * outward
        wrist_place = head_place + head_rotation @ (mirror @ (RING_PLACE - ring_center) - head_start)
        along, forward = head_rotation @ mirror @ along, head_rotation @ mirror @ forward
        shoulder_place = body_place(pose, f"arm_{side_name}")[0]
        reach = wrist_place - shoulder_place
        upper_length, lower_length = (elbow - shoulder).length, (wrist - elbow).length
        share = (upper_length ** 2 - lower_length ** 2 + reach.length_squared) / (2 * reach.length)
        elbow_side = Vector((side, 0.10, 0.10))  # the elbows open to the sides
        elbow_side = (elbow_side - reach.normalized() * elbow_side.dot(reach.normalized())).normalized()
        elbow_place = shoulder_place + reach.normalized() * share + elbow_side * math.sqrt(upper_length ** 2 - share ** 2)
        upper, lower = (elbow_place - shoulder_place).normalized(), (wrist_place - elbow_place).normalized()
        hinge = upper.cross(lower).normalized()
        # the turn of the hand is shared by the whole arm, so the skin never wrings
        hand_hinge = along.rotation_difference(lower) @ along.cross(forward)
        twist = math.atan2(lower.dot(hinge.cross(hand_hinge)), hinge.dot(hand_hinge))
        rotations[f"arm_{side_name}"] = aimed_rotation(f"arm_{side_name}", upper, Matrix.Rotation(twist * 0.25, 3, upper) @ hinge).to_quaternion()
        rotations[f"forearm_{side_name}"] = aimed_rotation(f"forearm_{side_name}", lower, Matrix.Rotation(twist * 0.6, 3, lower) @ hinge).to_quaternion()
        rotations[f"hand_{side_name}"] = aimed_rotation(f"hand_{side_name}", along, along.cross(forward)).to_quaternion()
    return rotations


def rising_arms():
    """On the way up the hands pass far in front of the shoulders, with the elbows open."""
    rotations = {}
    for side_name, side in (("left", 1), ("right", -1)):
        upper, lower = Vector((side * 0.90, -0.35, -0.10)), Vector((side * 0.42, -0.85, 0.45))
        hinge = upper.cross(lower)
        for part, direction in (("arm", upper), ("forearm", lower), ("hand", lower)):
            rotations[f"{part}_{side_name}"] = aimed_rotation(f"{part}_{side_name}", direction, hinge).to_quaternion()
    return rotations


RISING_ARMS = rising_arms()


def nearest_turn(start, end):
    """The same rotation as end, written so that going there from start takes the short way."""
    return -end if start.dot(end) < 0 else end


def path_turn(start, middle, end, progress):
    """A curved way from one rotation to another that passes near a third one."""
    middle = nearest_turn(start, middle)
    end = nearest_turn(middle, end)
    return start.slerp(middle, progress).slerp(middle.slerp(end, progress), progress)


def standing_legs(standing_pose, drop):
    """The legs of the standing pose with the hips lower: the knees bend and both feet stay exactly where they are."""
    pose = {"hips_offset": (0, 0, STANCE_DROP - drop)}
    for side_name, spread, _ in STANDING_FEET:
        thigh_turn, shin_turn, foot_turn = (turn_matrix(*standing_pose[f"{part}_{side_name}"][1:]) for part in ("leg", "shin", "foot"))
        spread = math.radians(spread)
        reach = Vector((LEG_LENGTH * math.sin(-spread), 0, -LEG_LENGTH * math.cos(spread) + drop))
        thigh = math.acos((THIGH_LENGTH ** 2 + reach.length_squared - SHIN_LENGTH ** 2) / (2 * THIGH_LENGTH * reach.length))
        knee = math.pi - math.acos((THIGH_LENGTH ** 2 + SHIN_LENGTH ** 2 - reach.length_squared) / (2 * THIGH_LENGTH * SHIN_LENGTH))
        pose[f"leg_{side_name}"] = ("turn", -math.degrees(thigh), math.degrees(math.atan2(-reach.x, -reach.z)), 0)
        pose[f"shin_{side_name}"] = ("turn", math.degrees(knee), 0, 0)
        pose[f"foot_{side_name}"] = ("whole", (thigh_turn @ shin_turn @ foot_turn).to_quaternion())
    return pose


# seconds, value
ARMS_UP = ((0.0, 0), (0.12, 0), (0.58, 1), (2.20, 1), (2.78, 0), (CELEBRATION_SECONDS, 0))
RING_CLOSED = ((0.0, 0), (0.22, 0), (0.56, 1), (2.22, 1), (2.60, 0), (CELEBRATION_SECONDS, 0))
KNEES = ((0.0, 0.0019), (0.20, 0.034), (0.52, 0.0019), (0.80, 0.016), (1.06, 0.002), (1.36, 0.018), (1.66, 0.002), (1.94, 0.016), (2.20, 0.002), (2.58, 0.020), (2.95, 0.0019), (CELEBRATION_SECONDS, 0.0019))
BODY_LEAN = ((0.0, -1.3), (0.20, 6.0), (0.60, -3.5), (2.16, -3.5), (2.56, 2.0), (3.0, -1.3), (CELEBRATION_SECONDS, -1.3))
HEAD_LEAN = ((0.0, 0.3), (0.22, 6.0), (0.64, -2.5), (2.16, -2.5), (2.52, 4.0), (3.0, 0.3), (CELEBRATION_SECONDS, 0.3))
SWAY = ((0.0, 0), (0.62, 0), (1.06, 1), (1.66, -1), (2.18, 0), (CELEBRATION_SECONDS, 0))


def celebrating(seconds):
    """Pedri's glasses: up from the knees, the rings close in front of the eyes, he looks around through them and lets go."""
    standing_pose = standing_proud("fat", 0)  # the widest arms: they are clear of the body of every build
    pose = {**standing_pose, **standing_legs(standing_pose, glide(KNEES, seconds))}
    rest_arms = {name: aimed_rotation(name, *value[1:]).to_quaternion() for name, value in pose.items() if value[0] == "aim"}
    lifted, sway = glide(ARMS_UP, seconds), glide(SWAY, seconds)
    pose["spine"] = ("turn", glide(BODY_LEAN, seconds), 1.0 - lifted + 3.0 * sway, 3.0 * (1 - lifted) + 3.0 * sway)
    pose["head"] = ("turn", glide(HEAD_LEAN, seconds), -2.5 * (1 - lifted) + 7.0 * sway, -3.0 * (1 - lifted) + 4.0 * sway)
    for side_name, rotation in glasses_arms(pose).items():
        pose[side_name] = ("whole", path_turn(rest_arms[side_name], RISING_ARMS[side_name], rotation, lifted))
    closed = glide(RING_CLOSED, seconds)
    for name, bend in RING_FINGERS.items():
        pose[name] = ("bend", Quaternion().slerp(bend, closed))
        finger_name, part, side_name = name.split("_")
        if part != "base":  # every phalanx starts a little farther
            start, end = (Vector(BONE_DEFINITIONS[bone_name][0]) for bone_name in (BONE_DEFINITIONS[name][2], name))
            pose[f"{name}_offset"] = (end - start) * (FINGER_STRETCH[finger_name] - 1) * closed
    return pose


build_action("celebrate", [(1 + frame, celebrating(frame / FRAMES_PER_SECOND)) for frame in range(round(CELEBRATION_SECONDS * FRAMES_PER_SECOND) + 1)])

# --------------------------------------------------------------------- export
rig_report = {"unassigned": unassigned, "actions": [action.name for action in bpy.data.actions], "export": EXPORT_PATH}


def reset_pose():
    for pose_bone in pose_bones:
        pose_bone.rotation_quaternion = (1, 0, 0, 0)
        pose_bone.location = (0, 0, 0)
        pose_bone.scale = (1, 1, 1)


if not SKIP_EXPORT:
    # Neutral rest pose (the clips are exported separately as glTF animations).
    armature_object.animation_data.action = None
    reset_pose()
    scene.frame_set(1)
    bpy.context.view_layer.update()
    hidden_collections = [collection for collection in bpy.data.collections if collection.hide_viewport]
    for collection in bpy.data.collections:
        collection.hide_viewport = False
        collection.hide_render = False
    bpy.ops.object.select_all(action="DESELECT")
    # The exporter only writes a vertex color alpha when the color is used too.
    fade_links = []
    for fade_name in ("hair_fade", "beard_fade"):
        fade_tree = bpy.data.materials[fade_name].node_tree
        attribute_node = next(node for node in fade_tree.nodes if node.bl_idname == "ShaderNodeVertexColor")
        fade_links.append((fade_tree, fade_tree.links.new(attribute_node.outputs["Color"], fade_tree.nodes["Principled BSDF"].inputs["Base Color"])))

    encode_attribute = MeshoptEncoder.encode_attribute
    # Bits kept per attribute. The exporter's own setting (12 bits shared by x, y and z) moves the vertices of the head
    # up to 1 mm: visible dents. With one scale per axis 16 bits are exact to 0.06 mm and still smaller.
    exponential_bits = {"TIME": 22, "POSITION": 16, "SK_POSITION": 14, "NORMAL": 9, "SK_NORMAL": 7}
    # The rounded hair values (below) need fewer bits: attribute -> (steps per unit, bits)
    rounded_bits = {"POSITION": (4096, 12), "NORMAL": (32, 7)}
    exporter_settings = (meshopt.EXP_FILTER_BITS, meshopt.ENCODE_EXP_SHARED_VECTOR)
    # The exporter keeps 8 bits of every rotation: steps of half a degree, so a slow movement freezes and jumps.
    rotation_bits, exact_rotation_bits = meshopt.QUAT_FILTER_BITS, 16

    def encode_compact_attribute(attribute_name, data, *arguments):
        if attribute_name == "WEIGHTS":
            data = (numpy.round(data * 256) / 256).astype(data.dtype)  # three.js normalizes them again
        elif attribute_name.startswith("TEXCOORD"):
            data = (numpy.round(data * 4096) / 4096).astype(data.dtype)
        if attribute_name in exponential_bits:
            levels, fewer_bits = rounded_bits.get(attribute_name, (1, 0))
            is_rounded = fewer_bits > 0 and numpy.array_equal(data * levels, numpy.round(data * levels))
            meshopt.EXP_FILTER_BITS = fewer_bits if is_rounded else exponential_bits[attribute_name]
            meshopt.ENCODE_EXP_SHARED_VECTOR = meshopt.ENCODE_EXP_SHARED_COMPONENT
        try:
            return encode_attribute(attribute_name, data, *arguments)
        finally:
            meshopt.EXP_FILTER_BITS, meshopt.ENCODE_EXP_SHARED_VECTOR = exporter_settings

    gather_attribute = getattr(primitive_attributes, "__gather_attribute")

    def gather_compact_attribute(blender_primitive, attribute, export_settings):
        """Vertex colors as compressed 8-bit RGBA (the exporter writes them as uncompressed 16-bit values)."""
        if not attribute.startswith("COLOR_"):
            return gather_attribute(blender_primitive, attribute, export_settings)
        colors = numpy.asarray(blender_primitive["attributes"][attribute]["data"], dtype=numpy.float32)
        if colors.shape[1] == 3:
            colors = numpy.column_stack([colors, numpy.ones(len(colors), dtype=numpy.float32)])
        colors = numpy.ascontiguousarray(numpy.round(numpy.clip(colors, 0, 1) * 255).astype(numpy.uint8))
        return {attribute: accessors.array_to_accessor(attribute, colors, export_settings, normalized=True, data_type=primitive_attributes.gltf2_io_constants.DataType.Vec4,
                                                       component_type=primitive_attributes.gltf2_io_constants.ComponentType.UnsignedByte)}

    extract_primitives = primitive_extract.extract_primitives

    def extract_compact_primitives(materials, blender_mesh, *arguments):
        primitives, *others = extract_primitives(materials, blender_mesh, *arguments)
        if blender_mesh.shape_keys:
            for primitive in primitives:
                restore_sculpted_normals(blender_mesh, primitive)
        if blender_mesh.name.startswith("Hair"):
            for primitive in primitives:  # thousands of small locks: coarser values look the same
                if not blender_mesh.name.startswith(("HairFade", "HairCap", "HairCascao")):
                    primitive["attributes"].pop("NORMAL", None)  # smooth everywhere: Avatar3dModel.tsx computes them again
                for attribute_name, levels in (("POSITION", 4096), ("NORMAL", 32), ("TEXCOORD_0", numpy.array([16, 8]))):
                    attribute = primitive["attributes"].get(attribute_name)
                    if attribute is not None:
                        attribute["data"] = (numpy.round(attribute["data"] * levels) / levels).astype(numpy.float32)
        return ([with_compact_order(primitive) for primitive in primitives], *others)

    # The exporter stays patched only while it works, also when it fails: the next export of this session must be a normal one.
    try:
        meshopt.QUAT_FILTER_BITS = exact_rotation_bits
        MeshoptEncoder.encode_attribute = staticmethod(encode_compact_attribute)
        setattr(primitive_attributes, "__gather_attribute", gather_compact_attribute)
        primitive_extract.extract_primitives = extract_compact_primitives
        bpy.ops.export_scene.gltf(
            filepath=EXPORT_PATH,
            export_format="GLB",
            export_animations=True,
            export_animation_mode="ACTIONS",
            export_force_sampling=True,
            export_anim_slide_to_zero=True,  # frame 1 is second 0: without it every loop starts with a frozen frame
            export_morph=True,
            export_morph_normal=True,
            export_try_sparse_sk=False,  # sparse values are left out of the compression and end up five times bigger
            export_skins=True,
            export_extras=True,
            export_apply=False,
            export_vertex_color="ACTIVE",
            export_all_vertex_colors=False,
            export_active_vertex_color_when_no_material=True,
            export_meshopt_compression_enable=True,  # decoded by drei's useGLTF out of the box
            export_meshopt_extension="EXT_meshopt_compression",
            export_cameras=False,
            export_lights=False,
        )
        remove_still_tracks(EXPORT_PATH)
    finally:
        MeshoptEncoder.encode_attribute = staticmethod(encode_attribute)
        meshopt.QUAT_FILTER_BITS = rotation_bits
        setattr(primitive_attributes, "__gather_attribute", gather_attribute)
        primitive_extract.extract_primitives = extract_primitives
        for fade_tree, fade_link in fade_links:
            fade_tree.links.remove(fade_link)
        for collection in hidden_collections:
            collection.hide_viewport = True
            collection.hide_render = True

armature_object.animation_data.action = bpy.data.actions["idle"]
scene.frame_start, scene.frame_end = 1, 1 + round(IDLE_SECONDS * FRAMES_PER_SECOND)
scene.frame_set(1)
