"""Preview-only look for Blender renders (NOT part of the export): kit stripes, red studio, camera shots.

Run it after build_avatar.py (rest pose) or after build_avatar.py + build_rig.py (posed). It edits the materials,
so ALWAYS re-run build_avatar.py + build_rig.py before exporting the GLB again.
Globals:
  PREVIEW_DIR      folder for the PNGs (required)
  PREVIEW_SHOTS    list of (file name, shot, options) to render; options: {"slots": {slot: optionId}, "build": "lean"|"fat",
                   "action": clip name, "frame": number, "colors": {material: linear rgb}, "stripe": linear rgb,
                   "number": shirt number}
  PREVIEW_ENGINE   "BLENDER_EEVEE" (default) or "CYCLES"
"""
import math

import bpy
from mathutils import Vector

PREVIEW_DIR = globals().get("PREVIEW_DIR")
if not PREVIEW_DIR:
    raise RuntimeError("Set PREVIEW_DIR (global) to the folder for the PNGs before running preview_look.py.")
PREVIEW_ENGINE = globals().get("PREVIEW_ENGINE") or "BLENDER_EEVEE"
STRIPE_RED = (0.45, 0.008, 0.035, 1)
STRIPE_PERIODS_PREVIEW = 6  # same as the texture the game paints
BACKDROP_RED = (0.78, 0.012, 0.022, 1)

scene = bpy.context.scene
scene.render.engine = PREVIEW_ENGINE


def shader_of(material):
    return material.node_tree.nodes["Principled BSDF"]


def add_stripes(material_name, stripe_color, periods):
    material = bpy.data.materials[material_name]
    nodes, links = material.node_tree.nodes, material.node_tree.links
    base = tuple(shader_of(material).inputs["Base Color"].default_value)
    coordinates = nodes.new("ShaderNodeTexCoord")
    separate = nodes.new("ShaderNodeSeparateXYZ")
    multiply = nodes.new("ShaderNodeMath")
    multiply.operation = "MULTIPLY"
    multiply.inputs[1].default_value = periods
    fraction = nodes.new("ShaderNodeMath")
    fraction.operation = "FRACT"
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    ramp.color_ramp.elements[0].color = base
    ramp.color_ramp.elements[1].position = 0.5
    ramp.color_ramp.elements[1].color = stripe_color
    links.new(coordinates.outputs["UV"], separate.inputs[0])
    links.new(separate.outputs[0], multiply.inputs[0])
    links.new(multiply.outputs[0], fraction.inputs[0])
    links.new(fraction.outputs[0], ramp.inputs[0])
    links.new(ramp.outputs[0], shader_of(material).inputs["Base Color"])
    return ramp.color_ramp


def multiply_vertex_color(material):
    """What the game does with vertexColors: material color x COLOR_0."""
    nodes, links = material.node_tree.nodes, material.node_tree.links
    base_input = shader_of(material).inputs["Base Color"]
    attribute = nodes.new("ShaderNodeVertexColor")
    attribute.layer_name = "Color"
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 1.0
    first, second = mix.inputs[6], mix.inputs[7]
    if base_input.is_linked:
        links.new(base_input.links[0].from_socket, first)
    else:
        first.default_value = base_input.default_value
    links.new(attribute.outputs["Color"], second)
    links.new(mix.outputs[2], base_input)
    return first


def number_image(number):
    """Draw the digits to a transparent image (the game does the same with a canvas texture)."""
    name = f"PreviewNumber{number}"
    if name in bpy.data.images:
        return bpy.data.images[name]
    drawing = bpy.data.scenes.new("NumberDrawing")
    curve = bpy.data.curves.new("NumberDrawing", "FONT")
    curve.body, curve.align_x, curve.align_y, curve.size, curve.offset, curve.shear = str(number), "CENTER", "CENTER", 1.25, 0.035, 0.10
    text = bpy.data.objects.new("NumberDrawing", curve)
    white = bpy.data.materials.new("NumberDrawing")
    white.use_nodes = True
    shader_of(white).inputs["Emission Color"].default_value = (1, 1, 1, 1)
    shader_of(white).inputs["Emission Strength"].default_value = 1.0
    curve.materials.append(white)
    camera_data = bpy.data.cameras.new("NumberDrawing")
    camera_data.type, camera_data.ortho_scale = "ORTHO", 1.2
    drawing_camera = bpy.data.objects.new("NumberDrawing", camera_data)
    drawing_camera.location = (0, 0, 3)
    drawing.collection.objects.link(text)
    drawing.collection.objects.link(drawing_camera)
    drawing.camera = drawing_camera
    drawing.render.engine = "BLENDER_EEVEE"
    drawing.render.film_transparent = True
    drawing.render.resolution_x, drawing.render.resolution_y = 480, 400
    drawing.render.filepath = f"{bpy.app.tempdir}{name}.png"
    bpy.ops.render.render(write_still=True, scene=drawing.name)
    image = bpy.data.images.load(drawing.render.filepath)
    image.name = name
    bpy.data.scenes.remove(drawing)
    return image


REST_POSITION = "rest_position"
BEARD_LIP_HEIGHT = 1.581  # above it the beard is combed sideways (MOUSTACHE_LOW in build_avatar.py)


def store_rest_positions(object_prefix):
    """Keeps the unposed shape on the mesh: "Object" coordinates follow the pose, so the ribs of a bent sock would twist."""
    for mesh in {item.data for item in bpy.data.objects if item.type == "MESH" and item.name.startswith(object_prefix)}:
        positions = [0.0] * (len(mesh.vertices) * 3)
        mesh.vertices.foreach_get("co", positions)
        attribute = mesh.attributes.get(REST_POSITION) or mesh.attributes.new(REST_POSITION, "FLOAT_VECTOR", "POINT")
        attribute.data.foreach_set("vector", positions)


def add_fine_detail(material, height_of, depth, color_amount=0.0):
    """Hair lines, ribs and weave: the game computes the same patterns in its shader (avatar3dMaterials.ts)."""
    nodes, links = material.node_tree.nodes, material.node_tree.links
    coordinates = nodes.new("ShaderNodeTexCoord")
    rest_position = nodes.new("ShaderNodeAttribute")
    rest_position.attribute_name = REST_POSITION

    def axes_of(output_name):
        separate = nodes.new("ShaderNodeSeparateXYZ")
        source = rest_position.outputs["Vector"] if output_name == REST_POSITION else coordinates.outputs[output_name]
        links.new(source, separate.inputs[0])
        return separate.outputs[0], separate.outputs[1], separate.outputs[2]

    def calculate(operation, first, second=0.0):
        node = nodes.new("ShaderNodeMath")
        node.operation = operation
        for index, value in enumerate((first, second)):
            if isinstance(value, (int, float)):
                node.inputs[index].default_value = value
            else:
                links.new(value, node.inputs[index])
        return node.outputs[0]

    height = height_of(calculate, axes_of)
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Distance"].default_value = depth
    links.new(height, bump.inputs["Height"])
    links.new(bump.outputs["Normal"], shader_of(material).inputs["Normal"])
    if color_amount:
        base_input = shader_of(material).inputs["Base Color"]
        mix = nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs[0].default_value = 1.0
        links.new(base_input.links[0].from_socket, mix.inputs[6])
        links.new(calculate("ADD", calculate("MULTIPLY", height, color_amount), 1 - color_amount), mix.inputs[7])
        links.new(mix.outputs[2], base_input)


def hair_lines(line_count):
    def height_of(calculate, axes_of):
        around, along, _ = axes_of("UV")
        phase = calculate("ADD", calculate("MULTIPLY", around, line_count * 2 * math.pi), calculate("MULTIPLY", calculate("SINE", calculate("MULTIPLY", along, 9)), 1.2))
        return calculate("ADD", calculate("MULTIPLY", calculate("SINE", phase), 0.5), 0.5)
    return height_of


def hair_strands(calculate, axes_of):
    """Thick and thin strands that cross each other a little."""
    around, along, _ = axes_of("UV")
    swing = calculate("SINE", calculate("ADD", calculate("MULTIPLY", along, 7), calculate("MULTIPLY", around, 5)))
    thick = calculate("SINE", calculate("ADD", calculate("MULTIPLY", around, 23), calculate("MULTIPLY", swing, 1.3)))
    thin_swing = calculate("SINE", calculate("ADD", calculate("MULTIPLY", along, 5), 1.0))
    thin = calculate("SINE", calculate("SUBTRACT", calculate("MULTIPLY", around, 53), calculate("MULTIPLY", thin_swing, 1.7)))
    return calculate("ADD", calculate("ADD", calculate("MULTIPLY", thick, 0.30), calculate("MULTIPLY", thin, 0.20)), 0.5)


def add_stubble(material, amount=0.7, grains_per_meter=520, is_soft=False):
    """Shaved hair: tiny dots without order that let the skin through. Soft ones are a little longer than wide (stubble)."""
    nodes, links = material.node_tree.nodes, material.node_tree.links
    alpha_input = shader_of(material).inputs["Alpha"]
    alpha = alpha_input.links[0].from_socket
    scale = nodes.new("ShaderNodeVectorMath")
    scale.operation = "SCALE"
    scale.inputs["Scale"].default_value = grains_per_meter
    floor = nodes.new("ShaderNodeVectorMath")
    floor.operation = "FLOOR"
    noise = nodes.new("ShaderNodeTexNoise" if is_soft else "ShaderNodeTexWhiteNoise")
    links.new(nodes.new("ShaderNodeTexCoord").outputs["Object"], scale.inputs[0])
    links.new(scale.outputs["Vector"], floor.inputs[0])
    links.new((scale if is_soft else floor).outputs["Vector"], noise.inputs["Vector"])

    def calculate(operation, first, second, third=0.0):
        node = nodes.new("ShaderNodeMath")
        node.operation = operation
        for index, value in enumerate((first, second, third)):
            if isinstance(value, (int, float)):
                node.inputs[index].default_value = value
            else:
                links.new(value, node.inputs[index])
        return node.outputs[0]

    not_dense = calculate("MINIMUM", 1.0, calculate("MULTIPLY_ADD", alpha, -4.0, 4.0))
    grain = noise.outputs["Fac" if is_soft else "Value"]
    if is_soft:
        noise.inputs["Scale"].default_value = 1.0
        noise.inputs["Detail"].default_value = 0.0
        grain = calculate("MINIMUM", 1.0, calculate("MAXIMUM", 0.0, calculate("MULTIPLY_ADD", grain, 2.0, -0.5)))
    holes = calculate("MULTIPLY", calculate("MULTIPLY", grain, amount), not_dense)
    density = calculate("MULTIPLY", alpha, calculate("SUBTRACT", 1.0, holes))
    if is_soft:  # the browser mixes colors after the gamma curve, where a dark film looks denser
        density = calculate("SUBTRACT", 1.0, calculate("POWER", calculate("SUBTRACT", 1.0, density), 2.2))
    links.new(density, alpha_input)


def sock_ribs(calculate, axes_of):
    side, front, _ = axes_of(REST_POSITION)
    return calculate("ADD", calculate("MULTIPLY", calculate("SINE", calculate("MULTIPLY", calculate("ARCTAN2", side, front), 30)), 0.5), 0.5)


def cloth_weave(calculate, axes_of):
    def threads(frequency, amount):
        side, front, up = (calculate("SINE", calculate("MULTIPLY", axis, frequency)) for axis in axes_of("Object"))
        return calculate("MULTIPLY", calculate("MULTIPLY", up, calculate("ADD", side, front)), amount * 0.25)
    return calculate("ADD", calculate("ADD", threads(1500, 0.35), threads(570, 0.65)), 0.5)


def beard_hairs(calculate, axes_of):
    """Thick and thin hairs that fall along the face and lie sideways on the upper lip."""
    side, front, up = axes_of("Object")

    def times(value, factor, offset=0.0):
        return calculate("ADD", calculate("MULTIPLY", value, factor), offset)

    def hairs(across, along):
        swing = calculate("SINE", calculate("ADD", times(along, 150), times(across, 90)))
        thick = calculate("SINE", calculate("ADD", times(across, 2600), times(swing, 1.5)))
        thin_swing = calculate("SINE", calculate("SUBTRACT", times(along, 270, 1.0), times(across, 140)))
        thin = calculate("SINE", calculate("SUBTRACT", times(across, 5300), times(thin_swing, 1.9)))
        return calculate("ADD", times(thick, 0.30), times(thin, 0.20))

    distance = calculate("ABSOLUTE", side)
    around = times(calculate("ARCTAN2", side, times(front, -1, 0.012)), 0.145)
    on_lip = calculate("MULTIPLY", calculate("GREATER_THAN", up, BEARD_LIP_HEIGHT), calculate("LESS_THAN", distance, 0.072))
    on_lip = calculate("MULTIPLY", on_lip, calculate("LESS_THAN", front, -0.10))
    falling = calculate("MULTIPLY", hairs(around, up), calculate("SUBTRACT", 1.0, on_lip))
    lying = calculate("MULTIPLY", hairs(calculate("ADD", up, times(distance, 0.45)), side), on_lip)
    return calculate("ADD", calculate("ADD", falling, lying), 0.5)


color_inputs = {}
stripe_ramps = {}
if "PreviewBackdrop" not in bpy.data.materials:
    for striped_name in ("shirt", "shorts"):
        stripe_ramps[striped_name] = add_stripes(striped_name, STRIPE_RED, STRIPE_PERIODS_PREVIEW)
    number_nodes = bpy.data.materials["number"].node_tree
    number_texture = number_nodes.nodes.new("ShaderNodeTexImage")
    number_texture.extension = "CLIP"
    number_nodes.links.new(number_texture.outputs["Alpha"], shader_of(bpy.data.materials["number"]).inputs["Alpha"])
    for avatar_material in list(bpy.data.materials):
        if avatar_material.use_nodes and "Principled BSDF" in avatar_material.node_tree.nodes:
            color_inputs[avatar_material.name] = multiply_vertex_color(avatar_material)
    add_fine_detail(bpy.data.materials["hair"], hair_strands, 0.0010, 0.36)
    add_stubble(bpy.data.materials["hair_fade"])
    for hair_name, shine_level in (("hair", 0.27), ("hair_fade", 0.15), ("beard", 0.22), ("beard_fade", 0.15)):  # satin, not plastic
        shader_of(bpy.data.materials[hair_name]).inputs["Specular IOR Level"].default_value = shine_level
    add_fine_detail(bpy.data.materials["brow"], hair_lines(10), 0.0005, 0.38)
    add_fine_detail(bpy.data.materials["beard"], beard_hairs, 0.0008, 0.45)
    add_stubble(bpy.data.materials["beard_fade"], grains_per_meter=760, is_soft=True)
    store_rest_positions("Sock")
    for sock_name in ("sock", "sock_band"):
        add_fine_detail(bpy.data.materials[sock_name], sock_ribs, 0.0012, 0.24)
    for cloth_name in ("shirt", "shirt_trim", "shorts", "shorts_trim", "armband"):
        add_fine_detail(bpy.data.materials[cloth_name], cloth_weave, 0.00044, 0.13)
    skin_shader = shader_of(bpy.data.materials["skin"])
    skin_shader.inputs["Subsurface Weight"].default_value = 0.22
    skin_shader.inputs["Subsurface Radius"].default_value = (1.0, 0.30, 0.15)
    skin_shader.inputs["Subsurface Scale"].default_value = 0.022
    skin_shader.inputs["Coat Weight"].default_value = 0.05
    skin_shader.inputs["Coat Roughness"].default_value = 0.35
    shine = bpy.data.materials.new("PreviewEyeShine")  # the drawn catchlights are always pure white
    shine.use_nodes = True
    shader_of(shine).inputs["Emission Color"].default_value = (1, 1, 1, 1)
    shader_of(shine).inputs["Emission Strength"].default_value = 1.0
    for shine_object in bpy.data.objects:
        if shine_object.name.startswith("EyeShine"):
            shine_object.data.materials[0] = shine
    for dark_name in ("iris", "pupil"):
        shader_of(bpy.data.materials[dark_name]).inputs["Roughness"].default_value = 0.4
        shader_of(bpy.data.materials[dark_name]).inputs["Specular IOR Level"].default_value = 0.25
    for glossy_name in ("eye_white",):
        shader_of(bpy.data.materials[glossy_name]).inputs["Coat Weight"].default_value = 0.35
        shader_of(bpy.data.materials[glossy_name]).inputs["Coat Roughness"].default_value = 0.25
    for fabric_name in ("shirt", "shirt_trim", "shorts", "shorts_trim", "sock", "sock_band"):
        fabric = shader_of(bpy.data.materials[fabric_name])
        fabric.inputs["Sheen Weight"].default_value = 0.04
        fabric.inputs["Sheen Roughness"].default_value = 0.4

    # ------------------------------------------------------- curved red backdrop
    backdrop_material = bpy.data.materials.new("PreviewBackdrop")
    backdrop_material.use_nodes = True
    shader_of(backdrop_material).inputs["Base Color"].default_value = BACKDROP_RED
    shader_of(backdrop_material).inputs["Specular IOR Level"].default_value = 0.05
    shader_of(backdrop_material).inputs["Roughness"].default_value = 0.9
    shader_of(backdrop_material).inputs["Emission Color"].default_value = BACKDROP_RED
    shader_of(backdrop_material).inputs["Emission Strength"].default_value = 0.42
    profile = [(-14.0, 0.0), (2.2, 0.0)]
    profile += [(2.2 + 2.0 * math.sin(step / 12 * math.pi / 2), 2.0 - 2.0 * math.cos(step / 12 * math.pi / 2)) for step in range(1, 13)]
    profile.append((4.2, 14.0))
    backdrop_vertices = [(x, y, z) for y, z in profile for x in (-16.0, 16.0)]
    backdrop_faces = [(index * 2, index * 2 + 1, index * 2 + 3, index * 2 + 2) for index in range(len(profile) - 1)]
    backdrop_mesh = bpy.data.meshes.new("PreviewBackdrop")
    backdrop_mesh.from_pydata(backdrop_vertices, [], backdrop_faces)
    backdrop_mesh.polygons.foreach_set("use_smooth", [True] * len(backdrop_faces))
    backdrop_mesh.materials.append(backdrop_material)
    backdrop = bpy.data.objects.new("PreviewBackdrop", backdrop_mesh)
    scene.collection.objects.link(backdrop)

    # ----------------------------------------------------------- studio lights
    for light in [candidate for candidate in bpy.data.objects if candidate.type == "LIGHT"]:
        bpy.data.objects.remove(light, do_unlink=True)

    def area_light(name, location, target, size, power, color=(1, 1, 1)):
        light_data = bpy.data.lights.new(name, "AREA")
        light_data.shape = "ELLIPSE"
        light_data.size, light_data.size_y = size
        light_data.energy = power
        light_data.color = color
        light_object = bpy.data.objects.new(name, light_data)
        light_object.location = location
        light_object.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(light_object)
        light_object.parent = light_rig
        return light_object

    light_rig = bpy.data.objects.new("PreviewLightRig", None)
    scene.collection.objects.link(light_rig)
    area_light("PreviewKey", (-1.7, -3.2, 3.3), (0, 0, 1.3), (1.3, 1.3), 145, (1.0, 0.94, 0.86))
    area_light("PreviewFill", (2.8, -3.0, 1.5), (0, 0, 1.0), (2.2, 2.6), 12, (1.0, 0.90, 0.86))
    area_light("PreviewRimRight", (2.1, 1.7, 2.1), (0, 0, 1.25), (0.7, 2.6), 95, (1.0, 0.97, 0.97))
    area_light("PreviewRimLeft", (-2.1, 1.7, 2.1), (0, 0, 1.25), (0.7, 2.6), 70, (1.0, 0.93, 0.92))
    area_light("PreviewTop", (0, 0.5, 3.8), (0, 0, 1.6), (1.6, 1.2), 45)
    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (1.0, 0.55, 0.52, 1)
    background.inputs["Strength"].default_value = 0.11

scene.render.film_transparent = False
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
if PREVIEW_ENGINE == "CYCLES":
    scene.cycles.samples = globals().get("PREVIEW_SAMPLES", 160)
    scene.cycles.use_denoising = True
    try:
        cycles_preferences = bpy.context.preferences.addons["cycles"].preferences
        cycles_preferences.compute_device_type = "METAL"
        cycles_preferences.get_devices()
        for device in cycles_preferences.devices:
            device.use = True
        scene.cycles.device = "GPU"
    except (KeyError, TypeError) as device_error:
        print("Cycles on CPU:", device_error)
else:
    scene.eevee.taa_render_samples = globals().get("PREVIEW_SAMPLES", 64)
    scene.eevee.use_shadows = True
    scene.eevee.use_raytracing = True

# shot: camera azimuth in degrees (0 = front, negative = from the character's right), target, distance, height, resolution
SHOTS = {
    "full": (0, (0, 0, 1.00), 5.55, 1.15, (768, 1376)),
    "face": (0, (0, 0, 1.71), 1.95, 1.72, (1000, 1000)),
    "three_quarter": (-35, (0, 0, 1.00), 5.55, 1.25, (768, 1376)),
    "side": (-90, (0, 0, 1.00), 5.55, 1.15, (768, 1376)),
    "back": (180, (0, 0, 1.00), 5.55, 1.25, (768, 1376)),
    "boots_back": (150, (0, 0.03, 0.11), 1.5, 0.55, (1200, 760)),
    "boots_sole": (-70, (-0.05, -0.03, 0.08), 1.5, 0.12, (1200, 760)),
    "boots": (-28, (0, -0.03, 0.11), 2.0, 0.55, (1200, 760)),
    "torso": (0, (0, 0, 1.15), 3.0, 1.25, (1000, 1000)),
    "hands": (30, (0, 0, 1.10), 2.4, 1.25, (1000, 900)),
    "hand_close": (8, (0, -0.10, 1.150), 1.35, 1.25, (1200, 800)),
    "eyes_close": (0, (0, 0, 1.675), 0.95, 1.69, (1200, 700)),
    "mouth_close": (-12, (0, 0, 1.565), 0.90, 1.60, (1200, 800)),
    "ear_close": (-62, (0, 0, 1.63), 1.30, 1.66, (1000, 1000)),
    "action": (-28, (0, 0, 1.12), 7.4, 1.10, (900, 1376)),
}
DEFAULT_SLOTS = {"eyes": "eye_01", "eyebrows": "eyebrow_01", "nose": "nose_01", "ears": "ear_01", "mouth": "mouth_01", "hair": "hair_curly",
                 "beard": "none", "shirt": "untucked", "socks": "shin", "boots": "boot_01", "armband": "captain", "body": "base"}


def show_options(slots):
    chosen = {**DEFAULT_SLOTS, **slots}
    for collection in bpy.data.collections:
        if collection.name.startswith("slot:"):
            _, slot_name, option_id = collection.name.split(":")
            collection.hide_render = collection.hide_viewport = chosen.get(slot_name) != option_id


# The game scales these bones too (BUILD_BONE_SCALES in Avatar3dModel.tsx): sideways scale of the limbs and size of the head.
BUILD_BONE_SCALES = {"lean": {"leg": (0.92, 1, 0.92), "head": (0.96, 1, 0.98)},
                     "fat": {"leg": (1.10, 1, 1.10), "head": (1.03, 1.0, 1.02)}}


def scale_bones(build):
    armature_object = bpy.data.objects.get("AvatarArmature")
    for pose_bone in armature_object.pose.bones if armature_object else ():
        pose_bone.scale = BUILD_BONE_SCALES.get(build, {}).get(pose_bone.name.split("_")[0], (1, 1, 1))


def set_build(build, cheeks=None):
    scale_bones(build)
    cheek_values = {"cheeks_thin": 0.35 * (build == "lean") + (cheeks == "thin"), "cheeks_full": 0.35 * (build == "fat") + (cheeks == "full")}
    for mesh_object in bpy.data.objects:
        if mesh_object.type == "MESH" and mesh_object.data.shape_keys:
            for shape_key in mesh_object.data.shape_keys.key_blocks:
                if shape_key.name.startswith("build_"):
                    shape_key.value = 1.0 if shape_key.name == f"build_{build}" else 0.0
                elif shape_key.name in cheek_values:
                    shape_key.slider_max = 2.0
                    shape_key.value = cheek_values[shape_key.name]


base_colors = {name: tuple(color_input.default_value) for name, color_input in color_inputs.items()}
for file_name, shot_name, options in globals().get("PREVIEW_SHOTS") or [(name, name, {}) for name in ("full", "face", "three_quarter", "side", "boots")]:
    show_options(options.get("slots", {}))
    set_build(options.get("build"), options.get("cheeks"))
    for name, color_input in color_inputs.items():
        color_input.default_value = (*options.get("colors", {}).get(name, base_colors[name][:3]), 1)
    for name, color_ramp in stripe_ramps.items():
        base = options.get("colors", {}).get(name, bpy.data.materials[name].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value[:3])
        color_ramp.elements[0].color = (*base, 1)
        color_ramp.elements[1].color = (*options.get("stripe", STRIPE_RED[:3]), 1)
    number_texture.image = number_image(options.get("number", 7))
    armature_object = bpy.data.objects.get("AvatarArmature")
    if armature_object:
        action_name = options.get("action", "idle")
        action = bpy.data.actions.get(f"{action_name}_{options.get('build')}") or bpy.data.actions[action_name]
        armature_object.animation_data.action = action
        if hasattr(armature_object.animation_data, "action_slot") and action.slots:
            armature_object.animation_data.action_slot = action.slots[0]
        for _ in range(2):  # the first evaluation after an action change can be stale
            scene.frame_set(options.get("frame", 1) + 1)
            scene.frame_set(options.get("frame", 1))
    azimuth_degrees, target, distance, height, resolution = SHOTS[shot_name]
    camera_angle = math.radians(azimuth_degrees)
    camera = scene.camera
    camera.data.lens = 85
    camera.location = (target[0] + distance * math.sin(camera_angle), target[1] - distance * math.cos(camera_angle), height)
    camera.rotation_euler = (Vector(target) - camera.location).to_track_quat("-Z", "Y").to_euler()
    # the studio turns with the camera so every shot is lit like the references
    bpy.data.objects["PreviewLightRig"].rotation_euler = (0, 0, camera_angle * 0.8)
    bpy.data.objects["PreviewBackdrop"].rotation_euler = (0, 0, camera_angle)
    scale = globals().get("PREVIEW_SCALE", 1.0)
    scene.render.resolution_x, scene.render.resolution_y = (int(value * scale) for value in resolution)
    scene.render.filepath = f"{PREVIEW_DIR}/{file_name}.png"
    bpy.ops.render.render(write_still=True)
