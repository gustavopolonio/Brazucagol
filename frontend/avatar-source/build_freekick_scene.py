"""Builds what the free kick adds to the penalty scene: more grass behind the ball, and the places and the cameras. Exports a GLB.

Run it in a Blender of its own, never inside the avatar project:
    blender -b --factory-startup --python-exit-code 1 --python frontend/avatar-source/build_freekick_scene.py
It READS penalty-scene.blend (the new grass continues the stripes of that one) and writes only
frontend/public/penalty/freekick-scene.glb. It saves no .blend. The numbers are in freekick_layout.py, and README-freekick.md
explains the file.
"""
import json
import os
import struct
import sys

import bmesh
import bpy
from mathutils import Vector

SOURCE_DIRECTORY = os.path.dirname(os.path.abspath(__file__))
PENALTY_BLEND = os.path.join(SOURCE_DIRECTORY, "penalty-scene.blend")
EXPORT_PATH = os.path.join(os.path.dirname(SOURCE_DIRECTORY), "public", "penalty", "freekick-scene.glb")
if bpy.data.filepath:
    raise RuntimeError("Run this script in an empty Blender: it would replace the open project.")
sys.dont_write_bytecode = True  # no __pycache__ in the repository
sys.path.insert(0, SOURCE_DIRECTORY)
import freekick_layout as layout  # noqa: E402

STRIPE_PAIR_DEPTH = 5.5  # a dark and a light stripe: the pattern repeats
STRIPE_PAIR_COUNT = 4
GRASS_TILE = 2.0  # meters one copy of the grass picture covers, as in build_penalty_scene.py

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def blender_place(place):
    """From the axes of the frontend (Y is up) to the ones of Blender (Z is up)."""
    return Vector((place[0], -place[2], place[1]))


def add_empty(name, place=(0, 0, 0), parent=None, **properties):
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_size = 0.2
    empty.location = blender_place(place)
    empty.parent = parent
    scene.collection.objects.link(empty)
    for key, value in properties.items():
        empty[key] = value
    return empty


# ---------------------------------------------------------------------- grass
with bpy.data.libraries.load(PENALTY_BLEND, link=False) as (_, loaded):
    loaded.objects = ["PitchGrass"]
penalty_grass, = loaded.objects


def near_grass():
    """The two stripes at the near end of the pitch, repeated towards the camera."""
    pitch = bmesh.new()
    pitch.from_mesh(penalty_grass.data)
    near_end = min(corner.co.y for corner in pitch.verts)
    first_pair = [face for face in pitch.faces if face.calc_center_median().y < near_end + STRIPE_PAIR_DEPTH]
    bmesh.ops.delete(pitch, geom=[face for face in pitch.faces if face not in set(first_pair)], context="FACES")
    pair = pitch.faces[:]
    for step in range(1, STRIPE_PAIR_COUNT + 1):
        copied = bmesh.ops.duplicate(pitch, geom=pair)["geom"]
        for corner in copied:
            if isinstance(corner, bmesh.types.BMVert):
                corner.co.y -= step * STRIPE_PAIR_DEPTH
    bmesh.ops.delete(pitch, geom=pair, context="FACES")
    picture_places = pitch.loops.layers.uv.active
    for face in pitch.faces:
        for loop in face.loops:
            loop[picture_places].uv = loop.vert.co.x / GRASS_TILE, loop.vert.co.y / GRASS_TILE
    mesh = bpy.data.meshes.new("PitchNearGrass")
    pitch.to_mesh(mesh)
    pitch.free()
    mesh.color_attributes.active_color_index = mesh.color_attributes.render_color_index = 0  # the exporter writes the active one
    mesh.materials.append(penalty_grass.data.materials[0])
    return mesh


grass = bpy.data.objects.new("PitchNearGrass", near_grass())
grass.parent = add_empty("freekick_pitch_near")
scene.collection.objects.link(grass)
bpy.data.objects.remove(penalty_grass)

# --------------------------------------------------------------------- places
places = add_empty("freekick_places", **{f"{name}Camera": camera for name, camera in layout.CAMERAS.items()})
add_empty("freekick_ball", layout.BALL_SPOT, places)
add_empty("freekick_kicker", layout.KICKER_PLACE, places)
add_empty("freekick_goalkeeper", layout.GOALKEEPER_PLACE, places)
for number, (place, (clip_name, delay_seconds)) in enumerate(zip(layout.WALL_PLACES, layout.WALL_PLAYERS), start=1):
    add_empty(f"freekick_wall_{number}", place, places, clip=clip_name, delaySeconds=delay_seconds)

# --------------------------------------------------------------------- export
bpy.ops.export_scene.gltf(
    filepath=EXPORT_PATH,
    export_format="GLB",
    export_animations=False,
    export_extras=True,
    export_vertex_color="ACTIVE",
    export_all_vertex_colors=False,
    export_active_vertex_color_when_no_material=True,
    export_meshopt_compression_enable=True,
    export_meshopt_extension="EXT_meshopt_compression",
    export_cameras=False,
    export_lights=False,
)


def mark_unlit_materials(path):
    """The grass is painted with its final color, as in penalty-scene.glb."""
    with open(path, "rb") as file:
        content = file.read()
    json_length = struct.unpack("<I", content[12:16])[0]
    document = json.loads(content[20:20 + json_length])
    for material in document["materials"]:
        if material.pop("extras", {}).get("unlit"):
            material["extensions"] = {"KHR_materials_unlit": {}}
    document["extensionsUsed"] = sorted({*document["extensionsUsed"], "KHR_materials_unlit"})
    text = json.dumps(document, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    rest = content[20 + json_length:]
    with open(path, "wb") as file:
        file.write(struct.pack("<4sII", b"glTF", 2, 20 + len(text) + len(rest)) + struct.pack("<I4s", len(text), b"JSON") + text + rest)


mark_unlit_materials(EXPORT_PATH)
print("FREEKICK_SCENE", len(grass.data.vertices), "vertices,", os.path.getsize(EXPORT_PATH), "bytes")
