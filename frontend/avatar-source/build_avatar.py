"""Builds the BrazucaGol avatar base in Blender (run inside Blender).

Style target: soft 3D-cartoon footballer (big head, large glossy eyes, thick brows, tight curls with a fade,
V-neck shirt, flared shorts, ribbed socks, cleats with laces). Organic parts are sculpted from signed
distance fields (see sculpt_tools.py), so they blend without visible joints. The haircuts are in hair_styles.py.

Usage (Blender Python console / MCP):  exec(open(path).read())
Open avatar.blend first, or set AVATAR_SOURCE_DIRECTORY (global) to this folder.
Optional: set RENDER_PATH (global) before running to also write a preview PNG.
Every swappable option lives in its own collection named "slot:<slot>:<optionId>".
Only the default option of each slot stays visible; the frontend toggles the rest.
Body height is ~2.0 units (feet at z=0). The character faces -Y, so its left side is +X.
The rest pose is an A-pose; build_rig.py adds the skeleton, the weights and the clips.

Every mesh carries a COLOR_0 attribute that MULTIPLIES the material color (occlusion, blush, lips, hair roots).
"""
import json
import math
import os

import bmesh
import bpy
import numpy
from mathutils import Matrix, Vector

RENDER_PATH = globals().get("RENDER_PATH")
AVATAR_SOURCE_DIRECTORY = globals().get("AVATAR_SOURCE_DIRECTORY") or os.path.dirname(bpy.data.filepath)
exec(open(os.path.join(AVATAR_SOURCE_DIRECTORY, "sculpt_tools.py")).read())

# ---------------------------------------------------------------- scene reset
for existing_object in list(bpy.data.objects):
    bpy.data.objects.remove(existing_object, do_unlink=True)
for existing_collection in list(bpy.data.collections):
    bpy.data.collections.remove(existing_collection)
for data_blocks in (bpy.data.materials, bpy.data.meshes, bpy.data.curves, bpy.data.armatures, bpy.data.cameras,
                    bpy.data.lights):
    for data_block in list(data_blocks):
        data_blocks.remove(data_block)

scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"

# ------------------------------------------------------------------ materials
# name: (linear base color, roughness). The frontend recolors by material name.
COLORS = {
    "skin": ((0.46, 0.155, 0.048), 0.48),
    "hair": ((0.81, 0.48, 0.19), 0.55),
    "hair_fade": ((0.81, 0.48, 0.19), 0.85),
    "shirt": ((0.006, 0.060, 0.40), 0.6),
    "shirt_trim": ((0.45, 0.008, 0.035), 0.6),
    "shorts": ((0.006, 0.060, 0.40), 0.6),
    "shorts_trim": ((0.9, 0.9, 0.95), 0.6),
    "sock": ((0.006, 0.060, 0.40), 0.8),
    "sock_band": ((0.45, 0.008, 0.035), 0.8),
    "guard": ((0.85, 0.85, 0.6), 0.5),
    "boot": ((0.015, 0.09, 0.5), 0.3),
    "boot_sole": ((0.9, 0.9, 0.9), 0.4),
    "boot_accent": ((0.62, 0.012, 0.03), 0.32),
    "boot_lace": ((0.015, 0.075, 0.42), 0.7),
    "eye_white": ((0.95, 0.94, 0.93), 0.08),
    "iris": ((0.42, 0.17, 0.04), 0.08),
    "pupil": ((0.004, 0.003, 0.003), 0.05),
    "brow": ((0.022, 0.012, 0.008), 0.7),
    "mouth": ((0.16, 0.03, 0.025), 0.5),
    "armband": ((0.95, 0.72, 0.03), 0.6),
    "beard": ((0.03, 0.017, 0.011), 0.75),
    "beard_fade": ((0.03, 0.017, 0.011), 0.85),
    "crest": ((0.95, 0.62, 0.02), 0.4),
    "crest_detail": ((0.02, 0.22, 0.07), 0.4),
    "number": ((0.95, 0.72, 0.02), 0.5),
}


def standard_material(name, rgb, roughness):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Roughness"].default_value = roughness
    if name in ("hair", "beard", "brow", "skin", "shirt", "shirt_trim", "shorts", "shorts_trim", "sock", "sock_band"):
        shader.inputs["Specular IOR Level"].default_value = 0.3
    if name in ("hair_fade", "beard_fade"):  # COLOR_0 alpha fades the shaved hair into the skin
        attribute = material.node_tree.nodes.new("ShaderNodeVertexColor")
        attribute.layer_name = "Color"
        material.node_tree.links.new(attribute.outputs["Alpha"], shader.inputs["Alpha"])
        material.surface_render_method = "BLENDED"
        shader.inputs["Specular IOR Level"].default_value = 0.1
    return material


MATERIALS = {name: standard_material(name, rgb, roughness) for name, (rgb, roughness) in COLORS.items()}

# ---------------------------------------------------------------- collections
root_collection = bpy.data.collections.new("Avatar")
scene.collection.children.link(root_collection)
slot_collections = {}


def slot(slot_name, option_id):
    key = f"slot:{slot_name}:{option_id}"
    if key not in slot_collections:
        collection = bpy.data.collections.new(key)
        root_collection.children.link(collection)
        slot_collections[key] = collection
    return slot_collections[key]


DEFAULT_COLLECTIONS = ("slot:body:base", "slot:eyes:eye_01", "slot:eyebrows:eyebrow_01", "slot:nose:nose_01",
                       "slot:mouth:mouth_01", "slot:hair:hair_curly", "slot:shirt:untucked", "slot:socks:shin",
                       "slot:boots:boot_01", "slot:armband:captain")

# ------------------------------------------------------------ object builders


def place(name, mesh, material_name, target, location=(0, 0, 0), rotation=(0, 0, 0), scale=(1, 1, 1)):
    """Put a mesh in the scene with its material, slot/option extras and collection."""
    if not mesh.materials:
        mesh.materials.append(MATERIALS[material_name])
    created = bpy.data.objects.new(name, mesh)
    created.location = location
    created.rotation_euler = rotation
    created.scale = scale
    target.objects.link(created)
    _, slot_name, option_id = target.name.split(":")
    created["slot"] = slot_name
    created["option"] = option_id
    created["outline"] = False  # the frontend uses soft shading, not an outline pass
    return created


def raw_mesh(name, vertices, faces, colors=None, normals=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(vertex) for vertex in vertices], [], [[int(index) for index in face] for face in faces])
    mesh.update()
    set_smooth_normals(mesh, normals)
    set_colors(mesh, numpy.ones((len(vertices), 3)) if colors is None else colors)
    return mesh


def sculpt(name, field, minimum, maximum, voxel, triangles, keep=None, seams=(), color=None, occlusion_field=None,
           occlusion=0.8, melt_into=None, melt_height=0.0022, calm=None, longest_edge=None):
    """Turn a field into a smooth light mesh with exact normals. color(points) returns RGB multipliers.

    melt_into: field of the surface underneath; normals fade into it where the mesh gets closer than melt_height (no visible border).
    calm: (field, amount(points)): where the amount is 1 the mesh takes the light of that calmer surface, without occlusion.
    longest_edge(points): longer edges are split there (skin that bends a lot).
    """
    vertices, faces = surface_nets(field, minimum, maximum, voxel)
    vertices = project_to_surface(field, vertices)
    if keep is not None:
        kept = keep(vertices)
        faces = faces[kept[faces].all(axis=1)]
        used, inverse = numpy.unique(faces, return_inverse=True)
        vertices, faces = vertices[used], inverse.reshape(faces.shape)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices.tolist(), [], faces.tolist())
    mesh.update()
    mesh = decimate(mesh, triangles)
    mesh.name = name
    if longest_edge is not None:
        split_long_edges(mesh, longest_edge)
    for seam in seams:
        bisect(mesh, *seam)
    points = project_to_surface(field, get_vertices(mesh), iterations=2, max_step=0.003)
    set_vertices(mesh, points)
    normals = field_normals(field, points)
    if melt_into is not None:
        own_amount = smoothstep(0.0, melt_height, melt_into(points))[:, None]
        normals = field_normals(melt_into, points) * (1 - own_amount) + normals * own_amount
        normals /= numpy.linalg.norm(normals, axis=1, keepdims=True)
    calm_amount = 0.0
    if calm is not None:
        calm_amount = calm[1](points)[:, None]
        normals = field_normals(calm[0], points) * calm_amount + normals * (1 - calm_amount)
        normals /= numpy.linalg.norm(normals, axis=1, keepdims=True)
    set_smooth_normals(mesh, normals)
    shade = ambient_occlusion(occlusion_field or field, points, normals, strength=occlusion)[:, None]
    shade = shade + (1 - shade) * calm_amount
    if melt_into is not None:  # the border has the tone of the skin around it
        shade = 1 - (1 - shade) * smoothstep(0.0, 0.0040, melt_into(points))[:, None]
    # occlusion on soft materials is warm, not grey
    shade = shade ** numpy.array([[0.8, 1.05, 1.1]])
    set_colors(mesh, shade * (color(points) if color else 1.0))
    return mesh


def mirrored_mesh(mesh):
    """Same mesh on the other side of the body (x -> -x)."""
    copy = mesh.copy()
    vertices = get_vertices(copy)
    vertices[:, 0] *= -1
    corner_normals = numpy.empty(len(copy.loops) * 3)
    copy.corner_normals.foreach_get("vector", corner_normals)
    loop_vertices = numpy.empty(len(copy.loops), dtype=int)
    copy.loops.foreach_get("vertex_index", loop_vertices)
    normals = numpy.zeros_like(vertices)
    normals[loop_vertices] = corner_normals.reshape(-1, 3)
    normals[:, 0] *= -1
    copy.flip_normals()
    set_vertices(copy, vertices)
    set_smooth_normals(copy, normals)
    return copy


def strand_mesh(name, path, radii, sides=8, colors=None, **options):
    vertices, faces, progress = swept_strand(path, radii, sides, **options)
    return raw_mesh(name, vertices, faces, None if colors is None else colors(progress))


def assign_uv(mesh, uv_function):
    """uv_function(corner points, face centers per corner) -> (N, 2)."""
    vertices = get_vertices(mesh)
    loop_vertices = numpy.empty(len(mesh.loops), dtype=int)
    mesh.loops.foreach_get("vertex_index", loop_vertices)
    centers = numpy.empty((len(mesh.loops), 3))
    for polygon in mesh.polygons:
        centers[polygon.loop_start:polygon.loop_start + polygon.loop_total] = polygon.center
    layer = mesh.uv_layers.new(name="UVMap")
    layer.data.foreach_set("uv", uv_function(vertices[loop_vertices], centers).ravel())


def surface_of_revolution(name, rings, segments, radius_function=None, colors=None, center=(0.0, 0.0)):
    """Tube along Z. rings: (z, radius_x, radius_y, center_x, center_y); radius_function(angle, z) adds relief."""
    rings = numpy.array(rings, dtype=float)
    angles = 2 * math.pi * numpy.arange(segments) / segments
    vertices = []
    for z, radius_x, radius_y, center_x, center_y in rings:
        relief = radius_function(angles, z) if radius_function else 0.0
        vertices.append(numpy.column_stack([
            center[0] + center_x + (radius_x + relief) * numpy.sin(angles),
            center[1] + center_y - (radius_y + relief) * numpy.cos(angles),
            numpy.full(segments, z)]))
    vertices = numpy.concatenate(vertices)
    return vertices, grid_topology(len(rings), segments)


def decal(name, flat_mesh, field, offset, cell=0.012, color=None):
    """Print a flat (x, z) mesh onto the front of a field (crest, numbers)."""
    editable_mesh = bmesh.new()
    editable_mesh.from_mesh(flat_mesh)
    low = [min(vertex.co[axis] for vertex in editable_mesh.verts) for axis in range(3)]
    high = [max(vertex.co[axis] for vertex in editable_mesh.verts) for axis in range(3)]
    for axis in (0, 2):
        position = low[axis] + cell
        while position < high[axis]:
            normal = [0, 0, 0]
            normal[axis] = 1
            point = [0, 0, 0]
            point[axis] = position
            bmesh.ops.bisect_plane(editable_mesh, geom=editable_mesh.verts[:] + editable_mesh.edges[:] + editable_mesh.faces[:], plane_co=point, plane_no=normal, dist=1e-5)
            position += cell
    bmesh.ops.triangulate(editable_mesh, faces=editable_mesh.faces[:])
    editable_mesh.normal_update()
    for face in editable_mesh.faces:
        if face.normal.y > 0:
            face.normal_flip()
    editable_mesh.to_mesh(flat_mesh)
    editable_mesh.free()
    points = get_vertices(flat_mesh)
    points[:, 1] = front_surface_y(field, points[:, 0], points[:, 2])
    normals = field_normals(field, points)
    flat_mesh.name = name
    set_vertices(flat_mesh, points + normals * offset)
    set_smooth_normals(flat_mesh, normals)
    set_colors(flat_mesh, numpy.ones((len(points), 3)))
    return flat_mesh


def flat_polygon(outline):
    mesh = bpy.data.meshes.new("FlatPolygon")
    mesh.from_pydata([(x, 0, z) for x, z in outline], [], [list(range(len(outline)))])
    return mesh


body = slot("body", "base")

# ------------------------------------------------------------------- skeleton
ARM_ANGLE = math.radians(36)
ARM_DIRECTION = numpy.array([math.sin(ARM_ANGLE), 0.0, -math.cos(ARM_ANGLE)])
ARM_FORWARD = numpy.array([0.0, -1.0, 0.0])
ARM_OUTWARD = numpy.array([math.cos(ARM_ANGLE), 0.0, math.sin(ARM_ANGLE)])
SHOULDER = numpy.array([0.158, 0.0, 1.350])
ELBOW_DISTANCE = 0.235
WRIST_DISTANCE = 0.500
LEG_X = 0.098
KNEE_Z = 0.525
ANKLE_Z = 0.115
scene["avatar_skeleton"] = json.dumps({
    "shoulder": SHOULDER.tolist(), "elbow": (SHOULDER + ARM_DIRECTION * ELBOW_DISTANCE).tolist(),
    "wrist": (SHOULDER + ARM_DIRECTION * WRIST_DISTANCE).tolist(),
    "knuckles": (SHOULDER + ARM_DIRECTION * (WRIST_DISTANCE + 0.066) - ARM_OUTWARD * 0.004).tolist(),
    "leg_x": LEG_X, "knee_z": KNEE_Z, "ankle_z": ANKLE_Z,
})

# ----------------------------------------------------------------------- head
EYE_X = 0.075
EYE_Z = 1.685
EYEBALL_RADIUS = 0.056
EYEBALL_CAP = math.radians(56)  # only the part behind the opening, so it never comes out at the temple
# option: center, turn (degrees away from the side of the head: ears open towards the front), size (thickness, width, height)
# and flare (how much wider the top is than the lobe). Only the left ear is described: the right one is its mirror image.
EAR_STYLES = {
    "ear_01": ((0.152, 0.014, 1.645), 44, (1.0, 1.0, 1.0), 0.0),
    "ear_02": ((0.153, 0.010, 1.648), 27, (0.85, 0.84, 0.76), 0.0),
    "ear_03": ((0.152, 0.012, 1.643), 62, (1.05, 1.28, 1.20), 0.16),
}


def ear_local(points, style):
    """Points in the space of the ear as it was sculpted: x = ear normal (outside), y = towards the back, z = up."""
    center, turn, size, flare = style
    cosine, sine = math.cos(math.radians(turn)), -math.sin(math.radians(turn))
    rotation = [[cosine, -sine, 0], [sine, cosine, 0], [0, 0, 1]]
    local = ((points - numpy.array(center)) @ numpy.array(rotation)) / numpy.array(size)
    local[:, 1] /= 1 + flare * numpy.clip(local[:, 2] / 0.060, -1, 1)
    return local


def ear_field(points, style):
    """Distance to one ear option. The points have to be on the left side (see mirrored)."""
    local = ear_local(points, style)
    shell = ellipsoid_field(local, (0.0, 0.026, 0.0), (0.0175, 0.040, 0.060))
    lobe = ellipsoid_field(local, (0.0, 0.012, -0.042), (0.014, 0.022, 0.024))
    shell = smooth_union(shell, lobe, 0.015)
    bowl = ellipsoid_field(local, (0.022, 0.024, 0.006), (0.019, 0.026, 0.043))
    ear = smooth_subtraction(shell, bowl, 0.008)
    inner_fold = capsule_field(local, (0.003, 0.041, 0.022), (0.004, 0.037, -0.020), 0.0050, 0.0062)
    inner_fold = smooth_union(inner_fold, capsule_field(local, (0.003, 0.041, 0.022), (0.002, 0.026, 0.040), 0.0050, 0.0040), 0.006)
    tragus = ellipsoid_field(local, (0.008, 0.000, -0.006), (0.009, 0.009, 0.014))
    root = ellipsoid_field(local, (-0.006, -0.006, 0.000), (0.018, 0.022, 0.044))
    ear = smooth_union(ear, inner_fold, 0.008)
    ear = smooth_union(smooth_union(ear, tragus, 0.008), root, 0.014)
    # the join with the head follows the round top of the ear: without this it climbs the temple as a ridge
    beyond_outline = (numpy.hypot((local[:, 1] - 0.022) / 0.044, local[:, 2] / 0.0605) - 1) * 0.055
    ear = ear + 0.8 * numpy.maximum(beyond_outline, 0) * smoothstep(0.010, 0.040, local[:, 2])
    return ear * min(style[2])


def any_ear_field(points):
    """Distance to the nearest surface of all the ear options together: hair and beards leave room for every one of them."""
    folded = mirrored(points)
    return numpy.min([ear_field(folded, style) for style in EAR_STYLES.values()], axis=0)


def every_ear_field(points):
    """Negative only where all the ear options have an ear: the shaved film stops here, so it never lies on a small ear."""
    folded = mirrored(points)
    return numpy.max([ear_field(folded, style) for style in EAR_STYLES.values()], axis=0)


def skull_field(points):
    folded = mirrored(points)
    field = ellipsoid_field(folded, (0, 0.018, 1.752), (0.166, 0.190, 0.178))
    field = smooth_union(field, face_block_field(folded), 0.05 - 0.012 * smoothstep(1.80, 1.93, points[:, 2]))
    field = smooth_union(field, ellipsoid_field(folded, (0, 0.066, 1.672), (0.112, 0.112, 0.110)), 0.06)
    return field + face_relief(folded)


# half width of the face by height: nearly straight from the temples to the mouth, then round into a broad chin.
# The front is one flat plane that turns quickly into the sides, so nothing hangs over the cheeks under the eyes.
# Above the brows it closes in a dome, so the forehead and the temples run into the top of the head in one curve (bald players!).
FACE_LEVELS = (1.460, 1.500, 1.540, 1.580, 1.620, 1.680, 1.740)
FACE_WIDTHS = (0.078, 0.101, 0.1200, 0.1335, 0.1420, 0.1485, 0.1525)
FACE_DEPTHS = (0.138, 0.145, 0.1505, 0.1550, 0.1570, 0.1520, 0.1480)
FACE_CENTER_Y = -0.022
FOREHEAD_Z = 1.745  # the dome starts here
FOREHEAD_HEIGHT = 0.178


def face_block_field(points):
    width = smooth_profile(FACE_LEVELS, FACE_WIDTHS, points[:, 2])
    depth_offset = points[:, 1] - FACE_CENTER_Y
    front = smooth_profile(FACE_LEVELS, FACE_DEPTHS, points[:, 2])
    depth = numpy.where(depth_offset < 0, front, 0.125)
    squareness = 3.0 - 0.9 * smoothstep(1.76, 1.90, points[:, 2])  # a rounded square at the face, almost a circle at the top
    level = ((points[:, 0] / width) ** squareness + (numpy.abs(depth_offset) / depth) ** squareness) ** (1 / squareness)
    rise = numpy.maximum(points[:, 2] - FOREHEAD_Z, 0) / FOREHEAD_HEIGHT
    scaled = (level ** 2.1 + rise ** 2.1) ** (1 / 2.1)
    # the distances change softly from the front to the back: a jump would leave a crease in front of the ears
    slope = front + (0.125 - front) * smoothstep(-0.035, 0.035, depth_offset)
    sides = (scaled - 1) * numpy.minimum(width, slope)
    # the jaw line rises towards the ears and the neck
    bottom = 1.486 + 2.2 * points[:, 0] ** 2 + 1.1 * numpy.maximum(points[:, 1] + 0.125, 0) ** 2 - points[:, 2]
    return smooth_intersection(sides, bottom * 0.9, 0.055)


def face_relief(folded):
    """Very soft hollows: philtrum and the fold under the lower lip."""
    front = folded[:, 1] < -0.05
    philtrum = 0.0010 * numpy.exp(-(folded[:, 0] / 0.0046) ** 2 - ((folded[:, 2] - 1.5930) / 0.0095) ** 2)
    philtrum -= 0.0005 * numpy.exp(-((folded[:, 0] - 0.0095) / 0.0040) ** 2 - ((folded[:, 2] - 1.5915) / 0.0095) ** 2)
    chin_fold = 0.0014 * numpy.exp(-(folded[:, 0] / 0.0300) ** 2 - ((folded[:, 2] - 1.5450) / 0.0090) ** 2)
    return (philtrum + chin_fold) * front


EAR_BLEND = 0.018


def head_with_ears_field(points):
    """The skin that hair and beards grow from. The head itself has no ears: they are patches on it, one per option."""
    return smooth_union(skull_field(points), any_ear_field(points), EAR_BLEND)


EYE_BULGE = 0.0005  # how far the eyeball stands out of the face
EYELID_THICKNESS = 0.0030
eye_surface_y = front_surface_y(skull_field, EYE_X, EYE_Z)[0]
EYE_CENTER = numpy.array([EYE_X, eye_surface_y + EYEBALL_RADIUS - EYE_BULGE, EYE_Z])

# option: half width, height above / below the center, tilt (outer corner up), iris angle, pupil angle (degrees)
EYE_STYLES = {
    "eye_01": (0.0435, 0.0300, 0.0265, 0.06, 29.5, 15.5),
    "eye_02": (0.0405, 0.0350, 0.0310, 0.0, 29, 15),
    "eye_03": (0.0445, 0.0205, 0.0230, 0.13, 28, 14.5),
}


def eyelid_edges(style, offset_x):
    """z of the upper and lower lid edges (relative to the eye) at offset_x from the eye center."""
    half_width, above, below, tilt = style[:4]
    ratio = numpy.clip(1 - (offset_x / half_width) ** 2, 0, 1) ** 0.58
    return above * ratio + tilt * offset_x, -below * ratio + tilt * offset_x


def eyelid_field(points):
    """Thin skin over the eyeball, only around the opening: it must not bulge over the cheek or the temple."""
    folded = mirrored(points)
    shell = ellipsoid_field(folded, EYE_CENTER, [EYEBALL_RADIUS + EYELID_THICKNESS] * 3)
    shell = shell - 0.0032 * smoothstep(0.012, 0.040, folded[:, 0] - EYE_X)  # the face turns away at the outer corner, the eyeball does not
    around_opening = numpy.hypot(folded[:, 0] - EYE_X, (folded[:, 2] - EYE_Z) * 1.4) - 0.054
    return smooth_intersection(shell, around_opening, 0.030)


def face_field(points):
    """Skull with the eyelid bulges: the surface nose, mouth and ear patches grow from."""
    return smooth_union(skull_field(points), eyelid_field(points), 0.014)


def lid_crease(style, points):
    """0..1: the fold of the upper eyelid, an arc above the eye that fades at both ends."""
    folded = mirrored(points)
    offset_x = folded[:, 0] - EYE_X
    upper, _ = eyelid_edges(style, offset_x)
    above_lid = folded[:, 2] - EYE_Z - upper - 0.0105
    fade = smoothstep(style[0] * 0.92, style[0] * 0.45, numpy.abs(offset_x + style[0] * 0.06)) * (folded[:, 1] < EYE_CENTER[1])
    return numpy.exp(-(above_lid / 0.0044) ** 2) * fade


def eye_socket_tint(style):
    """Skin color around one eye style: darker lid fold, soft shadow of the lashes, warm lower rim."""
    def tint(points):
        folded = mirrored(points)
        offset_x = folded[:, 0] - EYE_X
        _, lower = eyelid_edges(style, offset_x)
        rim = numpy.exp(-((folded[:, 2] - EYE_Z - lower) / 0.0040) ** 2) * smoothstep(style[0] * 1.05, style[0] * 0.7, numpy.abs(offset_x)) * (folded[:, 1] < -0.10)
        return skin_tint(points) * (1 - 0.40 * lid_crease(style, points)[:, None] * numpy.array([[0.7, 1.0, 1.0]])) * (1 - 0.05 * rim[:, None] * numpy.array([[0.3, 1.0, 1.0]]))
    return tint


def under_eye(style):
    """1 on the skin right under the lower lid: the thickness of the lid must not draw a bag there."""
    def amount(points):
        folded = mirrored(points)
        offset_x = folded[:, 0] - EYE_X
        _, lower = eyelid_edges(style, numpy.clip(offset_x, -style[0] * 0.98, style[0] * 0.98))
        below_lid = EYE_Z + lower - folded[:, 2]
        sides = smoothstep(style[0] * 1.75, style[0] * 1.15, numpy.abs(offset_x))
        return smoothstep(0.0012, 0.0050, below_lid) * smoothstep(0.050, 0.030, below_lid) * sides * (folded[:, 1] < -0.04)
    return amount


def head_field_for(style):
    def field(points):
        folded = mirrored(points)
        offset_x = folded[:, 0] - EYE_X
        relative_z = folded[:, 2] - EYE_Z
        upper, lower = eyelid_edges(style, offset_x)
        opening = numpy.maximum(relative_z - upper, lower - relative_z)
        opening = numpy.maximum(opening, numpy.abs(offset_x) - style[0])
        opening = numpy.maximum(opening, folded[:, 1] - EYE_CENTER[1])
        return smooth_subtraction(face_field(points), opening, 0.0045) + 0.0015 * lid_crease(style, points)
    return field


def skin_tint(points):
    """Warm blush on cheeks, nose, lids and a slightly darker jaw line (multiplies the skin color)."""
    folded = mirrored(points)
    blush = 0.30 * gaussian(folded, (0.096, -0.14, 1.600), (0.046, 0.06, 0.036))
    blush += 0.75 * gaussian(folded, (0.0, -0.20, 1.632), (0.034, 0.05, 0.028))
    blush += 0.10 * gaussian(folded, (EYE_X, -0.17, EYE_Z), (0.062, 0.05, 0.046))
    blush = numpy.clip(blush, 0, 1)[:, None]
    # a very soft uneven tone so the skin does not look like plastic
    mottling = 0.5 + 0.25 * (numpy.sin(points[:, 0] * 95 + 2 * numpy.sin(points[:, 2] * 70)) + numpy.sin(points[:, 2] * 110 + 2 * numpy.sin(points[:, 0] * 60)))[:, None]
    tone = 1.0 - blush * numpy.array([[0.02, 0.25, 0.30]])
    return tone * (1 - 0.05 * mottling * numpy.array([[0.3, 1.0, 1.0]]))


for option_id, style in EYE_STYLES.items():
    eye_slot = slot("eyes", option_id)
    head_mesh = sculpt(f"Head_{option_id}", head_field_for(style), (-0.25, -0.24, 1.44), (0.25, 0.24, 1.96), 0.0030, 12000,
                       color=eye_socket_tint(style), occlusion=0.25, calm=(skull_field, under_eye(style)))
    # each eye option carries its own head: the eyelids are part of the face, not stickers on it
    place("Head", head_mesh, "skin", eye_slot)


def sphere_cap(name, radius, direction, start_angle, end_angle, ring_count, segments, colors=None, bulge=0.0):
    """Part of a sphere around a direction (iris, pupil, highlights), centered on the origin."""
    direction = Vector(direction).normalized()
    side_axis = direction.cross(Vector((0, 0, 1))).normalized()
    up_axis = side_axis.cross(direction)
    vertices, normals, vertex_colors = [], [], []
    for ring in range(ring_count):
        ratio = ring / (ring_count - 1)
        polar = start_angle + (end_angle - start_angle) * ratio
        for segment in range(segments):
            angle = 2 * math.pi * segment / segments
            normal = (direction * math.cos(polar)
                      + (side_axis * math.cos(angle) + up_axis * math.sin(angle)) * math.sin(polar))
            vertices.append(normal * (radius + bulge * (1 - ratio ** 2)))
            normals.append(normal)
            vertex_colors.append(colors(ratio, angle) if colors else (1, 1, 1))
    faces = [face[::-1] for face in grid_topology(ring_count, segments)]
    mesh = raw_mesh(name, vertices, faces, numpy.array(vertex_colors), numpy.array(normals))
    if (Vector(vertices[faces[0][1]]) - Vector(vertices[faces[0][0]])).cross(
            Vector(vertices[faces[0][2]]) - Vector(vertices[faces[0][0]])).dot(Vector(normals[faces[0][0]])) < 0:
        mesh.flip_normals()
        set_smooth_normals(mesh, numpy.array(normals))
    return mesh


def iris_colors(ratio, angle):
    """Dark rim, light ring, brighter lower half: reads as a deep glossy iris."""
    rim = 1 - 0.92 * float(smoothstep(0.76, 0.95, ratio))  # limbal ring
    inner = 0.30 + 0.70 * float(smoothstep(0.42, 0.66, ratio))
    lower_light = 0.42 + 0.58 * float(smoothstep(-0.75, 0.95, -math.sin(angle)))  # light gathers opposite to the lamp
    fibers = 0.86 + 0.14 * math.cos(angle * 20) * float(smoothstep(0.45, 0.65, ratio))
    value = rim * inner * lower_light * fibers
    return (value, value ** 1.2, value ** 1.4)


for option_id, style in EYE_STYLES.items():
    eye_slot = slot("eyes", option_id)
    half_width, above, below, tilt, iris_degrees, pupil_degrees = style
    iris_angle, pupil_angle = math.radians(iris_degrees), math.radians(pupil_degrees)
    for side in (-1, 1):
        center = (side * EYE_CENTER[0], EYE_CENTER[1], EYE_CENTER[2])
        gaze = Vector((-side * 0.075, -1, 0.035)).normalized()
        front = (0, -1, 0)

        def white_colors(ratio, angle):
            # soft shadow from the upper lid and warm corners
            height = math.sin(ratio * EYEBALL_CAP) * math.sin(angle) * EYEBALL_RADIUS
            shadow = float(smoothstep(above - 0.020, above + 0.002, height))
            corner = float(smoothstep(0.88, 1.10, ratio))
            duct = float(smoothstep(0.80, 0.98, ratio)) * max(0.0, side * math.cos(angle)) ** 4  # pink tear duct towards the nose
            return (0.97 - 0.46 * shadow - 0.10 * corner - 0.04 * duct, 0.95 - 0.52 * shadow - 0.20 * corner - 0.50 * duct, 0.94 - 0.50 * shadow - 0.21 * corner - 0.46 * duct)

        place("EyeWhite", sphere_cap("EyeWhite", EYEBALL_RADIUS, front, 0.0001, EYEBALL_CAP, 12, 28, white_colors),
              "eye_white", eye_slot, center)
        place("Iris", sphere_cap("Iris", EYEBALL_RADIUS + 0.0006, gaze, pupil_angle * 0.9, iris_angle, 10, 40, iris_colors),
              "iris", eye_slot, center)
        place("Pupil", sphere_cap("Pupil", EYEBALL_RADIUS + 0.0010, gaze, 0.0001, pupil_angle, 4, 28), "pupil", eye_slot, center)
        for highlight_name, shift_x, shift_z, size in (("EyeShine", 0.21, 0.23, 7.4), ("EyeShineSmall", -0.22, -0.25, 2.8)):
            highlight_direction = gaze + Vector((shift_x, 0, shift_z * min(1.0, above / 0.03)))
            place(highlight_name, sphere_cap(highlight_name, EYEBALL_RADIUS + 0.0014, highlight_direction, 0.0001,
                                             math.radians(size), 3, 16), "eye_white", eye_slot, center)
        # upper lashes: one dark line that gets thicker outwards and ends in a small wing
        offsets = numpy.linspace(-half_width * 0.97, half_width * 1.10, 19)
        upper_edge, _ = eyelid_edges(style, offsets)
        lash_x = EYE_X + offsets
        lash_z = EYE_Z + upper_edge + 0.0012 + 0.0035 * smoothstep(half_width * 0.85, half_width * 1.10, offsets)
        lash_y = front_surface_y(face_field, lash_x, lash_z) + 0.0020
        lash_path = numpy.column_stack([side * lash_x, lash_y, lash_z])
        lash_radii = 0.0047 * numpy.interp(numpy.linspace(0, 1, 19), [0, 0.2, 0.6, 0.88, 1], [0.22, 0.66, 1.0, 1.0, 0.12])
        place("EyeLash", strand_mesh("EyeLash", lash_path, lash_radii, 6), "brow", eye_slot)

# ---------------------------------------------------------------------- brows
# option: height of the inner end, arch peak, outer end (relative to the eye) and half thickness
EYEBROW_STYLES = {
    "eyebrow_01": ((0.0600, 0.0665, 0.0705, 0.0680, 0.0560), 0.0150),
    "eyebrow_02": ((0.0480, 0.0595, 0.0725, 0.0755, 0.0610), 0.0155),
}
for option_id, (heights, half_thickness) in EYEBROW_STYLES.items():
    progress = numpy.concatenate([[0, 0.012, 0.035], numpy.linspace(0.07, 1, 15)])
    brow_x = 0.034 + progress * 0.106
    brow_z = EYE_Z + smooth_profile(numpy.linspace(0, 1, 5), heights, progress)
    brow_y = front_surface_y(face_field, brow_x, brow_z)
    brow_points = numpy.column_stack([brow_x, brow_y, brow_z])
    brow_normals = field_normals(face_field, brow_points)
    thickness = half_thickness * numpy.interp(progress, [0, 0.012, 0.035, 0.09, 0.45, 0.75, 1], [0.35, 0.72, 0.90, 1.0, 1.0, 0.76, 0.10])
    for side in (-1, 1):
        flip = numpy.array([side, 1, 1])
        brow_mesh = strand_mesh("Brow", (brow_points - brow_normals * 0.0006) * flip, thickness, 12,
                                reference=brow_normals * flip, flatness=0.36, squareness=2.4)
        set_vertex_uv(brow_mesh, strand_uv(len(brow_mesh.vertices), 12, len(progress)))
        place("Brow", brow_mesh, "brow", slot("eyebrows", option_id))

# ------------------------------------------------------------- nose and mouth
# Patches: the smooth union of the face and a feature, kept only where it rises above the face, so the
# feature flows into the skin without a visible border.


def face_patch(name, feature, minimum, maximum, blend, triangles, color=skin_tint, voxel=0.003, melt_height=0.0022):
    def field(points):
        return smooth_union(face_field(points), feature(points), blend)
    return sculpt(name, field, minimum, maximum, voxel, triangles, keep=lambda points: face_field(points) > 0.00012,
                  color=color, occlusion=0.7, melt_into=face_field, melt_height=melt_height), field


def nose_feature(scale):
    def feature(points):
        folded = mirrored(points)
        surface = front_surface_y(skull_field, 0.0, 1.632)[0]
        tip = ellipsoid_field(folded, (0, surface - 0.0150, 1.6345), (0.0205 * scale, 0.0205, 0.0180 * scale))
        wing = ellipsoid_field(folded, (0.0215 * scale, surface - 0.001, 1.6280), (0.0125 * scale, 0.0165, 0.0125 * scale))
        nose = smooth_union(tip, wing, 0.0110)
        bridge = capsule_field(folded, (0, surface - 0.004, 1.640), (0, surface + 0.010, 1.705), 0.012 * scale, 0.010)
        nose = smooth_union(nose, bridge, 0.022)
        nostril = ellipsoid_field(folded, (0.0130 * scale, surface - 0.013, 1.6150), (0.0068 * scale, 0.0095, 0.0060))
        return smooth_subtraction(nose, nostril, 0.0035)
    return feature


def nose_tint(points):
    folded = mirrored(points)
    surface = front_surface_y(skull_field, 0.0, 1.632)[0]
    nostril = 0.72 * gaussian(folded, (0.0135, surface - 0.012, 1.6135), (0.0068, 0.011, 0.0048))[:, None]
    return skin_tint(points) * (1 - nostril)


for option_id, scale in (("nose_01", 1.0), ("nose_02", 1.50)):
    nose_mesh, _ = face_patch("Nose", nose_feature(scale), (-0.075, -0.25, 1.57), (0.075, -0.10, 1.75), 0.014, 2000, nose_tint, voxel=0.0026)
    place("Nose", nose_mesh, "skin", slot("nose", option_id))

# -------------------------------------------------------------------- ears


def ear_tint(style):
    """Warm rim and a shell in shadow. Both start at the head with the tone of the skin around the ear."""
    def tint(points):
        local = ear_local(mirrored(points), style)
        away = smoothstep(0.0, 0.012, skull_field(points))
        blush = away * smoothstep(-0.010, 0.050, local[:, 1])
        shell = away * gaussian(local, (0.004, 0.018, 0.004), (0.010, 0.020, 0.036)) * smoothstep(-0.004, 0.003, local[:, 0])
        return (skin_tint(points) * (1 - 0.75 * blush[:, None] * numpy.array([[0.02, 0.25, 0.30]]))
                * (1 - 0.42 * shell[:, None] * numpy.array([[0.7, 1.0, 1.0]])))
    return tint


for option_id, style in EAR_STYLES.items():
    # both ears are one mesh
    ear_mesh, _ = face_patch("Ear", lambda points: ear_field(mirrored(points), style), (-0.27, -0.08, 1.52), (0.27, 0.13, 1.79), EAR_BLEND, 3000, ear_tint(style), voxel=0.0026, melt_height=0.0100)
    place("Ear", ear_mesh, "skin", slot("ears", option_id))

MOUTH_Z = 1.573


def on_face(x_values, z_values, push=0.0):
    points = numpy.column_stack([x_values, front_surface_y(skull_field, x_values, z_values), z_values])
    return points + field_normals(skull_field, points) * push


def lip_grid(name, border, outward, thickness, rows, closed):
    """Lips as a clean grid that follows their outline, so shape and color share the same crisp edges.

    border: (N, 2) x and z of the inner edge; outward: (N, 2) unit direction to the outer edge; thickness: (N,).
    rows: (place across the lip: 0 inner edge, 1 outer edge; height over the face; color multiplier; share of the plain skin).
    """
    positions, colors, plain = [], [], []
    for across, height, color, skin_share in rows:
        outline = border + outward * (thickness * across)[:, None]
        relief = height * numpy.clip(thickness / thickness.max(), 0.25, 1.0) if height > 0 else height
        points = on_face(outline[:, 0], outline[:, 1], numpy.broadcast_to(relief, (len(border),))[:, None])
        positions.append(points)
        colors.append(skin_tint(points) * (skin_share + (1 - skin_share) * numpy.array(color)))
        plain.append(numpy.full(len(border), float(across >= 1.0)))
    vertices, faces = numpy.concatenate(positions), grid_topology(len(rows), len(border), closed=closed)
    draft = raw_mesh("LipDraft", vertices, faces)
    normals = numpy.array([vertex.normal for vertex in draft.vertices])
    bpy.data.meshes.remove(draft)
    face_normals = field_normals(skull_field, vertices)
    if (normals * face_normals).sum() < 0:
        faces, normals = [face[::-1] for face in faces], -normals
    plain = numpy.concatenate(plain)[:, None]  # the outer edge takes the light like the skin around it
    normals = normals * (1 - plain) + face_normals * plain
    return raw_mesh(name, vertices, faces, numpy.concatenate(colors), normals / numpy.linalg.norm(normals, axis=1, keepdims=True))


UPPER_LIP_COLOR, LOWER_LIP_COLOR = (0.80, 0.50, 0.49), (1.0, 0.61, 0.76)

# mouth_01: closed smile, one clean curved line between a thin upper and a soft lower lip
SMILE_HALF_WIDTH = 0.056
smile_ratio = numpy.sin(numpy.linspace(-1, 1, 45) * math.pi / 2)


def smile_line(ratio):
    return MOUTH_Z + 0.0135 * numpy.abs(ratio) ** 2.2 + 0.0035 * ratio


mouth_slot = slot("mouth", "mouth_01")
smile_border = numpy.column_stack([smile_ratio * SMILE_HALF_WIDTH, smile_line(smile_ratio)])
cupid_bow = 1 - 0.26 * numpy.exp(-(smile_ratio / 0.13) ** 2)
upper_lip = 0.0088 * numpy.clip(1 - smile_ratio ** 2, 0, 1) ** 0.62 * cupid_bow + 0.0007
lower_lip = 0.0142 * numpy.clip(1 - smile_ratio ** 2, 0, 1) ** 0.85 + 0.0007
UPPER_ROWS = [(-0.05, 0.0002, (0.42, 0.24, 0.23), 0), (0.12, 0.0022, (0.66, 0.42, 0.40), 0), (0.35, 0.0036, UPPER_LIP_COLOR, 0), (0.65, 0.0030, UPPER_LIP_COLOR, 0),
              (0.90, 0.0014, UPPER_LIP_COLOR, 0.10), (1.05, 0.0005, UPPER_LIP_COLOR, 0.60), (1.35, -0.0007, (1, 1, 1), 1)]
LOWER_ROWS = [(-0.03, 0.0002, (0.42, 0.24, 0.23), 0), (0.10, 0.0026, (0.80, 0.54, 0.52), 0), (0.30, 0.0050, LOWER_LIP_COLOR, 0), (0.55, 0.0054, LOWER_LIP_COLOR, 0),
              (0.80, 0.0034, LOWER_LIP_COLOR, 0.08), (0.96, 0.0014, LOWER_LIP_COLOR, 0.45), (1.10, 0.0004, LOWER_LIP_COLOR, 0.85), (1.30, -0.0007, (1, 1, 1), 1)]
for direction, thickness, rows in ((1.0, upper_lip, UPPER_ROWS), (-1.0, lower_lip, LOWER_ROWS)):
    outward = numpy.tile([0.0, direction], (len(smile_ratio), 1))
    place("MouthLips", lip_grid("MouthLips", smile_border, outward, thickness, rows, closed=False), "skin", mouth_slot)
crease_ratio = numpy.linspace(-1.10, 1.10, 33)
crease_points = on_face(crease_ratio * SMILE_HALF_WIDTH, smile_line(crease_ratio), 0.0011)
place("Mouth", strand_mesh("Mouth", crease_points, 0.0019 * numpy.interp(numpy.abs(crease_ratio), [0, 0.7, 1.0, 1.10], [1.0, 1.0, 0.75, 0.2]), 6,
                           colors=lambda progress: numpy.tile([0.42, 0.30, 0.30], (len(progress), 1))), "mouth", mouth_slot)


def mouth_sheet(name, half_width, low_edge, high_edge, push, colors, columns=31, rows=7):
    """Curved sheet over the face between two (ratio -> z) edges. colors(ratios, blend from the low to the high edge)."""
    ratios = numpy.sin(numpy.linspace(-1, 1, columns) * math.pi / 2)
    blends = numpy.linspace(0, 1, rows)
    vertices = numpy.concatenate([on_face(ratios * half_width, low_edge(ratios) * (1 - blend) + high_edge(ratios) * blend, push) for blend in blends])
    return raw_mesh(name, vertices, grid_topology(rows, columns, closed=False), colors(numpy.tile(ratios, rows), numpy.repeat(blends, columns)))


# mouth_02: open happy smile, a half moon with one clean row of teeth and the tongue
open_slot = slot("mouth", "mouth_02")
GRIN_HALF_WIDTH = 0.051


def grin_upper(ratio):
    return MOUTH_Z + 0.0045 + 0.0125 * numpy.abs(ratio) ** 2


def grin_lower(ratio):
    return grin_upper(ratio) - 0.0335 * numpy.clip(1 - numpy.abs(ratio) ** 2.3, 0, 1) ** 0.70


grin_ratio = numpy.sin(numpy.linspace(-1, 1, 33) * math.pi / 2)
grin_border = numpy.concatenate([numpy.column_stack([grin_ratio * GRIN_HALF_WIDTH, grin_upper(grin_ratio)]),
                                 numpy.column_stack([grin_ratio[-2:0:-1] * GRIN_HALF_WIDTH, grin_lower(grin_ratio[-2:0:-1])])])
grin_tangent = numpy.roll(grin_border, -1, axis=0) - numpy.roll(grin_border, 1, axis=0)
grin_outward = numpy.column_stack([-grin_tangent[:, 1], grin_tangent[:, 0]])
grin_outward /= numpy.maximum(numpy.linalg.norm(grin_outward, axis=1, keepdims=True), 1e-9)
grin_is_upper = numpy.arange(len(grin_border)) < len(grin_ratio)
grin_thickness = numpy.where(grin_is_upper, 0.0058, 0.0082) * numpy.clip(1 - (grin_border[:, 0] / GRIN_HALF_WIDTH) ** 2, 0, 1) ** 0.5 + 0.0022
GRIN_LIP_COLOR = (0.95, 0.67, 0.64)
GRIN_ROWS = [(-0.22, 0.0006, (0.40, 0.22, 0.21), 0), (0.0, 0.0034, (0.74, 0.48, 0.46), 0), (0.28, 0.0052, GRIN_LIP_COLOR, 0), (0.60, 0.0044, GRIN_LIP_COLOR, 0),
             (0.90, 0.0018, GRIN_LIP_COLOR, 0.15), (1.06, 0.0005, GRIN_LIP_COLOR, 0.65), (1.35, -0.0007, (1, 1, 1), 1)]
place("MouthLips", lip_grid("MouthLips", grin_border, grin_outward, grin_thickness, GRIN_ROWS, closed=True), "skin", open_slot)
place("Mouth", mouth_sheet("Mouth", GRIN_HALF_WIDTH, grin_lower, grin_upper, 0.0009, lambda ratios, blend: numpy.outer(0.75 - 0.35 * blend, [1, 1, 1])), "mouth", open_slot)


def teeth_low(ratio):
    return numpy.maximum(grin_upper(ratio * 0.94) - 0.0135 * numpy.clip(1.02 - ratio ** 4, 0, 1) ** 0.5, grin_lower(ratio * 0.94))


def teeth_colors(ratios, blend):
    """White, with the soft shadow of the upper lip and darker corners."""
    value = (1 - 0.30 * smoothstep(0.55, 1.0, blend)) * (1 - 0.28 * numpy.abs(ratios) ** 3)
    return numpy.column_stack([value, value ** 1.10, value ** 1.18])


place("MouthTeeth", mouth_sheet("MouthTeeth", GRIN_HALF_WIDTH * 0.94, teeth_low, lambda ratio: grin_upper(ratio * 0.94), 0.0024, teeth_colors), "eye_white", open_slot)
place("MouthTongue", mouth_sheet("MouthTongue", GRIN_HALF_WIDTH * 0.62, lambda ratio: grin_lower(ratio * 0.62),
                                 lambda ratio: grin_lower(ratio * 0.62) + 0.0125 * numpy.clip(1 - ratio ** 2, 0, 1) ** 0.5, 0.0017,
                                 lambda ratios, blend: numpy.outer(0.72 + 0.28 * blend, [1.0, 0.47, 0.44])), "skin", open_slot)

# ----------------------------------------------------------------------- hair
exec(open(os.path.join(AVATAR_SOURCE_DIRECTORY, "hair_styles.py")).read())

# ---------------------------------------------------------------------- beard
# Every beard is a "coverage": negative where hair grows, in meters from the edge. Two meshes use it: a film of short hairs
# that fades into the skin (the stubble, and the soft edge of the others) and a sculpted body that rises inside that film.
MOUSTACHE_LOW, MOUSTACHE_HIGH = 1.576, 1.586  # the hair falls below this height and is combed sideways above it


def moustache_band(points, start, bend, half_height, half_width):
    """Follows the upper lip and droops from `start` on."""
    horizontal = numpy.abs(points[:, 0])
    line = 1.6015 - 0.10 * horizontal - bend * numpy.maximum(horizontal - start, 0) ** 2
    return numpy.maximum(numpy.abs(points[:, 2] - line) - half_height, horizontal - half_width)


def away_from_ears(points, distance=0.0045):
    return distance - any_ear_field(points)


def goatee_coverage(points):
    """Mustache that goes around the mouth and closes on the chin. It ends under the chin, before the neck."""
    horizontal = numpy.abs(points[:, 0])
    chin = numpy.maximum(horizontal - 0.044 + 0.35 * numpy.maximum(0, 1.51 - points[:, 2]), points[:, 2] - 1.532)
    around = smooth_profile([1.515, 1.540, 1.570, 1.595], [0.046, 0.060, 0.0705, 0.0680], points[:, 2])
    side = numpy.maximum(numpy.abs(horizontal - around) - 0.0078, numpy.maximum(points[:, 2] - 1.590, 1.515 - points[:, 2]))
    coverage = smooth_union(smooth_union(chin, side, 0.014), moustache_band(points, 0.046, 9.0, 0.0100, 0.070), 0.014)
    return smooth_intersection(coverage, points[:, 1] + 0.108 + 6.0 * horizontal ** 2, 0.012)


def mustache_coverage(points):
    """Thick mustache with drooping tips."""
    thickness = 0.0150 * numpy.interp(numpy.abs(points[:, 0]), [0.0, 0.012, 0.045, 0.076], [0.78, 1.0, 0.88, 0.20])
    return numpy.maximum(moustache_band(points, 0.040, 7.0, thickness, 0.076), points[:, 1])


# The sideburn of the beard: front edge by height. It goes on where the hairline comes down in front of the ear (NATURAL_LINE
# in hair_styles.py), gets a little narrower and opens into the jaw. Seen from the side it is as wide as the sideburn of the hair.
SIDEBURN_LEVELS = (1.560, 1.590, 1.620, 1.655, 1.690, 1.750)
SIDEBURN_FRONT = (-0.064, -0.055, -0.051, -0.054, -0.060, -0.072)
SIDEBURN_TOP = (1.622, 1.736)  # the hairs get sparse between these heights, under the hair or into the skin of a bald head


def full_beard_coverage(points):
    """Sideburn in front of the ear, a band along the jaw, chin and mustache."""
    horizontal, depth, height = numpy.abs(points[:, 0]), points[:, 1], points[:, 2]
    cheek_line = smooth_profile([0.0, 0.045, 0.070, 0.106, 0.130], [1.536, 1.538, 1.550, 1.575, 1.576], horizontal)
    cheek_line = cheek_line + smooth_profile([-0.150, -0.135, -0.100, -0.070, -0.030], [0.0, 0.0, 0.002, 0.007, 0.014], depth)
    sideburn = smooth_profile(SIDEBURN_LEVELS, SIDEBURN_FRONT, height) - depth
    beard = smooth_union(height - cheek_line, sideburn, 0.032)
    # behind it turns around the ear lobe and leaves a round corner of the jaw
    behind = depth - smooth_profile([1.480, 1.500, 1.525, 1.550, 1.580, 1.750], [-0.040, -0.014, 0.004, 0.013, 0.020, 0.012], height)
    beard = smooth_intersection(beard, numpy.maximum(behind, away_from_ears(points)), 0.010)
    connector = numpy.maximum(numpy.abs(horizontal - 0.076) - 0.012, numpy.maximum(height - 1.582, 1.52 - height))
    moustache = moustache_band(points, 0.050, 9.0, 0.010 * numpy.interp(horizontal, [0.05, 0.085], [1.0, 0.35]), 0.080)
    around_mouth = numpy.maximum(smooth_union(connector, moustache, 0.022), depth + 0.08)
    return smooth_union(beard, around_mouth, 0.018)


def beard_tufts(points):
    """Tufts that fall along the jaw and lie sideways on the upper lip. Returns their relief (0 in the grooves, 1 on top) and their tone."""
    side = numpy.sign(points[:, 0]) * head_angle(points) * 0.145
    sideways = smoothstep(MOUSTACHE_LOW, MOUSTACHE_HIGH, points[:, 2]) * (1 - smoothstep(0.066, 0.076, numpy.abs(points[:, 0]))) * (points[:, 1] < -0.10)

    def tufts(across, along, width, length):
        position = across / width + 0.42 * numpy.sin(along * 95 + across * 60) + 0.25 * numpy.sin(along * 210 - across * 45)
        column = numpy.floor(position)
        rise = along / length + 0.618 * column
        relief = (1 - numpy.abs(2 * (position - column) - 1) ** 2.2) * (0.72 + 0.28 * numpy.sin(2 * math.pi * rise))
        return relief, numpy.sin(column * 12.9898 + numpy.floor(rise) * 4.1)
    falling = tufts(side, points[:, 2], 0.0105, 0.034)
    lying = tufts(points[:, 2] + 0.45 * numpy.abs(points[:, 0]), points[:, 0], 0.0068, 0.030)
    return tuple(first * (1 - sideways) + second * sideways for first, second in zip(falling, lying))


def beard_mesh(name, coverage, thickness, triangles, rise, relief=0.0016):
    """rise(points): how far inside the edge the body leaves the skin and where it reaches its thickness, which can change too."""
    def field(points):
        start, full = rise(points)
        amount = smoothstep(-start, -full, coverage(points))
        full_height = tone_at(thickness, points)
        grooves = numpy.clip(0.4 * full_height, 0, relief) * (1 - beard_tufts(points)[0])
        height = (full_height - grooves) * amount
        return head_with_ears_field(points) + 0.0014 * (1 - amount) - height

    def tones(points):
        relief_amount, tone = beard_tufts(points)
        inside = smoothstep(0.0, -0.014, coverage(points))  # the edge has the tone of the film
        return (1 - 0.14 * (1 - inside) - (0.24 * (1 - relief_amount) - 0.13 * tone) * inside)[:, None] * numpy.ones(3)
    return sculpt(name, field, (-0.2, -0.24, 1.44), (0.2, 0.12, 1.75), 0.0032, triangles, color=tones,
                  keep=lambda points: head_with_ears_field(points) > -0.0011, occlusion=0.15)


def beard_film_height(points):
    return 0.0009


def stubble_height(points):
    """Close to the skin: a higher film would stand out of the outline of the jaw like a gray haze. Below the nose it covers the edge of its patch."""
    below_nose = smoothstep(0.075, 0.050, numpy.abs(points[:, 0])) * smoothstep(1.570, 1.584, points[:, 2])
    return 0.00035 + 0.00055 * below_nose


def beard_film(name, coverage, target, density, reach, tone, spacing, height=beard_film_height):
    """Short hairs that fade into the skin (same trick as the haircut fade)."""
    def field(points):  # beside the ears it follows the smallest ones: behind the bigger ones it would stand in the air
        return smooth_union(skull_field(points), every_ear_field(points), EAR_BLEND) - height(points)
    mesh = sculpt(name, field, (-0.2, -0.24, 1.44), (0.2, 0.06, 1.75), spacing, 100000,  # even points: they carry the fade
                  keep=lambda points: (coverage(points) < reach[0] + 0.004) & (points[:, 2] < SIDEBURN_TOP[1] + 0.004), occlusion=0.0)
    points = get_vertices(mesh)
    alpha = density * smoothstep(reach[0], reach[1], coverage(points)) * smoothstep(SIDEBURN_TOP[1], SIDEBURN_TOP[0], points[:, 2]) ** 0.75
    alpha = alpha * smoothstep(0.0025, 0.0075, any_ear_field(points))
    alpha = alpha * smoothstep(0.0025, 0.0010, skull_field(points) - height(points))  # not on the rise towards the ear
    mesh.color_attributes.remove(mesh.color_attributes["Color"])
    set_colors(mesh, numpy.column_stack([numpy.full((len(points), 3), tone), alpha]))
    place(name, mesh, "beard_fade", target)


def narrow_rise(points):
    return 0.0012, 0.0090


def goatee_rise(points):
    """Short around the mouth, long under the chin, where it runs out before the neck."""
    under_chin = smoothstep(-0.150, -0.120, points[:, 1]) * smoothstep(1.530, 1.505, points[:, 2])
    return 0.0012 + 0.0020 * under_chin, 0.0090 + 0.0160 * under_chin


def full_beard_rise(points):
    """Long and soft on the cheeks and the jaw, short on the narrow bands around the mouth and on the sideburn."""
    around_mouth = smoothstep(0.100, 0.082, numpy.abs(points[:, 0])) * smoothstep(1.535, 1.555, points[:, 2])
    narrow = numpy.maximum(around_mouth, 0.8 * smoothstep(1.585, 1.620, points[:, 2]))
    on_jaw = smoothstep(0.100, 0.122, numpy.abs(points[:, 0]))  # seen from the front this is the outline of the face: no step there
    return 0.0035 - 0.0020 * narrow, 0.0200 - 0.0105 * narrow + 0.0170 * on_jaw * (1 - narrow)


def full_beard_thickness(points):
    """Thick at the chin and flatter at the sideburn, where it sinks into the skin under the last short hairs."""
    return smooth_profile([1.490, 1.545, 1.585, 1.615, 1.637, 1.680], [0.0092, 0.0088, 0.0066, 0.0036, 0.0004, -0.0080], points[:, 2])


beard_film("BeardStubble", full_beard_coverage, slot("beard", "beard_stubble"), 0.66, reach=(0.0060, -0.0100), tone=0.62, spacing=0.0052, height=stubble_height)
for object_name, option_id, coverage, spacing, beard_body in (
        ("BeardFull", "beard_full", full_beard_coverage, 0.0052, (full_beard_thickness, 5600, full_beard_rise)),
        ("Goatee", "beard_goatee", goatee_coverage, 0.0046, (0.0074, 2600, goatee_rise, 0.0006)),
        ("BeardMustache", "beard_mustache", mustache_coverage, 0.0046, (0.0095, 1700, narrow_rise))):
    beard_film("BeardEdge", coverage, slot("beard", option_id), 1.0, reach=(0.0068, -0.0018), tone=0.80, spacing=spacing)
    place(object_name, beard_mesh(object_name, coverage, *beard_body), "beard", slot("beard", option_id))

# ----------------------------------------------------------- torso and sleeves
SHIRT_HEM_Z = 0.862
CUFF_DISTANCE = 0.150
TORSO_LEVELS = (0.84, 0.90, 0.98, 1.06, 1.15, 1.24, 1.31, 1.36, 1.395, 1.42, 1.45)
TORSO_WIDTHS = (0.179, 0.169, 0.153, 0.146, 0.1500, 0.1570, 0.1680, 0.158, 0.122, 0.078, 0.060)
TORSO_DEPTHS = (0.127, 0.121, 0.111, 0.106, 0.112, 0.118, 0.112, 0.098, 0.080, 0.066, 0.060)
# Tucked in, the shirt lies on the waist and goes straight down into the shorts. Only Gordo gets more room there (build_rig.py).
TUCKED_LEVELS = (0.88, 0.93, 0.98, 1.05, 1.15, 1.24, 1.31, 1.36, 1.395, 1.42, 1.45)
TUCKED_WIDTHS = (0.1500, 0.1505, 0.1490, 0.1470, 0.1500, 0.1570, 0.1680, 0.1580, 0.1220, 0.0780, 0.0600)
TUCKED_DEPTHS = (0.1040, 0.1050, 0.1050, 0.1055, 0.1120, 0.1180, 0.1120, 0.0980, 0.0800, 0.0660, 0.0600)


def tube_field(points, levels, widths, depths, exponent=2.25, center_y=0.0):
    width = smooth_profile(levels, widths, points[:, 2])
    depth = smooth_profile(levels, depths, points[:, 2])
    scaled = ((numpy.abs(points[:, 0]) / width) ** exponent + (numpy.abs(points[:, 1] - center_y) / depth) ** exponent) ** (1 / exponent)
    return (scaled - 1.0) * numpy.minimum(width, depth)


def arm_coordinates(points):
    """(distance along the arm, forward, outward) for a point folded onto the left arm."""
    offset = mirrored(points) - SHOULDER
    return offset @ ARM_DIRECTION, offset @ ARM_FORWARD, offset @ ARM_OUTWARD


def ridge(points, start, end, width, height):
    return height * numpy.exp(-(capsule_field(points, start, end, 0.0, 0.0) / width) ** 2)


def shirt_folds(points):
    """Soft drapery: tension lines from the armpits, pleats above the hem."""
    folded = mirrored(points)
    folds = ridge(folded, (0.150, -0.075, 1.225), (0.060, -0.118, 1.140), 0.011, 0.0046)
    folds += ridge(folded, (0.155, -0.060, 1.180), (0.090, -0.105, 1.095), 0.012, 0.0036)
    folds += ridge(folded, (0.150, 0.075, 1.225), (0.060, 0.118, 1.130), 0.014, 0.0045)
    folds += ridge(points, (0.128, -0.075, 1.075), (0.070, -0.118, 0.955), 0.013, 0.0042)
    folds += ridge(points, (0.150, -0.045, 1.010), (0.125, -0.085, 0.890), 0.012, 0.0036)
    folds += ridge(points, (-0.135, -0.065, 1.060), (-0.095, -0.108, 0.930), 0.013, 0.0042)
    folds += ridge(points, (-0.035, -0.118, 1.010), (-0.028, -0.125, 0.875), 0.013, 0.0030)
    folds += ridge(folded, (0.130, 0.075, 1.050), (0.080, 0.110, 0.900), 0.015, 0.0045)
    angle = numpy.arctan2(points[:, 0], -points[:, 1])
    hem_weight = smoothstep(1.02, 0.87, points[:, 2])
    folds += hem_weight * (0.0040 * numpy.sin(angle * 7 + 0.8) + 0.0020 * numpy.sin(angle * 11 + 2.0))
    return folds


def sleeve_folds(points):
    along, forward, outward = arm_coordinates(points)
    return 0.0014 * numpy.sin(along * 95 + forward * 26 + 0.5) * smoothstep(0.02, 0.07, along) * smoothstep(0.15, 0.11, along) * smoothstep(0.03, -0.05, outward)


def neckline_field(points):
    """Negative inside the neck opening: a round back and a V at the front."""
    horizontal = numpy.sqrt(points[:, 0] ** 2 + 0.00006)
    v_shape = 1.374 + 0.86 * horizontal
    round_shape = 1.428 - 0.10 * (points[:, 1] + 0.02)
    front_amount = smoothstep(-0.005, -0.045, points[:, 1])
    cut = v_shape * front_amount + round_shape * (1 - front_amount)
    return (numpy.minimum(cut, 1.436) - points[:, 2]) * 0.80


SLEEVE_DISTANCES = (-0.02, 0.05, 0.10, 0.16)
SLEEVE_RADII = (0.0575, 0.0590, 0.0620, 0.0655)
SLEEVE_CENTER = -0.002


def sleeve_press(along, outward):
    """0..1: the side of the sleeve that lies between the arm and the body has no loose cloth."""
    return smoothstep(0.0, 0.055, SLEEVE_CENTER - outward) * smoothstep(0.02, 0.09, along)


def sleeve_field(points):
    along, forward, outward = arm_coordinates(points)
    radius = numpy.interp(along, SLEEVE_DISTANCES, SLEEVE_RADII) - 0.008 * sleeve_press(along, outward)
    distance = numpy.sqrt((forward / 1.06) ** 2 + (outward - SLEEVE_CENTER) ** 2 + numpy.minimum(along, 0) ** 2) - radius
    return smooth_intersection(distance, along - CUFF_DISTANCE, 0.005)


def tucked_folds(points):
    """A little loose cloth rests on the waistband at the front and the back, in shallow gathers: steep ones shine like
    wet streaks. The sides stay flat, they are the outline of the waist."""
    angle = numpy.arctan2(points[:, 0], -points[:, 1])
    loose = smoothstep(1.000, 0.950, points[:, 2]) * smoothstep(0.922, 0.946, points[:, 2]) * (1 - 0.9 * numpy.abs(numpy.sin(angle)) ** 3)
    gathers = 0.0019 * numpy.sin(angle * 11 + 0.6 + 6 * (points[:, 2] - 0.92)) + 0.0009 * numpy.sin(angle * 17 + 2.0)
    return 0.8 * shirt_folds(points) * smoothstep(0.97, 1.08, points[:, 2]) + loose * (0.0022 + gathers)


# The body of the shirt ends in a round shoulder and the sleeves are pieces of their own that turn inside it. Nothing
# stretches or gets crushed under the arm, whatever the pose: the sleeve just rests against the side of the shirt.
SHOULDER_BALL_RADIUS = 0.0535


def solid_shirt_field(tucked):
    profile = (TUCKED_LEVELS, TUCKED_WIDTHS, TUCKED_DEPTHS) if tucked else (TORSO_LEVELS, TORSO_WIDTHS, TORSO_DEPTHS)

    def field(points):
        torso = tube_field(points, *profile)
        shoulder_ball = numpy.linalg.norm(mirrored(points) - SHOULDER, axis=1) - SHOULDER_BALL_RADIUS
        return smooth_union(torso, shoulder_ball, 0.035) - (tucked_folds(points) if tucked else shirt_folds(points))
    return field


def shirt_field(tucked, inflate=0.0):
    solid = solid_shirt_field(tucked)
    bottom = 0.90 if tucked else SHIRT_HEM_Z

    def field(points):
        shirt = solid(points) - inflate
        shirt = smooth_intersection(shirt, -neckline_field(points), 0.005)
        shirt = smooth_intersection(shirt, bottom - points[:, 2], 0.007)
        if not tucked:  # stitched hem
            shirt = shirt + 0.0016 * numpy.exp(-((points[:, 2] - SHIRT_HEM_Z - 0.021) / 0.0028) ** 2)
        return shirt
    return field


STRIPE_PERIODS = 6  # the game texture has 12 bands over U (6 periods); U is shifted so a base stripe is centered


def wrapped_u(corners, centers, width, depth):
    angle = numpy.arctan2(corners[:, 0] / width, -corners[:, 1] / depth)
    reference = numpy.arctan2(centers[:, 0] / width, -centers[:, 1] / depth)
    angle += 2 * math.pi * numpy.round((reference - angle) / (2 * math.pi))
    return angle / (2 * math.pi) + 0.5 / (2 * STRIPE_PERIODS)


# the shoulders take the color of the sleeves; the border goes from the top of the shoulder to the armpit
ARMHOLE_POINT = numpy.array([0.110, 0.0, 1.37])
ARMHOLE_NORMAL = numpy.array([0.885, 0.0, 0.466])


def shirt_uv(corners, centers):
    u_values = wrapped_u(corners, centers, 0.16, 0.112)
    v_values = (corners[:, 2] - SHIRT_HEM_Z) / (1.44 - SHIRT_HEM_Z)
    on_sleeve = ((mirrored(centers) - ARMHOLE_POINT) @ ARMHOLE_NORMAL > 0) & (centers[:, 2] > 1.215)
    return numpy.column_stack([numpy.where(on_sleeve, 0.5 / (2 * STRIPE_PERIODS), u_values), v_values])


ARM_FACE_FILTERS = {side: (lambda center, side=side: center.x * side > 0.05 and center.z > 1.18) for side in (-1, 1)}
SHIRT_SEAMS = [
    ((0, 0, 0), (1, 0, 0), lambda center: center.y > 0.0),  # center back: texture wrap
    (tuple(ARMHOLE_POINT), tuple(ARMHOLE_NORMAL), ARM_FACE_FILTERS[1]),
    ((-ARMHOLE_POINT[0], 0, ARMHOLE_POINT[2]), (-ARMHOLE_NORMAL[0], 0, ARMHOLE_NORMAL[2]), ARM_FACE_FILTERS[-1]),
]


def shirt_seams(points):
    """Soft shadow around the sleeves, where they go into the shirt."""
    distance = numpy.linalg.norm(mirrored(points) - SHOULDER, axis=1)
    return 1 - 0.10 * smoothstep(0.085, 0.060, distance)[:, None] * smoothstep(1.38, 1.33, points[:, 2])[:, None] * numpy.ones((1, 3))


def tucked_shirt_seams(points):
    """The same, and a soft shadow where the shirt goes into the shorts."""
    return shirt_seams(points) * (1 - 0.14 * smoothstep(0.952, 0.928, points[:, 2]))[:, None]


for option_id, tucked in (("untucked", False), ("tucked", True)):
    shirt_slot = slot("shirt", option_id)
    seams = list(SHIRT_SEAMS)
    if not tucked:
        seams += [((0, 0, SHIRT_HEM_Z + shift), (0, 0, 1), lambda center: center.z < 0.92) for shift in (0.0165, 0.0195, 0.0225, 0.0255)]
    shirt_mesh = sculpt(f"Torso_{option_id}", shirt_field(tucked), (-0.31, -0.16, 0.84), (0.31, 0.16, 1.47), 0.0058, 6000,
                        seams=seams, occlusion=0.6, color=tucked_shirt_seams if tucked else shirt_seams)
    assign_uv(shirt_mesh, shirt_uv)
    place("Torso", shirt_mesh, "shirt", shirt_slot)


def sleeve_piece_field(points):
    along, forward, outward = arm_coordinates(points)
    sleeve = sleeve_field(points) - sleeve_folds(points)
    hollow = numpy.maximum(numpy.sqrt(forward ** 2 + (outward - SLEEVE_CENTER) ** 2) - 0.0530 + 0.0075 * sleeve_press(along, outward), 0.118 - along)
    return smooth_subtraction(sleeve, hollow, 0.004)


sleeve_mesh = sculpt("SleeveCloth", sleeve_piece_field, (0.08, -0.09, 1.12), (0.34, 0.09, 1.44), 0.0050, 1950,
                     occlusion=0.2)
assign_uv(sleeve_mesh, lambda corners, centers: numpy.column_stack([
    numpy.full(len(corners), 0.5 / (2 * STRIPE_PERIODS)), (corners[:, 2] - SHIRT_HEM_Z) / (1.44 - SHIRT_HEM_Z)]))
place("SleeveCloth", sleeve_mesh, "shirt", body)
place("SleeveCloth", mirrored_mesh(sleeve_mesh), "shirt", body)


# trims hug the shirt slightly outside of it
def collar_field(points):
    band = numpy.abs(neckline_field(points) - 0.0070) - 0.0076
    return smooth_intersection(solid_shirt_field(False)(points) - 0.0046, band, 0.0035)


def on_outside(points):
    return solid_shirt_field(False)(points) > -0.012


place("CollarTrim", sculpt("CollarTrim", collar_field, (-0.10, -0.13, 1.34), (0.10, 0.11, 1.46), 0.0023, 3000, keep=on_outside, occlusion=0.4),
      "shirt_trim", body)


def cuff_field(points):
    along, _, _ = arm_coordinates(points)
    band = numpy.abs(along - (CUFF_DISTANCE - 0.0085)) - 0.0105
    # the sleeve alone (not joined to the torso), so the ring stays whole in every pose
    return smooth_intersection(sleeve_field(points) - 0.0036, band, 0.004)


cuff_mesh = sculpt("SleeveCuff", cuff_field, (0.17, -0.09, 1.14), (0.33, 0.09, 1.31), 0.0040, 900,
                   keep=lambda points: sleeve_field(points) > -0.010, occlusion=0.2)
place("SleeveCuff", cuff_mesh, "shirt_trim", body)
place("SleeveCuff", mirrored_mesh(cuff_mesh), "shirt_trim", body)


# neck and the skin visible inside the V
def neck_field(points):
    neck = capsule_field(points, (0, 0.012, 1.36), (0, 0.004, 1.55), 0.0575, 0.0550)
    chest = numpy.maximum(tube_field(points, TORSO_LEVELS, TORSO_WIDTHS, TORSO_DEPTHS) + 0.0085, points[:, 2] - 1.425)
    shoulders = ellipsoid_field(points, (0, 0.012, 1.365), (0.105, 0.070, 0.055))
    throat = ellipsoid_field(points, (0, -0.0500, 1.447), (0.0115, 0.0135, 0.0150))  # Adam's apple
    neck = smooth_union(neck, throat, 0.014)
    return smooth_union(smooth_union(neck, chest, 0.02), shoulders, 0.02)


def neck_tint(points):
    shadow = smoothstep(1.43, 1.50, points[:, 2])[:, None]
    return 1.0 - shadow * numpy.array([[0.22, 0.38, 0.42]])


place("Neck", sculpt("Neck", lambda points: smooth_intersection(neck_field(points), numpy.maximum(1.33 - points[:, 2], numpy.abs(points[:, 0]) - 0.085), 0.004),
                     (-0.10, -0.12, 1.32), (0.10, 0.10, 1.60), 0.0042, 2200, color=neck_tint, occlusion=0.5), "skin", body)

# crest and number (front, printed on the shirt)
front_shirt = shirt_field(False)
CREST_X, CREST_Z = 0.070, 1.326  # high on the chest


def shield_outline(size):
    outline = []
    for step in range(9):  # curved top edge with two peaks
        ratio = -1 + step / 4
        outline.append((CREST_X + size * ratio, CREST_Z + size * (0.98 + 0.10 * math.cos(ratio * 2 * math.pi) - 0.02)))
    for step in range(1, 12):
        ratio = step / 12
        outline.append((CREST_X + size * math.cos(ratio * math.pi) ** 1 * (1.0 if abs(math.cos(ratio * math.pi)) < 1 else 1.0),
                        CREST_Z - size * 1.25 * math.sin(ratio * math.pi) ** 0.8 + size * 0.15))
    return outline


place("CollarCrest", decal("CollarCrest", flat_polygon(shield_outline(0.0235)), front_shirt, 0.0016), "crest", body)
place("CollarCrestField", decal("CollarCrestField", flat_polygon(shield_outline(0.0190)), front_shirt, 0.0024), "crest_detail", body)
star_outline = []
for point_index in range(10):
    star_radius = 0.0105 if point_index % 2 == 0 else 0.0045
    star_angle = math.pi / 2 + point_index * math.pi / 5
    star_outline.append((CREST_X + star_radius * math.cos(star_angle), CREST_Z + 0.001 + star_radius * math.sin(star_angle)))
place("CollarCrestStar", decal("CollarCrestStar", flat_polygon(star_outline), front_shirt, 0.0031), "crest", body)


def number_panel(name, field, center, size, on_back=False, offset=0.0016, columns=10, rows=8):
    """Thin plane hugging the cloth with 0..1 UVs; the game draws the player's shirt number on it (material "number")."""
    u_values, v_values = numpy.meshgrid(numpy.linspace(0, 1, columns), numpy.linspace(0, 1, rows))
    u_values, v_values = u_values.ravel(), v_values.ravel()
    side = -1 if on_back else 1  # read from behind, the text runs towards the character's right
    x_values = center[0] + side * (u_values - 0.5) * size[0]
    z_values = center[1] + (v_values - 0.5) * size[1]
    y_values = front_surface_y(field, x_values, z_values, 0.3, -0.1) if on_back else front_surface_y(field, x_values, z_values)
    points = numpy.column_stack([x_values, y_values, z_values])
    normals = field_normals(field, points)
    mesh = raw_mesh(name, points + normals * offset, grid_topology(rows, columns, closed=False), None, normals)
    layer = mesh.uv_layers.new(name="UVMap")
    for loop in mesh.loops:
        layer.data[loop.index].uv = (u_values[loop.vertex_index], v_values[loop.vertex_index])
    return mesh


NUMBER_ASPECT = 1.2  # width / height of every panel (and of the game's canvas)
for option_id, tucked in (("untucked", False), ("tucked", True)):
    # one set per shirt option: the folds under the number are different
    printed_shirt = shirt_field(tucked)
    place("CollarNumberFront", number_panel(f"CollarNumberFront_{option_id}", printed_shirt, (-0.070, 1.327), (0.058 * NUMBER_ASPECT, 0.058)),
          "number", slot("shirt", option_id))
    place("CollarNumberBack", number_panel(f"CollarNumberBack_{option_id}", printed_shirt, (0.0, 1.205), (0.180 * NUMBER_ASPECT, 0.180), True, 0.0030, 26, 22),
          "number", slot("shirt", option_id))

# ---------------------------------------------------------------------- shorts
SHORTS_HEM_Z = 0.592


def leg_center_x(z_values):
    return LEG_X + 0.010 * smoothstep(0.76, SHORTS_HEM_Z, z_values)


# One smooth outline from the waist to the hem. The thighs carry it below the hips and the pelvis sinks in between them,
# so there is no step around the hips where one shape ends and the other begins.
SHORTS_LEVELS = (SHORTS_HEM_Z, 0.645, 0.700, 0.760, 0.820, 0.880, 0.940)
SHORTS_WIDTHS = (0.2035, 0.1945, 0.1850, 0.1745, 0.1630, 0.1500, 0.1360)
THIGH_DEPTH_LEVELS = (SHORTS_HEM_Z, 0.700, 0.740, 0.780, 0.820, 0.860)
THIGH_DEPTHS = (0.1070, 0.1060, 0.1050, 0.1010, 0.0920, 0.0760)
PELVIS_LEVELS = (0.690, 0.720, 0.760, 0.800, 0.840, 0.880, 0.940)
PELVIS_WIDTHS = (0.0900, 0.1250, 0.1520, 0.1630, 0.1610, 0.1565, 0.1510)
PELVIS_DEPTHS = (0.0640, 0.0840, 0.1010, 0.1080, 0.1095, 0.1095, 0.1060)
CROTCH_Z = 0.728
# room for the thigh, which is closer to the inner side
HOLLOW_INNER_X, HOLLOW_OUTER_X, HOLLOW_Y = 0.080, 0.077, 0.087


def shorts_folds(points):
    folded = mirrored(points)
    folds = ridge(folded, (0.012, -0.100, 0.762), (0.118, -0.095, 0.655), 0.012, 0.0026)
    folds += ridge(folded, (0.055, -0.108, 0.780), (0.062, -0.110, 0.640), 0.013, 0.0024)
    folds += ridge(folded, (0.020, 0.105, 0.760), (0.110, 0.105, 0.680), 0.017, 0.0036)
    angle = numpy.arctan2(folded[:, 0] - leg_center_x(points[:, 2]), -points[:, 1])
    folds += 0.0032 * numpy.sin(angle * 5 + numpy.sign(points[:, 0]) * 0.9) * smoothstep(0.73, 0.60, points[:, 2])
    return folds


def solid_shorts_field(points):
    folded, z_values = mirrored(points), points[:, 2]
    pelvis = tube_field(points, PELVIS_LEVELS, PELVIS_WIDTHS, PELVIS_DEPTHS, 2.3)
    pelvis = smooth_intersection(pelvis, CROTCH_Z - z_values, 0.04)
    center_x = leg_center_x(z_values)
    leg_x = folded[:, 0] - center_x
    # the inner side reaches the center line, so the legs meet in a narrow V instead of a square gap
    radius_x = numpy.where(leg_x < 0, center_x + 0.004 - 0.018 * smoothstep(0.76, SHORTS_HEM_Z, z_values),
                           smooth_profile(SHORTS_LEVELS, SHORTS_WIDTHS, z_values) - center_x)
    radius_y = smooth_profile(THIGH_DEPTH_LEVELS, THIGH_DEPTHS, z_values)
    scaled = numpy.sqrt((leg_x / radius_x) ** 2 + (points[:, 1] / radius_y) ** 2)
    leg = smooth_intersection((scaled - 1) * 0.085, z_values - 0.87, 0.03)
    # the inner seams of the two legs meet at the center line without merging below the crotch
    leg = smooth_intersection(leg, 0.0015 - folded[:, 0], 0.004)
    # a wide blend between the legs; at the sides it would only make the hips bulge
    return smooth_union(pelvis, leg, 0.018 + 0.034 * smoothstep(0.125, 0.060, folded[:, 0])) - shorts_folds(points)


def shorts_field(points):
    folded = mirrored(points)
    shorts = smooth_intersection(solid_shorts_field(points), SHORTS_HEM_Z - points[:, 2], 0.006)
    leg_x = folded[:, 0] - leg_center_x(points[:, 2])
    hollow_x = numpy.where(leg_x < 0, HOLLOW_INNER_X, HOLLOW_OUTER_X)
    hollow = numpy.maximum((numpy.sqrt((leg_x / hollow_x) ** 2 + (points[:, 1] / HOLLOW_Y) ** 2) - 1) * HOLLOW_OUTER_X, points[:, 2] - 0.645)
    return smooth_subtraction(shorts, hollow, 0.004)


def shorts_shadow(points):
    """Shadow of the untucked shirt hem on the shorts and between the legs."""
    under_shirt = smoothstep(0.80, 0.862, points[:, 2])[:, None]
    return 1.0 - 0.25 * under_shirt


def shorts_uv(corners, centers):
    """Stripes around the body. The inner sides of the legs belong to the center stripe: seen from the middle of the
    body, all the others would be squeezed there."""
    def flattened(points):
        inner = smoothstep(0.095, 0.060, numpy.abs(points[:, 0]))
        side = numpy.where(centers[:, 1] > 0, 1.0, -1.0)
        depth = points[:, 1] * (1 - inner) + side * numpy.maximum(numpy.abs(points[:, 1]), 0.100) * inner
        return numpy.column_stack([points[:, 0], depth])
    return numpy.column_stack([wrapped_u(flattened(corners), flattened(centers), 0.19, 0.11), (corners[:, 2] - SHORTS_HEM_Z) / 0.33])


def straight_shorts_field(points):
    """The front and the back of the shorts as if they went straight down between the legs."""
    lifted = points.copy()
    lifted[:, 2] = numpy.maximum(points[:, 2], 0.80)
    return tube_field(lifted, PELVIS_LEVELS, PELVIS_WIDTHS, PELVIS_DEPTHS, 2.3)


def crotch_calm(points):
    """Where the cloth turns under the body: it would be a dark patch between the legs."""
    around = numpy.exp(-(points[:, 0] / 0.055) ** 4 - ((points[:, 2] - 0.740) / 0.035) ** 4)
    return 0.6 * around * smoothstep(0.035, 0.075, numpy.abs(points[:, 1]))


shorts_mesh = sculpt("ShortsWaist", lambda points: smooth_intersection(shorts_field(points), points[:, 2] - 0.915, 0.006),
                     (-0.23, -0.15, 0.57), (0.23, 0.15, 0.94), 0.0055, 5000,
                     seams=[((0, 0, 0), (1, 0, 0), lambda center: center.y > 0)], color=shorts_shadow, occlusion=0.5, calm=(straight_shorts_field, crotch_calm))
assign_uv(shorts_mesh, shorts_uv)
place("ShortsWaist", shorts_mesh, "shorts", body)


def on_shorts(origins, directions, offset):
    """Where rays from inside a leg come out of the cloth (plus an offset): exact, so the trims have clean edges."""
    near, far = numpy.zeros(len(origins)), numpy.full(len(origins), 0.16)
    for _ in range(26):
        middle = (near + far) / 2
        inside = solid_shorts_field(origins + directions * middle[:, None]) < offset
        near, far = numpy.where(inside, middle, near), numpy.where(inside, far, middle)
    return origins + directions * near[:, None]


# profile of the hem band from the top edge to the bottom: height over the hem, distance from the cloth
HEM_PROFILE = ((0.0200, -0.0015), (0.0194, 0.0012), (0.0175, 0.0024), (0.0090, 0.0026), (0.0010, 0.0024), (-0.0018, 0.0010),
               (-0.0030, -0.0025))
HEM_LINING = ((-0.0024, 0.0006), (0.0010, -0.0010), (0.0120, -0.0010), (0.0140, 0.0010))  # the same for the inside: distance from the hollow
HEM_SEGMENTS = 60
hem_angles = 2 * math.pi * numpy.arange(HEM_SEGMENTS) / HEM_SEGMENTS
hem_directions = numpy.column_stack([numpy.sin(hem_angles), -numpy.cos(hem_angles), numpy.zeros(HEM_SEGMENTS)])
# profile of the side stripe from the front to the back edge: distance from its middle, distance from the cloth
SIDE_PROFILE = ((-0.0092, -0.0015), (-0.0086, 0.0010), (-0.0070, 0.0018), (0.0, 0.0019), (0.0070, 0.0018), (0.0086, 0.0010), (0.0092, -0.0015))
side_levels = numpy.linspace(SHORTS_HEM_Z + 0.004, 0.885, 34)  # it ends under the waistband
hem_parts, side_parts = [], []
for side in (1, -1):
    hem_rings = [on_shorts(numpy.tile([side * leg_center_x(SHORTS_HEM_Z), 0.0, SHORTS_HEM_Z + height], (HEM_SEGMENTS, 1)), hem_directions, offset)
                 for height, offset in HEM_PROFILE]
    hollow_x = numpy.where(hem_directions[:, 0] * side < 0, HOLLOW_INNER_X, HOLLOW_OUTER_X)
    hollow_ring = hem_directions / numpy.sqrt((hem_directions[:, 0] / hollow_x) ** 2 + (hem_directions[:, 1] / HOLLOW_Y) ** 2)[:, None]
    hem_rings += [hollow_ring + hem_directions * offset + [side * leg_center_x(SHORTS_HEM_Z + height), 0.0, SHORTS_HEM_Z + height]
                  for height, offset in HEM_LINING]
    hem_faces = grid_topology(len(hem_rings), HEM_SEGMENTS)
    hem_parts.append((numpy.concatenate(hem_rings), [face[::-1] for face in hem_faces]))
    side_columns = [on_shorts(numpy.column_stack([side * leg_center_x(side_levels), numpy.full(len(side_levels), 0.004 + shift), side_levels]),
                              numpy.tile([side, 0.0, 0.0], (len(side_levels), 1)), offset) for shift, offset in SIDE_PROFILE]
    side_faces = grid_topology(len(SIDE_PROFILE), len(side_levels), closed=False)
    side_parts.append((numpy.concatenate(side_columns), side_faces if side < 0 else [face[::-1] for face in side_faces]))
place("ShortsTrim", raw_mesh("ShortsTrim", *merge_parts(hem_parts)), "shorts_trim", body)
place("ShortsTrimSide", raw_mesh("ShortsTrimSide", *merge_parts(side_parts)), "shorts_trim", body)
place("ShortsNumber", number_panel("ShortsNumber", shorts_field, (-0.132, 0.655), (0.058 * NUMBER_ASPECT, 0.058)), "number", body)
# elastic waistband of the shorts, over the tucked shirt: same cloth and stripes as the shorts
def elastic_relief(angles, z):
    """Fine gathers of the elastic between two flat stitched edges."""
    elastic = float(smoothstep(0.8775, 0.8830, z) * smoothstep(0.9215, 0.9160, z))
    return elastic * (0.0012 * numpy.sin(angles * 30) - 0.0006)


# the lower edge lies almost flat on the shorts: a high one would look like a second fold around the hips. The upper edge
# closes in on the waist, so the shirt goes into the shorts without a step.
waistband_rings = [(z, 0.1570 + extra, 0.1110 + extra, 0, 0) for z, extra in (
    (0.8690, -0.0020), (0.8692, 0.0022), (0.8706, 0.0036), (0.8740, 0.0046), (0.8775, 0.0046), (0.8830, 0.0053), (0.8920, 0.0050), (0.9010, 0.0040),
    (0.9100, 0.0024), (0.9160, 0.0011), (0.9200, -0.0008), (0.9235, 0.0001), (0.9270, -0.0014), (0.9280, -0.0040), (0.9240, -0.0200))]
waistband_vertices, waistband_faces = surface_of_revolution("ShortsWaistBand", waistband_rings, 120, elastic_relief)
# from an ellipse to the squarer outline of the shorts under it
waistband_angles = 2 * math.pi * numpy.arange(120) / 120
waistband_squareness = (numpy.abs(numpy.sin(waistband_angles)) ** 2.3 + numpy.abs(numpy.cos(waistband_angles)) ** 2.3) ** (-1 / 2.3)
waistband_vertices[:, :2] *= numpy.tile(waistband_squareness, len(waistband_rings))[:, None]
waistband_heights = waistband_vertices[:, 2]
waistband_shade = 1 - 0.22 * numpy.exp(-((waistband_heights - 0.8775) / 0.0020) ** 2) - 0.40 * numpy.exp(-((waistband_heights - 0.9200) / 0.0016) ** 2)
waistband_shade -= 0.15 * (waistband_heights < 0.8700)
waistband_mesh = raw_mesh("ShortsWaistBand", waistband_vertices, waistband_faces, numpy.outer(waistband_shade, [1, 1, 1]))
assign_uv(waistband_mesh, shorts_uv)
place("ShortsWaistBand", waistband_mesh, "shorts", slot("shirt", "tucked"))

# ------------------------------------------------------------------------ legs
# Footballer legs: a full calf high on the shin, a narrow ankle and a knee a little thinner than the thigh.
LEG_LEVELS = (0.06, 0.12, 0.16, 0.20, 0.25, 0.30, 0.345, 0.385, 0.43, 0.475, 0.525, 0.575, 0.64, 0.72, 0.82)
LEG_WIDTHS = (0.0365, 0.0375, 0.0390, 0.0445, 0.0540, 0.0630, 0.0680, 0.0690, 0.0655, 0.0605, 0.0595, 0.0640, 0.0690, 0.0690, 0.0660)
LEG_DEPTHS = (0.0400, 0.0400, 0.0415, 0.0465, 0.0550, 0.0635, 0.0690, 0.0705, 0.0670, 0.0610, 0.0600, 0.0650, 0.0710, 0.0710, 0.0680)
LEG_CENTERS_Y = (0.010, 0.010, 0.011, 0.0135, 0.0175, 0.0215, 0.0235, 0.0225, 0.0175, 0.0085, 0.002, 0.000, 0.000, 0.000, 0.000)

# Muscles and bones on top of those rings: angle around the leg (0 = front, positive = outer side), height,
# size around (radians), size along, relief.
LEG_MUSCLES = (
    (-2.10, 0.355, 0.62, 0.062, 0.0070),  # inner head of the calf: lower and fuller
    (2.15, 0.388, 0.58, 0.052, 0.0048),  # outer head of the calf
    (0.0, 0.528, 0.52, 0.026, 0.0062),  # kneecap
    (0.0, 0.468, 0.40, 0.018, 0.0016),  # where its tendon meets the shin
    (-0.85, 0.592, 0.45, 0.034, 0.0030),  # drop of the thigh over the inner side of the knee
    (0.90, 0.612, 0.45, 0.036, 0.0020),
)
LEG_HOLLOWS = (
    (math.pi, 0.345, 0.24, 0.060, -0.0024),  # between the two heads of the calf
    (math.pi, 0.505, 0.50, 0.030, -0.0030),  # behind the knee
    (-0.80, 0.512, 0.28, 0.020, -0.0016),  # beside the kneecap
    (0.80, 0.512, 0.28, 0.020, -0.0016),
)


def leg_ring(z, inflate=0.0):
    inflate = inflate - 0.012 * float(smoothstep(0.115, 0.085, z))  # the foot end stays inside the boot
    return (z, smooth_profile(LEG_LEVELS, LEG_WIDTHS, numpy.array([z]))[0] + inflate,
            smooth_profile(LEG_LEVELS, LEG_DEPTHS, numpy.array([z]))[0] + inflate, 0.0,
            smooth_profile(LEG_LEVELS, LEG_CENTERS_Y, numpy.array([z]))[0])


def wrap_angle(angles):
    return numpy.arctan2(numpy.sin(angles), numpy.cos(angles))


def leg_relief(angles, z, features=LEG_MUSCLES):
    """Relief of the left leg. Cloth and guards only follow the muscles (the default): they pass over the hollows."""
    return sum(height * numpy.exp(-(wrap_angle(angles - angle) / around) ** 2 - ((z - level) / along) ** 2)
               for angle, level, around, along, height in features)


LEG_SEGMENTS = 36
# only what can be seen: every sock covers the ankle and the shorts are solid above 0.645 (a longer thigh would come out
# at the hip when it is raised). The rings are close together where the knee bends.
leg_levels = numpy.concatenate([numpy.linspace(0.20, 0.44, 13), numpy.linspace(0.455, 0.575, 16), [0.590, 0.605, 0.640, 0.670]])
leg_vertices, leg_faces = surface_of_revolution("LegSkin", [leg_ring(z) for z in leg_levels], LEG_SEGMENTS,
                                                lambda angles, z: leg_relief(angles, z, LEG_MUSCLES + LEG_HOLLOWS))
leg_angles = 2 * math.pi * numpy.arange(LEG_SEGMENTS) / LEG_SEGMENTS
hollow_depth = numpy.concatenate([leg_relief(leg_angles, z, LEG_HOLLOWS) for z in leg_levels])
leg_shadow = (1 - 0.45 * smoothstep(0.560, 0.605, leg_vertices[:, 2])) * (1 + 40 * hollow_depth)
knee_blush = 0.5 * numpy.exp(-((leg_vertices[:, 2] - 0.522) / 0.03) ** 2) * (leg_vertices[:, 1] < 0)
leg_colors = leg_shadow[:, None] * (1 - knee_blush[:, None] * numpy.array([[0.03, 0.22, 0.28]]))
leg_mesh = raw_mesh("LegSkin", leg_vertices, leg_faces, leg_colors)
place("LegSkin", leg_mesh, "skin", body, (LEG_X, 0, 0))
place("LegSkin", mirrored_mesh(leg_mesh), "skin", body, (-LEG_X, 0, 0))


# ------------------------------------------------------------- socks and guards
def guard_relief(angles, z, height):
    """Rounded shin pad outline on the front of the leg."""
    across = 1 - smoothstep(0.78, 0.98, numpy.abs(wrap_angle(angles)))
    along = float(smoothstep(0.185, 0.200, z) * (1 - smoothstep(0.375, 0.392, z)))
    return height * across * along


SOCK_SEGMENTS = 48  # the fine ribs are drawn by the renderers from the angle around the leg
# option: top of the sock, colored bands (low, high)
SOCK_STYLES = {
    "ankle": (0.240, ((0.208, 0.240),)),
    "shin": (0.475, ((0.440, 0.475), (0.345, 0.385), (0.215, 0.255))),
    "knee": (0.545, ((0.508, 0.545), (0.415, 0.455), (0.285, 0.325))),
}
CUFF_HEIGHT = {"ankle": 0.032, "shin": 0.050, "knee": 0.054}
for option_id, (sock_top, bands) in SOCK_STYLES.items():
    sock_slot = slot("socks", option_id)
    cuff_bottom = sock_top - CUFF_HEIGHT[option_id]
    levels = {0.075, 0.10, 0.125, 0.150, cuff_bottom - 0.0015, cuff_bottom + 0.0025, sock_top - 0.004}
    levels |= {edge for band in bands for edge in band}
    if option_id != "ankle":
        levels |= {0.183, 0.192, 0.201, 0.374, 0.383, 0.393}
    # rings in between, so the calf stays round
    levels |= {level for level in numpy.arange(0.165, sock_top, 0.023) if min(abs(level - other) for other in levels) > 0.010}
    if sock_top > KNEE_Z:  # and more of them where the knee bends
        levels |= {level for level in numpy.arange(0.475, sock_top, 0.0085) if min(abs(level - other) for other in levels) > 0.004}
    levels = sorted(level for level in levels if level <= sock_top)
    levels = [level for index, level in enumerate(levels) if index == 0 or level - levels[index - 1] > 0.0012]

    def sock_relief(angles, z):
        cuff = 0.0042 * float(smoothstep(cuff_bottom - 0.002, cuff_bottom + 0.003, z))
        guard = guard_relief(angles, z, 0.0085)
        if option_id == "ankle":  # the bare guard disappears into the cuff
            guard = guard_relief(angles, max(z, 0.21), 0.0085) * float(smoothstep(0.196, 0.212, z))
        wrinkle = 0.0016 * numpy.sin(z * 260 + 0.8 * numpy.sin(angles)) * float(smoothstep(0.165, 0.12, z))
        return leg_relief(angles, z) + cuff + guard + wrinkle

    rings = [leg_ring(z, 0.0045) for z in levels]
    rings.append(leg_ring(sock_top, 0.0030))
    rings.append(leg_ring(sock_top - 0.001, -0.004))
    sock_vertices, sock_faces = surface_of_revolution("Sock", rings, SOCK_SEGMENTS, sock_relief)
    face_heights = numpy.array([sock_vertices[face][:, 2].mean() for face in sock_faces])
    in_band = numpy.zeros(len(sock_faces), dtype=bool)
    for low, high in bands:
        in_band |= (face_heights > low) & (face_heights < high + 0.001)
    whole_sock = raw_mesh("SockWhole", sock_vertices, sock_faces)
    sock_normals = numpy.array([vertex.normal for vertex in whole_sock.vertices])
    cuff_shade = 1 - 0.35 * numpy.exp(-((sock_vertices[:, 2] - cuff_bottom + 0.003) / 0.004) ** 2)
    sock_colors = numpy.outer(cuff_shade, [1, 1, 1])
    bpy.data.meshes.remove(whole_sock)
    # the long sock covers the knee and bends with it (build_rig.py); the others are rigid on the shin
    sock_name = "SockOverKnee" if sock_top > KNEE_Z else "Sock"
    for part_name, material_name, selection in ((sock_name, "sock", ~in_band), (f"{sock_name}Band", "sock_band", in_band)):
        chosen_faces = numpy.array(sock_faces)[selection]
        used, inverse = numpy.unique(chosen_faces, return_inverse=True)
        part_mesh = raw_mesh(f"{part_name}_{option_id}", sock_vertices[used], inverse.reshape(chosen_faces.shape), sock_colors[used], sock_normals[used])
        place(part_name, part_mesh, material_name, sock_slot, (LEG_X, 0, 0))
        if sock_top > KNEE_Z:
            place(part_name, mirrored_mesh(part_mesh), material_name, sock_slot, (-LEG_X, 0, 0))
        else:
            place(part_name, part_mesh, material_name, sock_slot, (-LEG_X, 0, 0), scale=(-1, 1, 1))

# Shin guard: a thin curved plate that follows the shin, held only by the sock. It belongs to the ankle sock: the longer
# socks cover it, so there the bulge of the sock is enough and nothing can show through.
GUARD_CENTER_Z, GUARD_HALF_HEIGHT, GUARD_HALF_ANGLE, GUARD_THICKNESS = 0.297, 0.095, 0.76, 0.0044
GUARD_SEGMENTS = 36
# rings from the center to the edge: size, thickness (the last ones turn the edge round, down into the skin)
GUARD_RINGS = ((0.45, 1.0), (0.85, 1.0), (0.93, 0.93), (0.975, 0.68), (0.995, 0.34), (1.0, -0.30))


def guard_point(across, along, thickness):
    """Point of the plate: across and along go from -1 to 1."""
    angle, z = GUARD_HALF_ANGLE * across, GUARD_CENTER_Z + GUARD_HALF_HEIGHT * along
    ridge_height = 0.0010 * math.exp(-(across / 0.30) ** 2)  # soft edge of the shin bone
    _, radius_x, radius_y, _, center_y = leg_ring(z, (GUARD_THICKNESS + ridge_height) * thickness + float(leg_relief(angle, z)))
    return radius_x * math.sin(angle), center_y - radius_y * math.cos(angle), z


guard_vertices, guard_faces = [guard_point(0, 0, 1)], []
for ring_index, (size, thickness) in enumerate(GUARD_RINGS):
    for segment in range(GUARD_SEGMENTS):
        turn = 2 * math.pi * segment / GUARD_SEGMENTS
        # superellipse: a rectangle with very round corners
        across, along = (math.copysign(abs(value) ** exponent, value) for value, exponent in ((math.cos(turn), 0.62), (math.sin(turn), 0.50)))
        guard_vertices.append(guard_point(across * size, along * size, thickness))
        current, following = 1 + ring_index * GUARD_SEGMENTS + segment, 1 + ring_index * GUARD_SEGMENTS + (segment + 1) % GUARD_SEGMENTS
        guard_faces.append((0, current, following) if ring_index == 0
                           else (current - GUARD_SEGMENTS, current, following, following - GUARD_SEGMENTS))
guard_mesh = raw_mesh("ShinGuard", guard_vertices, guard_faces)
for side in (-1, 1):
    place("ShinGuard", guard_mesh, "guard", slot("socks", "ankle"), (side * LEG_X, 0, 0), scale=(side, 1, 1))

# ----------------------------------------------------------------------- boots
# Built around the origin for the left foot (toe towards -Y, outer side +X); the right one is a mirrored instance.
FOOT_YAW = math.radians(11)
BOOT_SCALE = 1.10


def sole_lift(points):
    return 0.016 * numpy.clip((-points[:, 1] - 0.115) / 0.10, 0, 1.4) ** 2 + 0.004 * smoothstep(-0.10, 0.02, points[:, 1])


def footprint_field(points, width):
    flat = points.copy()
    flat[:, 2] = 0
    flat[:, 0] -= 0.006 * numpy.sin(numpy.clip((0.05 - points[:, 1]) / 0.25, 0, 1) * math.pi) - 0.002
    return capsule_field(flat, (0, 0.034, 0), (-0.003, -0.150, 0), 0.0430 * width, 0.0560 * width)


def build_boot(option_id, width, toe_height, collar_height, high_collar, bow, panel_style):
    boot_slot = slot("boots", option_id)

    def boot_shape(points):
        stretched = points.copy()
        stretched[:, 0] /= width
        stretched[:, 2] -= sole_lift(points)
        toe = ellipsoid_field(stretched, (-0.002, -0.128, 0.034), (0.0570, 0.0830, toe_height))
        instep = capsule_field(stretched, (-0.001, -0.105, 0.040), (0, 0.000, 0.098), 0.0420, 0.0440)
        heel = capsule_field(stretched, (0, 0.032, 0.045), (0, 0.022, 0.130), 0.0425, 0.0415)
        shape = smooth_union(smooth_union(toe, instep, 0.040), heel, 0.035)
        base = smooth_intersection(footprint_field(stretched, 1.0) - 0.0015, stretched[:, 2] - 0.058, 0.03)
        shape = smooth_union(shape, base, 0.026)
        bowed = points[:, 1] - 9.0 * points[:, 0] ** 2
        ridges = 0.0012 * numpy.cos(bowed * 2 * math.pi / 0.0190)
        ridges *= smoothstep(-0.112, -0.130, bowed) * smoothstep(-0.205, -0.190, bowed) * smoothstep(0.030, 0.05, points[:, 2])
        return shape - ridges

    def collar_cut(points):
        if high_collar:
            return points[:, 2] - 0.150
        return points[:, 2] - (collar_height + 9.0 * (points[:, 1] - 0.018) ** 2)

    def ankle_hole(points):
        return capsule_field(points, (0, 0.012, 0.085), (0, 0.010, 0.25), 0.0385, 0.0425)

    def upper_field(points, inflate=0.0):
        upper = smooth_intersection(boot_shape(points) - inflate, 0.030 - (points[:, 2] - sole_lift(points)), 0.004)
        upper = smooth_intersection(upper, collar_cut(points), 0.008)
        return smooth_subtraction(upper, ankle_hole(points), 0.007)

    def upper_shade(points):
        return 1 - 0.35 * smoothstep(0.050, 0.034, points[:, 2] - sole_lift(points))[:, None]

    bounds = ((-0.08, -0.235, 0.0), (0.08, 0.10, 0.20))
    parts = [("Boot", "boot", sculpt(f"Boot_{option_id}", upper_field, *bounds, 0.0034, 4200, color=upper_shade, occlusion=0.6))]

    def panel(part_name, material_name, region, inflate, triangles, voxel=0.0036):
        def field(points):
            return smooth_intersection(upper_field(points, inflate), region(points), 0.0035)
        mesh = sculpt(f"{part_name}_{option_id}", field, *bounds, voxel, triangles, occlusion=0.3,
                      keep=lambda points: (boot_shape(points) > -0.004) & (ankle_hole(points) > -0.002))
        parts.append((part_name, material_name, mesh))

    def eyestay_region(points):
        lower_end = 0.0285 + 0.10 * numpy.clip(points[:, 1] + 0.10, 0, 0.1)
        rounded = numpy.sqrt(numpy.clip(-0.092 - points[:, 1], 0, None) ** 2 + points[:, 0] ** 2) - lower_end
        return numpy.maximum(numpy.maximum(rounded, points[:, 1] - 0.012), 0.055 - points[:, 2])

    def heel_region(points):
        return numpy.maximum(0.016 - points[:, 1] + 0.42 * (points[:, 2] - 0.03), points[:, 2] - 0.150)

    def swoop_region(points):
        """Diagonal band on both sides of the midfoot."""
        center = -0.040 - 0.95 * (points[:, 2] - 0.05)
        return numpy.maximum(numpy.abs(points[:, 1] - center) - 0.0125, 0.030 - numpy.abs(points[:, 0]))

    def toe_region(points):
        return points[:, 1] + 0.125 + 0.6 * numpy.maximum(0, points[:, 2] - 0.05)

    if panel_style == "classic":
        panel("BootTongueBase", "boot_accent", eyestay_region, 0.0022, 900)
        panel("BootHeel", "boot_accent", heel_region, 0.0022, 800)
        panel("BootStripe", "boot_accent", swoop_region, 0.0018, 700)
    elif panel_style == "speed":
        panel("BootStripe", "boot_accent", swoop_region, 0.0020, 800)
        panel("BootStripeRear", "boot_accent", lambda points: swoop_region(points - numpy.array([0, 0.034, 0])), 0.0020, 700)
        panel("BootHeel", "boot_accent", lambda points: heel_region(points) + 0.012, 0.0022, 600)
    else:
        panel("BootStripe", "boot_accent", toe_region, 0.0022, 900)
        panel("BootHeel", "boot_accent", heel_region, 0.0022, 800)

    def sole_field(points):
        lifted = points[:, 2] - sole_lift(points)
        arch = 0.0035 * numpy.exp(-((points[:, 1] + 0.045) / 0.03) ** 2)
        return smooth_intersection(footprint_field(points, width) - 0.0035 + arch, numpy.abs(lifted - 0.0250) - 0.0085, 0.008)

    parts.append(("BootSole", "boot_sole", sculpt(f"BootSole_{option_id}", sole_field, *bounds, 0.0050, 1100, occlusion=0.3)))

    # studs: a round base on the sole, then the shape of each model with a light tip
    studs, stud_tips = [], []
    for stud_x, stud_y in ((0.034, -0.165), (-0.034, -0.168), (0.040, -0.115), (-0.040, -0.115), (0.0, -0.190), (0.027, 0.005), (-0.027, 0.005), (0.026, 0.050), (-0.026, 0.050)):
        lift = float(sole_lift(numpy.array([[0, stud_y, 0]]))[0])
        center = numpy.array([stud_x * width, stud_y, lift * 0.8])

        def stud_part(heights, radii, sides, squash=(1.0, 1.0), turn=0.0):
            angles = 2 * math.pi * (numpy.arange(sides) + 0.5) / sides
            ring = numpy.column_stack([numpy.cos(angles) * squash[0], numpy.sin(angles) * squash[1]])
            ring = ring @ numpy.array([[math.cos(turn), math.sin(turn)], [-math.sin(turn), math.cos(turn)]])
            vertices = numpy.concatenate([center + numpy.column_stack([ring * radius, numpy.full(sides, height)]) for height, radius in zip(heights, radii)])
            faces = [face[::-1] for face in grid_topology(len(heights), sides)]
            faces.append([(len(heights) - 1) * sides + index for index in range(sides)][::-1])
            return vertices, faces

        if panel_style == "speed":  # blades that follow the edge of the sole
            turn = 0.30 * numpy.sign(stud_x) * (1 if stud_y < -0.05 else -1)
            studs.append(stud_part((0.021, 0.0150, 0.0140), (0.0150, 0.0150, 0.0135), 10, (0.72, 1.0), turn))
            studs.append(stud_part((0.0145, 0.0060), (0.0138, 0.0112), 10, (0.42, 1.0), turn))
            stud_tips.append(stud_part((0.0062, 0.0015, 0.0005), (0.0113, 0.0098, 0.0080), 10, (0.42, 1.0), turn))
        else:
            sides = 6 if panel_style == "high" else 12  # hexagonal or conical
            studs.append(stud_part((0.021, 0.0150, 0.0138), (0.0135, 0.0135, 0.0120), 12))
            studs.append(stud_part((0.0142, 0.0065), (0.0102, 0.0080), sides))
            stud_tips.append(stud_part((0.0067, 0.0016, 0.0005), (0.0081, 0.0070, 0.0052), sides))
    parts.append(("BootStud", "boot", raw_mesh(f"BootStud_{option_id}", *merge_parts(studs))))
    parts.append(("BootStudTip", "boot_sole", raw_mesh(f"BootStudTip_{option_id}", *merge_parts(stud_tips))))

    # stitching: separate little threads sewn on the leather
    stitches = []

    def sew(guide, push, spacing=0.0062, length=0.0040, radius=0.00085):
        guide = numpy.asarray(guide, dtype=float)
        guide = project_to_surface(boot_shape, guide, iterations=6)
        lengths = numpy.concatenate([[0], numpy.cumsum(numpy.linalg.norm(numpy.diff(guide, axis=0), axis=1))])
        for start in numpy.arange(spacing / 2, lengths[-1] - length, spacing):
            stations = start + length * numpy.array([0.0, 0.5, 1.0])
            points = numpy.column_stack([numpy.interp(stations, lengths, guide[:, axis]) for axis in range(3)])
            points = project_to_surface(boot_shape, points, iterations=3)
            if (collar_cut(points) > -0.002).any() or (points[:, 2] - sole_lift(points) < 0.036).any():
                continue
            normals = field_normals(boot_shape, points)
            stitches.append(swept_strand(points + normals * (push + numpy.array([[-0.0004], [0.0006], [-0.0004]])), [radius * 0.6, radius, radius * 0.6], 4,
                                         reference=normals)[:2])

    def height_line(y_of_height, side, low=0.036, high=0.150, count=40):
        heights = numpy.linspace(low, high, count)
        return numpy.column_stack([numpy.full(count, side * 0.045), [y_of_height(height) for height in heights], heights])

    heel_edge = 0.028 if panel_style == "speed" else 0.016  # where the heel panel starts
    for side in (-1, 1):
        # two rows beside the heel panel
        for shift in (-0.0045, 0.0050):
            sew(height_line(lambda height: heel_edge + 0.42 * (height - 0.03) + shift, side), 0.0022 if shift > 0 else 0.0)
        # beside the lace area
        stay_y = numpy.linspace(-0.100, 0.004, 40)
        sew(numpy.column_stack([side * (0.0285 + 0.10 * numpy.clip(stay_y + 0.10, 0, 0.1) + 0.0040), stay_y, numpy.linspace(0.085, 0.125, 40)]), 0.0)
        # along the sole
        edge_y = numpy.linspace(-0.165, 0.060, 80)
        sew(numpy.column_stack([numpy.full(80, side * 0.060), edge_y, 0.0405 + sole_lift(numpy.column_stack([edge_y * 0, edge_y, edge_y * 0]))]), 0.0, spacing=0.0075, length=0.0046)
    # across the toes
    toe_angles = numpy.linspace(-1.35, 1.35, 50)
    toe_line = -0.1165 if panel_style != "high" else -0.1205
    sew(numpy.column_stack([0.060 * numpy.sin(toe_angles), numpy.full(50, toe_line) + 9.0 * (0.060 * numpy.sin(toe_angles)) ** 2 * 0.35, 0.040 + 0.055 * numpy.cos(toe_angles)]), 0.0)
    parts.append(("BootStitch", "boot_lace", raw_mesh(f"BootStitch_{option_id}", *merge_parts(stitches))))

    # heel tab: a folded ribbon to pull the boot on
    tab_base = 0.166 if high_collar else collar_height + 9.0 * (0.055 - 0.018) ** 2 - 0.006
    tab_back = 0.0625 if high_collar else float(project_to_surface(boot_shape, numpy.array([[0.0, 0.080, tab_base - 0.012]]), iterations=8)[0][1])
    tab_path = [(0, tab_back + 0.0010, tab_base - 0.030), (0, tab_back + 0.0030, tab_base - 0.014), (0, tab_back + 0.0055, tab_base + 0.004), (0, tab_back + 0.0055, tab_base + 0.016),
                (0, tab_back + 0.0010, tab_base + 0.0225), (0, tab_back - 0.0045, tab_base + 0.018), (0, tab_back - 0.0060, tab_base + 0.004), (0, tab_back - 0.0055, tab_base - 0.010)]
    tab_width = 0.0090
    parts.append(("BootHeelTab", "boot_accent", strand_mesh(f"BootHeelTab_{option_id}", tab_path, [tab_width] * len(tab_path), 12,
                                                             reference=numpy.array([[0, 1, 0.1], [0, 1, 0], [0, 1, 0], [0, 0.8, 0.6], [0, 0, 1], [0, -0.8, 0.6], [0, -1, 0], [0, -1, 0]], dtype=float),
                                                             flatness=0.22, squareness=4.0)))

    def top_of_boot(x_values, y_values, push):
        x_values, y_values = numpy.asarray(x_values, dtype=float), numpy.asarray(y_values, dtype=float)
        heights = numpy.linspace(0.22, 0.02, 160)
        result = numpy.full(len(x_values), 0.05)
        found = numpy.zeros(len(x_values), dtype=bool)
        for height in heights:
            hit = (~found) & (boot_shape(numpy.column_stack([x_values, y_values, numpy.full(len(x_values), height)])) <= 0.0022)
            result[hit] = height
            found |= hit
        points = numpy.column_stack([x_values, y_values, result])
        return points + field_normals(boot_shape, points) * push

    if not high_collar:
        tongue_y = numpy.linspace(-0.075, -0.030, 6)
        tongue_path = top_of_boot(numpy.zeros(6), tongue_y, 0.001)
        tongue_path = numpy.vstack([tongue_path[:4], [[0, -0.045, 0.146], [0, -0.046, 0.158], [0, -0.049, 0.167], [0, -0.052, 0.173], [0, -0.054, 0.176]]])
        parts.append(("BootTongue", "boot_accent", strand_mesh(f"BootTongue_{option_id}", tongue_path, [0.020, 0.023, 0.025, 0.026, 0.0275, 0.0275, 0.025, 0.019, 0.009], 16,
                                                               reference=(0, -1, 0.6), flatness=0.26, squareness=2.6)))
        laces = []
        lace_rows = 5 if bow else 4
        for row in range(lace_rows):
            row_y = -0.108 + row * 0.0135
            half_width = 0.0215 + 0.0012 * row
            across = numpy.linspace(-1, 1, 9)
            for slant in ((-1, 1) if bow else (0,)):
                lace_path = top_of_boot(across * half_width, row_y + slant * across * 0.0055, 0.0026 + (0.0012 if slant > 0 else 0))
                lace_path[0] -= [0, 0, 0.003]
                lace_path[-1] -= [0, 0, 0.003]
                laces.append(swept_strand(lace_path, [0.0027] * 9, 6)[:2])
        if bow:
            knot = top_of_boot([0.0], [-0.048], 0.006)[0]
            laces.append(swept_strand([knot + [-0.006, 0, 0], knot + [0, -0.002, 0.002], knot + [0.006, 0, 0]], [0.0045, 0.0055, 0.0045], 7)[:2])
            for side in (-1, 1):
                loop = []
                for step in range(13):
                    angle = step / 12 * 2 * math.pi
                    loop.append(knot + numpy.array([side * 0.019 * (1 - math.cos(angle)), -0.010 * math.sin(angle) - 0.007 * (1 - math.cos(angle)),
                                                    0.0045 * math.sin(angle / 2) - 0.0075 * (1 - math.cos(angle))]))
                laces.append(swept_strand(loop, [0.0024] * 13, 6)[:2])
                tail_x = numpy.linspace(0.0, 0.036, 7) * side
                tail_y = -0.050 - numpy.linspace(0, 0.030, 7)
                laces.append(swept_strand(top_of_boot(tail_x, tail_y, 0.0050), [0.0024] * 6 + [0.0030], 6)[:2])
        parts.append(("BootLace", "boot_lace", raw_mesh(f"BootLace_{option_id}", *merge_parts(laces))))
    else:
        shaft_levels = (0.115, 0.135, 0.150, 0.162, 0.172, 0.176, 0.174)
        shaft_radii = (0.0410, 0.0445, 0.0475, 0.0490, 0.0500, 0.0485, 0.0400)

        for part_name, material_name, start, stop in (("BootShaft", "boot", 0, 4), ("BootShaftTrim", "boot_accent", 3, 7)):
            shaft_rings = [(shaft_levels[index], shaft_radii[index], shaft_radii[index] + 0.003, 0, 0.011) for index in range(start, stop)]
            parts.append((part_name, material_name, raw_mesh(f"{part_name}_{option_id}", *surface_of_revolution(part_name, shaft_rings, 40))))

    for part_name, material_name, mesh in parts:
        for side in (-1, 1):
            place(part_name, mesh, material_name, boot_slot, (side * LEG_X, 0, 0), (0, 0, side * FOOT_YAW), (side * BOOT_SCALE, BOOT_SCALE, BOOT_SCALE))


build_boot("boot_01", 1.0, 0.0460, 0.120, high_collar=False, bow=True, panel_style="classic")
build_boot("boot_02", 0.94, 0.0410, 0.112, high_collar=False, bow=False, panel_style="speed")
build_boot("boot_03", 1.0, 0.0450, 0.150, high_collar=True, bow=False, panel_style="high")


# ------------------------------------------------------------------------ arms
def arm_field(points):
    """Arm and hand in arm space: x = distance from the shoulder, y = forward (thumb side), z = outward (back of the hand)."""
    radius = smooth_profile((0.0, 0.10, 0.17, ELBOW_DISTANCE, 0.30, 0.38, 0.45, WRIST_DISTANCE),
                            (0.0465, 0.0465, 0.0445, 0.0420, 0.0430, 0.0400, 0.0345, 0.0305), points[:, 0])
    beyond_wrist = numpy.maximum(points[:, 0] - WRIST_DISTANCE, 0)
    flatness = smoothstep(0.36, 0.49, points[:, 0])  # the wrist is a little wider than thick
    arm = numpy.sqrt((points[:, 1] / (1 + 0.06 * flatness)) ** 2 + (points[:, 2] / (1 - 0.10 * flatness)) ** 2 + beyond_wrist ** 2) - radius
    arm = smooth_union(arm, ellipsoid_field(points, (ELBOW_DISTANCE + 0.004, -0.0270, 0.0), (0.0270, 0.0195, 0.0190)), 0.020)
    hand_start = WRIST_DISTANCE
    palm = ellipsoid_field(points, (hand_start + 0.040, 0.000, 0.000), (0.049, 0.0385, 0.0190))
    heel_of_hand = ellipsoid_field(points, (hand_start + 0.028, 0.021, -0.007), (0.029, 0.018, 0.0165))
    # the back of the hand goes on from the wrist without a step down
    back_of_hand = ellipsoid_field(points, (hand_start + 0.030, -0.005, 0.004), (0.046, 0.032, 0.0190))
    hand = smooth_union(smooth_union(palm, heel_of_hand, 0.012), back_of_hand, 0.012)
    fingers = numpy.full(len(points), numpy.inf)
    for joints, radii in FINGERS:
        finger = capsule_field(points, joints[0], joints[1], radii[0], radii[1])
        for index in (1, 2):
            finger = numpy.minimum(finger, capsule_field(points, joints[index], joints[index + 1], radii[index], radii[index + 1]))
        fingers = smooth_union(fingers, finger, 0.0028) if numpy.isfinite(fingers).all() else finger
    hand = smooth_union(hand, fingers, 0.0085)
    for joints, radii in FINGERS:  # knuckles
        hand = smooth_union(hand, ellipsoid_field(points, joints[0] + [0.001, 0, radii[0] * 0.50], (0.0080, 0.0070, 0.0060)), 0.012)
    thumb = capsule_field(points, THUMB[0], THUMB[1], 0.0140, 0.0122)
    thumb = smooth_union(thumb, capsule_field(points, THUMB[1], THUMB[2], 0.0118, 0.0112), 0.005)
    thumb = smooth_union(thumb, capsule_field(points, THUMB[2], THUMB[3], 0.0112, 0.0092), 0.004)
    hand = smooth_union(smooth_union(hand, thumb, 0.007), arm, 0.022)
    for center, axes in NAILS:
        nail = rotated_ellipsoid(points, center, axes, (0.0072, 0.0064, 0.0028))
        groove = numpy.exp(-((nail + 0.0001) / 0.0010) ** 2)
        hand = smooth_union(hand, nail, 0.0006) + 0.0004 * groove
    return hand


def rotated_ellipsoid(points, center, axes, radii):
    return ellipsoid_field((points - center) @ axes.T, (0.0, 0.0, 0.0), radii)


def bent_finger(base, lengths, bends, spread, radii):
    """Joints of a relaxed finger: every phalanx bends a little more towards the palm (-z)."""
    joints, bend = [numpy.array(base)], 0.0
    for length, extra_bend in zip(lengths, bends):
        bend += math.radians(extra_bend)
        joints.append(joints[-1] + length * numpy.array([math.cos(bend) * math.cos(spread), math.cos(bend) * math.sin(spread), -math.sin(bend)]))
    return numpy.array(joints), radii


# index, middle, ring and little finger of a hand at rest: each one is curled a little more than the one before
FINGERS = [
    bent_finger((WRIST_DISTANCE + 0.068, 0.0272, 0.002), (0.028, 0.019, 0.013), (9, 16, 12), 0.030, (0.0116, 0.0110, 0.0104, 0.0092)),
    bent_finger((WRIST_DISTANCE + 0.072, 0.0092, 0.003), (0.031, 0.021, 0.014), (12, 20, 14), 0.005, (0.0118, 0.0112, 0.0106, 0.0094)),
    bent_finger((WRIST_DISTANCE + 0.070, -0.0088, 0.002), (0.029, 0.019, 0.013), (16, 24, 16), -0.020, (0.0115, 0.0109, 0.0103, 0.0091)),
    bent_finger((WRIST_DISTANCE + 0.063, -0.0258, 0.000), (0.023, 0.015, 0.011), (20, 26, 17), -0.050, (0.0106, 0.0099, 0.0094, 0.0083)),
]
# the thumb rests along the side of the index finger
THUMB = numpy.array([(WRIST_DISTANCE + 0.014, 0.024, -0.008), (WRIST_DISTANCE + 0.040, 0.0430, -0.0110), (WRIST_DISTANCE + 0.064, 0.0505, -0.0130), (WRIST_DISTANCE + 0.083, 0.0505, -0.0165)])
# the rig bends the fingers when the player celebrates: joints from the knuckle (the thumb: from the palm) to the tip
scene["avatar_skeleton"] = json.dumps({**json.loads(scene["avatar_skeleton"]), "fingers": {
    name: [(SHOULDER + along * ARM_DIRECTION + forward * ARM_FORWARD + outward * ARM_OUTWARD).tolist() for along, forward, outward in joints]
    for name, joints in zip(("index", "middle", "ring", "little", "thumb"), [*(joints for joints, _ in FINGERS), THUMB])}})


def nail_frame(start, end, up, radius):
    """Center and axes (along the finger, across it, out of it) of a fingernail."""
    forward = (end - start) / numpy.linalg.norm(end - start)
    outward = up - forward * (up @ forward)
    outward /= numpy.linalg.norm(outward)
    return end - forward * radius * 0.10 + outward * radius * 0.80, numpy.array([forward, numpy.cross(outward, forward), outward])


NAILS = [nail_frame(joints[2], joints[3], numpy.array([0.0, 0.0, 1.0]), radii[3]) for joints, radii in FINGERS]
NAILS.append(nail_frame(THUMB[2], THUMB[3], numpy.array([0.0, 0.65, 0.75]), 0.0092))


def arm_tint(points):
    fingertips = smoothstep(WRIST_DISTANCE + 0.075, WRIST_DISTANCE + 0.115, points[:, 0])
    elbow = 0.5 * numpy.exp(-((points[:, 0] - ELBOW_DISTANCE) / 0.03) ** 2) * (points[:, 1] < 0)
    knuckles = numpy.zeros(len(points))
    for joints, _ in FINGERS:
        for joint in joints[:2]:
            knuckles += gaussian(points, joint + [0, 0, 0.010], (0.007, 0.007, 0.007))
    blush = numpy.clip(0.40 * fingertips + elbow + 0.35 * knuckles, 0, 1)[:, None]
    tint = 1 - blush * numpy.array([[0.02, 0.22, 0.27]])
    for center, axes in NAILS:  # pink nail with a darker border
        nail = rotated_ellipsoid(points, center, axes, (0.0076, 0.0068, 0.0036))
        inside = smoothstep(0.0006, -0.0004, nail)[:, None]
        border = numpy.exp(-(nail / 0.0010) ** 2)[:, None]
        tint = tint * (1 - inside) + inside * numpy.array([[1.0, 0.90, 0.90]])
        tint = tint * (1 - 0.28 * border)
    sleeve_shadow = 1 - 0.45 * smoothstep(0.172, 0.150, points[:, 0])[:, None]
    return sleeve_shadow * tint


def arm_longest_edge(points):
    """The thumb and the index finger make round rings in the celebration (build_rig.py): their skin needs more points along the finger."""
    limit = numpy.full(len(points), 1.0)
    for joints, reach, length in ((THUMB, 0.0190, 0.0045), (FINGERS[0][0], 0.0145, 0.0050)):
        distance = numpy.min([capsule_field(points, start, end, 0.0, 0.0) for start, end in zip(joints, joints[1:])], axis=0)
        limit = numpy.minimum(limit, numpy.where(distance < reach, length, 1.0))
    return limit


ARM_BASIS = numpy.array([ARM_DIRECTION, ARM_FORWARD, ARM_OUTWARD])
arm_mesh = sculpt("ArmSkin", lambda points: smooth_intersection(arm_field(points), 0.10 - points[:, 0], 0.003),
                  (0.09, -0.06, -0.06), (0.65, 0.08, 0.06), 0.0020, 7000, color=arm_tint, occlusion=0.7, longest_edge=arm_longest_edge)
arm_points = get_vertices(arm_mesh)
arm_normals = field_normals(arm_field, arm_points)
set_vertices(arm_mesh, arm_points @ ARM_BASIS + SHOULDER)
if numpy.linalg.det(ARM_BASIS) < 0:
    arm_mesh.flip_normals()
set_smooth_normals(arm_mesh, arm_normals @ ARM_BASIS)
place("ArmSkin", arm_mesh, "skin", body)
place("ArmSkin", mirrored_mesh(arm_mesh), "skin", body)

# Captain armband on the character's LEFT arm (+X), around the sleeve.
def armband_field(points):
    along, _, _ = arm_coordinates(points)
    return smooth_intersection(sleeve_field(points) - 0.0062, numpy.abs(along - 0.101) - 0.0260, 0.0035)


place("Armband", sculpt("Armband", armband_field, (0.12, -0.10, 1.17), (0.33, 0.10, 1.38), 0.0027, 1900,
                        keep=lambda points: sleeve_field(points) > -0.002, occlusion=0.2),
      "armband", slot("armband", "captain"))

# the head was sculpted on its own: seat it on the shoulders (short neck)
HEAD_DROP = 0.020
for head_collection in slot_collections.values():
    if head_collection.name.split(":")[1] in ("eyes", "eyebrows", "nose", "mouth", "hair", "beard"):
        for head_object in head_collection.objects:
            head_object.location.z -= HEAD_DROP

# ------------------------------------------------------------ camera and light
for collection in slot_collections.values():
    is_hidden = collection.name not in DEFAULT_COLLECTIONS
    collection.hide_viewport = is_hidden
    collection.hide_render = is_hidden

camera_object = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
scene.collection.objects.link(camera_object)
camera_object.location = (0, -9, 1.05)
camera_object.rotation_euler = (math.radians(90), 0, 0)
camera_object.data.lens = 85
scene.camera = camera_object
for light_name, light_rotation, light_energy in (("KeySun", (50, 0, 25), 3.2), ("FillSun", (70, 0, -40), 1.2)):
    light_object = bpy.data.objects.new(light_name, bpy.data.lights.new(light_name, "SUN"))
    light_object.data.energy = light_energy
    light_object.rotation_euler = tuple(math.radians(value) for value in light_rotation)
    scene.collection.objects.link(light_object)
if scene.world is None:
    scene.world = bpy.data.worlds.new("World")
scene.render.film_transparent = False
scene.render.resolution_x = 500
scene.render.resolution_y = 900
scene.view_settings.view_transform = "Standard"
if RENDER_PATH:
    scene.render.filepath = RENDER_PATH
    bpy.ops.render.render(write_still=True)
