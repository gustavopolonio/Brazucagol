"""Builds the penalty scene (goal with a moving net, ball, pitch, stadium and goalkeeper) and exports it.

Run it in a Blender of its own, never inside the avatar project:
    blender -b --factory-startup --python frontend/avatar-source/build_penalty_scene.py
It READS avatar.blend (the goalkeeper is made from the avatar) and writes only:
    frontend/avatar-source/penalty-scene.blend
    frontend/public/penalty/penalty-scene.glb
Part and material names are explained in README-penalty-scene.md.

Space: the one of the frontend (components/penalty/penaltyField.ts), written here for Blender (Z up). The ball spot is the
origin, +X is the right of the kicker and the goal is towards +Y (glTF: -Z). The goalkeeper looks at the kicker (-Y).
"""
import json
import math
import os
import random
import runpy
import struct
import tempfile

import bmesh
import bpy
import numpy
from io_scene_gltf2.blender.exp import accessors, primitive_attributes
from io_scene_gltf2.io.exp import meshopt
from io_scene_gltf2.io.exp.meshopt import MeshoptEncoder
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

SOURCE_DIRECTORY = os.path.dirname(os.path.abspath(__file__))
AVATAR_BLEND = os.path.join(SOURCE_DIRECTORY, "avatar.blend")
SCENE_BLEND = os.path.join(SOURCE_DIRECTORY, "penalty-scene.blend")
EXPORT_PATH = os.path.join(os.path.dirname(SOURCE_DIRECTORY), "public", "penalty", "penalty-scene.glb")
if os.path.basename(bpy.data.filepath) == "avatar.blend":
    raise RuntimeError("Run this script in an empty Blender: it would replace the avatar project.")
exec(open(os.path.join(SOURCE_DIRECTORY, "sculpt_tools.py")).read())

# The same numbers as penaltyField.ts.
GOAL_LINE = 11.0
GOAL_HALF_WIDTH = 3.66
GOAL_HEIGHT = 2.44
POST_RADIUS = 0.06
BALL_RADIUS = 0.13
GOALKEEPER_LINE = GOAL_LINE - 0.4
AD_BOARDS_LINE = GOAL_LINE + 4.5

for data_blocks in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.cameras, bpy.data.lights, bpy.data.collections):
    for data_block in list(data_blocks):
        data_blocks.remove(data_block)
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
random.seed(105)
noise = numpy.random.default_rng(105)

# ------------------------------------------------------------------ materials


def linear(hex_color):
    values = numpy.array([int(hex_color[index:index + 2], 16) for index in (1, 3, 5)]) / 255
    return numpy.where(values <= 0.04045, values / 12.92, ((values + 0.055) / 1.055) ** 2.4)


def new_material(name, hex_color="#ffffff", roughness=0.8, unlit=False, image=None, transparent=False):
    """unlit: the color is already the final one (it becomes a MeshBasicMaterial)."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    shader = tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*linear(hex_color), 1)
    shader.inputs["Roughness"].default_value = roughness
    if image:
        texture = tree.nodes.new("ShaderNodeTexImage")
        texture.image = image
        tree.links.new(texture.outputs["Color"], shader.inputs["Base Color"])
        if transparent:
            tree.links.new(texture.outputs["Alpha"], shader.inputs["Alpha"])
    if transparent:
        material.surface_render_method = "BLENDED"
        material.use_backface_culling = False
    else:
        material.use_backface_culling = True
    material["unlit"] = unlit
    return material


def painted_image(name, pixels, extension):
    """pixels: (height, width, 3 or 4) sRGB values from 0 to 1, first row at the top."""
    height, width, channels = pixels.shape
    full = numpy.ones((height, width, 4))
    full[:, :, :channels] = pixels
    canvas = bpy.data.images.new(name, width, height, alpha=channels == 4)
    canvas.pixels.foreach_set(full[::-1].astype(numpy.float32).ravel())
    canvas.file_format = extension
    with tempfile.TemporaryDirectory() as directory:
        path = os.path.join(directory, name)
        canvas.save(filepath=path, quality=72) if extension == "JPEG" else canvas.save(filepath=path)
        with open(path, "rb") as file:
            encoded_picture = file.read()
    bpy.data.images.remove(canvas)
    # The picture lives inside the .blend and never knows a path: Blender would save the folder of the temporary file.
    image = bpy.data.images.new(name, width, height, alpha=channels == 4)
    image.pack(data=encoded_picture, data_len=len(encoded_picture))
    image.source = "FILE"
    return image


# ----------------------------------------------------------------- mesh parts


class Patchwork:
    """Collects painted polygons that end up in a single mesh."""

    def __init__(self):
        self.vertices, self.faces, self.colors, self.coordinates = [], [], [], []

    def add(self, vertices, faces, colors, coordinates=None):
        start = len(self.vertices)
        vertices = [tuple(vertex) for vertex in vertices]
        self.vertices += vertices
        self.faces += [[start + index for index in face] for face in faces]
        colors = numpy.asarray(colors, dtype=float)
        self.colors += (numpy.tile(colors, (len(vertices), 1)) if colors.ndim == 1 else colors).tolist()
        self.coordinates += coordinates if coordinates is not None else [(0.0, 0.0)] * len(vertices)

    def add_box(self, low, high, color, bottom_shade=1.0):
        corners = [(x, y, z) for z in (low[2], high[2]) for y in (low[1], high[1]) for x in (low[0], high[0])]
        faces = [(0, 1, 5, 4), (1, 3, 7, 5), (3, 2, 6, 7), (2, 0, 4, 6), (4, 5, 7, 6)]
        for face in faces:  # flat sides: every one has its own corners
            shade = [bottom_shade if index < 4 else 1.0 for index in face]
            self.add([corners[index] for index in face], [(0, 1, 2, 3)], numpy.outer(shade, color))

    def build(self, name, material, parent, smooth=False, with_coordinates=False, **properties):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces)
        mesh.materials.append(material)
        set_colors(mesh, numpy.array(self.colors))
        if with_coordinates:
            layer = mesh.uv_layers.new(name="UVMap")
            layer.data.foreach_set("uv", [value for loop in mesh.loops for value in self.coordinates[loop.vertex_index]])
        mesh.polygons.foreach_set("use_smooth", [smooth] * len(mesh.polygons))
        mesh.update()
        return place_part(name, mesh, parent, **properties)


def place_part(name, mesh, parent, **properties):
    part = bpy.data.objects.new(name, mesh)
    parent.users_collection[0].objects.link(part)
    part.parent = parent
    for key, value in properties.items():
        part[key] = value
    return part


def new_group(name, location=(0, 0, 0)):
    """A collection in Blender and an empty node in the GLB that holds a whole piece of the scene."""
    collection = bpy.data.collections.new(name)
    scene.collection.children.link(collection)
    holder = bpy.data.objects.new(name, None)
    holder.empty_display_size = 0.2
    holder.location = location
    collection.objects.link(holder)
    return holder


def tube(patchwork, start, end, radius, color, sides=14, end_shade=None):
    start, end = Vector(start), Vector(end)
    turn = (end - start).to_track_quat("Z", "Y")
    rings = [[center + turn @ Vector((radius * math.cos(angle), radius * math.sin(angle), 0)) for angle in numpy.linspace(0, 2 * math.pi, sides, endpoint=False)] for center in (start, end)]
    faces = [(side, (side + 1) % sides, sides + (side + 1) % sides, sides + side) for side in range(sides)]
    faces += [tuple(reversed(range(sides))), tuple(range(sides, 2 * sides))]
    color = numpy.asarray(color)
    shades = numpy.ones(2 * sides) if end_shade is None else numpy.repeat([end_shade, 1.0], sides)
    patchwork.add(rings[0] + rings[1], faces, numpy.outer(shades, color))


# ----------------------------------------------------------------------- goal
# The net leans back a little; at the height of the shots it is 1.65 m behind the line, where the ball stops.
NET_TOP_DEPTH = 1.50
NET_BOTTOM_DEPTH = 1.80
NET_SQUARE = 0.20
NET_COLUMNS, NET_ROWS, NET_LAYERS = 36, 12, 8
goal = new_group("goal", (0, GOAL_LINE, 0))

frame = Patchwork()
post_x = GOAL_HALF_WIDTH + POST_RADIUS
bar_z = GOAL_HEIGHT + POST_RADIUS
for side in (-1, 1):
    tube(frame, (side * post_x, 0, 0), (side * post_x, 0, bar_z), POST_RADIUS, (1, 1, 1), 16, end_shade=0.62)
tube(frame, (-post_x - POST_RADIUS, 0, bar_z), (post_x + POST_RADIUS, 0, bar_z), POST_RADIUS, (1, 1, 1), 16)
goal_frame = frame.build("GoalFrame", new_material("goal_frame", "#f7f9fb", 0.35), goal, smooth=True)
back_frame = Patchwork()
thin = 0.026
for side in (-1, 1):
    x = side * post_x
    tube(back_frame, (x, 0, bar_z), (x, NET_TOP_DEPTH, bar_z), thin, (1, 1, 1), 8)
    tube(back_frame, (x, NET_BOTTOM_DEPTH, 0.02), (x, NET_TOP_DEPTH, bar_z), thin, (1, 1, 1), 8, end_shade=0.7)
    tube(back_frame, (x, 0, 0.02), (x, NET_BOTTOM_DEPTH, 0.02), thin, (0.8, 0.8, 0.8), 8)
tube(back_frame, (-post_x, NET_TOP_DEPTH, bar_z), (post_x, NET_TOP_DEPTH, bar_z), thin, (1, 1, 1), 8)
tube(back_frame, (-post_x, NET_BOTTOM_DEPTH, 0.02), (post_x, NET_BOTTOM_DEPTH, 0.02), thin, (0.8, 0.8, 0.8), 8)
back_frame.build("GoalBackFrame", new_material("goal_back_frame", "#aeb7c2", 0.5), goal, smooth=True)
for part in ("GoalFrame", "GoalBackFrame"):  # round sides, flat ends
    bpy.data.meshes[part].set_sharp_from_angle(angle=math.radians(50))


def net_depth(height):
    return NET_BOTTOM_DEPTH + (NET_TOP_DEPTH - NET_BOTTOM_DEPTH) * height / GOAL_HEIGHT


def build_net():
    """Back, sides and top in one mesh. The coordinates of the squares are in meters, so all squares have the same size."""
    net = Patchwork()

    def panel(rows, columns, point_of, coordinate_of):
        vertices, coordinates = [], []
        for row in range(rows + 1):
            for column in range(columns + 1):
                first, second = column / columns, row / rows
                vertices.append(point_of(first, second))
                coordinates.append(tuple(value / NET_SQUARE for value in coordinate_of(first, second)))
        width = columns + 1
        faces = [(row * width + column, row * width + column + 1, (row + 1) * width + column + 1, (row + 1) * width + column) for row in range(rows) for column in range(columns)]
        net.add(vertices, faces, (1, 1, 1), coordinates)

    full_width = 2 * GOAL_HALF_WIDTH + POST_RADIUS
    left = -full_width / 2

    def back_point(first, second):
        height = second * GOAL_HEIGHT
        slack = 0.05 * math.sin(math.pi * second) * (0.7 + 0.3 * math.sin(first * 6 * math.pi))
        return (left + first * full_width, net_depth(height) + slack, height)

    def top_point(first, second):
        sag = 0.05 * math.sin(math.pi * second) * min(1, 8 * first, 8 * (1 - first))
        return (left + first * full_width, second * NET_TOP_DEPTH, GOAL_HEIGHT - sag)

    panel(NET_ROWS, NET_COLUMNS, back_point, lambda first, second: (first * full_width, second * GOAL_HEIGHT))
    panel(NET_LAYERS, NET_COLUMNS, top_point, lambda first, second: (first * full_width, second * NET_TOP_DEPTH))
    for side in (-1, 1):
        def side_point(first, second, side=side):
            height = second * GOAL_HEIGHT
            slack = 0.05 * math.sin(math.pi * first) * math.sin(math.pi * second)
            return (side * (full_width / 2 - slack), first * net_depth(height), height)
        panel(NET_ROWS, NET_LAYERS, side_point, lambda first, second: (first * NET_BOTTOM_DEPTH, second * GOAL_HEIGHT))

    size, line = 64, 5
    texture = numpy.ones((size, size, 4))
    texture[:, :, 3] = 0.0
    texture[:line, :, 3] = texture[:, :line, 3] = 1.0
    material = new_material("goal_net", "#ffffff", 0.9, unlit=True, image=painted_image("net_squares", texture, "PNG"), transparent=True)
    return net.build("GoalNet", material, goal, with_coordinates=True)


goal_net = build_net()
surface = bmesh.new()  # the panels hang together: the seams move as one
surface.from_mesh(goal_net.data)
bmesh.ops.remove_doubles(surface, verts=surface.verts, dist=0.0005)
surface.to_mesh(goal_net.data)
surface.free()

# Where the ball of penaltyKickTypes.ts reaches the net: x and height.
NET_HITS = {"net_hit_left": (-2.88, 1.08), "net_hit_center": (0.0, 1.20), "net_hit_right": (2.88, 1.08)}
HIT_DEPTH = 0.55
HIT_RADIUS = 0.80
goal_net.shape_key_add(name="Basis", from_mix=False)
net_points = get_vertices(goal_net.data)
for key_name, (hit_x, hit_height) in NET_HITS.items():
    distance = numpy.hypot(net_points[:, 0] - hit_x, net_points[:, 2] - hit_height)
    depth_share = numpy.clip(net_points[:, 1] / 1.5, 0, 1)
    # tied to the frame: nothing moves at the grass, at the posts and at the bar
    freedom = (smoothstep(0.0, 0.45, net_points[:, 2]) * smoothstep(GOAL_HEIGHT + 0.02, GOAL_HEIGHT - 0.55, net_points[:, 2])
               * smoothstep(GOAL_HALF_WIDTH + 0.04, GOAL_HALF_WIDTH - 0.45, numpy.abs(net_points[:, 0])))
    pocket = numpy.exp(-(distance / HIT_RADIUS) ** 2) * 0.75 + numpy.exp(-(distance / 0.34) ** 2) * 0.25  # wide pull and a round bag
    moved = net_points.copy()
    moved[:, 1] += HIT_DEPTH * pocket * freedom * (depth_share > 0.98)
    # the rest of the net is pulled towards the ball
    pull = 0.10 * numpy.exp(-(distance / 1.4) ** 2) * depth_share * smoothstep(0.0, 0.3, net_points[:, 2])
    inner = smoothstep(GOAL_HALF_WIDTH + 0.05, GOAL_HALF_WIDTH - 0.02, numpy.abs(net_points[:, 0])) * smoothstep(GOAL_HEIGHT + 0.01, GOAL_HEIGHT - 0.05, net_points[:, 2])
    side_middle = numpy.sin(math.pi * numpy.clip(net_points[:, 1] / net_depth(net_points[:, 2]), 0, 1)) * numpy.sin(math.pi * numpy.clip(net_points[:, 2] / GOAL_HEIGHT, 0, 1))
    is_side = numpy.abs(net_points[:, 0]) > GOAL_HALF_WIDTH - 0.03
    moved[:, 0] += numpy.where(is_side, -numpy.sign(net_points[:, 0]) * 1.4 * pull * side_middle, (hit_x - net_points[:, 0]) * pull * inner)
    shape_key = goal_net.shape_key_add(name=key_name, from_mix=False)
    shape_key.data.foreach_set("co", moved.ravel())
    shape_key.value = 0.0

# ----------------------------------------------------------------------- ball


def build_ball():
    """The classic ball: 12 dark pentagons and 20 white hexagons with sunken seams (a truncated icosahedron)."""
    icosahedron = bmesh.new()
    bmesh.ops.create_icosphere(icosahedron, subdivisions=1, radius=1.0)
    panels = []
    for vertex in icosahedron.verts:
        panels.append((True, [vertex.co + (edge.other_vert(vertex).co - vertex.co) / 3 for edge in vertex.link_edges]))
    for face in icosahedron.faces:
        corners = [corner.co for corner in face.verts]
        panels.append((False, [corners[index] + (corners[other] - corners[index]) / 3 for index in range(3) for other in range(3) if other != index]))
    icosahedron.free()
    ball = Patchwork()
    # (share from the middle to the border, height over the ball, tone)
    rings = ((0.52, 1.000, 1.0), (0.90, 0.998, 1.0), (1.0, 0.972, 0.30))
    for is_dark, corners in panels:
        middle = sum(corners, Vector()) / len(corners)
        normal = middle.normalized()
        across = (corners[0] - middle).normalized()
        upward = normal.cross(across)
        corners = sorted(corners, key=lambda corner: math.atan2((corner - middle).dot(upward), (corner - middle).dot(across)))
        border = [corner.lerp(corners[(index + 1) % len(corners)], step / 3) for index, corner in enumerate(corners) for step in range(3)]
        color = linear("#1d2029") if is_dark else linear("#fbfbfb")
        vertices, colors = [normal * BALL_RADIUS], [color]
        for share, height, tone in rings:
            for point in border:
                vertices.append(middle.lerp(point, share).normalized() * BALL_RADIUS * height)
                colors.append(color * tone if is_dark else color * (tone if tone == 1 else 0.42))
        count = len(border)
        faces = [(0, 1 + index, 1 + (index + 1) % count) for index in range(count)]
        for ring in range(len(rings) - 1):
            inner, outer = 1 + ring * count, 1 + (ring + 1) * count
            faces += [(inner + index, outer + index, outer + (index + 1) % count, inner + (index + 1) % count) for index in range(count)]
        ball.add(vertices, faces, numpy.array(colors))
    return ball


ball_group = new_group("ball", (0, 0, BALL_RADIUS))
build_ball().build("Ball", new_material("ball", "#ffffff", 0.35), ball_group, smooth=True)

# ---------------------------------------------------------------------- pitch
pitch = new_group("pitch")
STRIPE_DEPTH = 2.75
PITCH_HALF_WIDTH = 34.0
PITCH_NEAR, PITCH_FAR = -11.0, 22.0
LINE_WIDTH = 0.12
LINE_HEIGHT = 0.006
GRASS_TILE = 2.0  # meters one copy of the grass texture covers


def grass_texture(size=512):
    """Blades and soft spots that repeat without a border. It multiplies the painted color."""
    frequencies = numpy.fft.fftfreq(size)[:, None], numpy.fft.fftfreq(size)[None, :]

    def cloud(width_x, width_y):
        waves = numpy.fft.fft2(noise.standard_normal((size, size)))
        waves *= numpy.exp(-2 * (math.pi ** 2) * ((frequencies[1] * width_x) ** 2 + (frequencies[0] * width_y) ** 2))
        values = numpy.fft.ifft2(waves).real
        return values / values.std()

    values = 0.90 + 0.040 * cloud(1.2, 4.2) + 0.022 * cloud(18, 18)
    return numpy.clip(numpy.stack([values * 1.0, values, values * 0.97], axis=-1), 0, 1)


grass = Patchwork()
GRASS_COLORS = (linear("#4cae35"), linear("#3f9b2b"))
columns = numpy.linspace(-PITCH_HALF_WIDTH, PITCH_HALF_WIDTH, 13)
for stripe in range(round((PITCH_NEAR - GOAL_LINE) / STRIPE_DEPTH), round((PITCH_FAR - GOAL_LINE) / STRIPE_DEPTH)):
    near = GOAL_LINE + stripe * STRIPE_DEPTH
    vertices = [(x, y, 0) for y in (near, near + STRIPE_DEPTH) for x in columns]
    # the light falls off towards the stands and the sides
    shades = [(1 - 0.30 * float(smoothstep(GOAL_LINE - 2, PITCH_FAR - 4, y))) * (1 - 0.22 * float(smoothstep(9, 30, abs(x)))) for x, y, _ in vertices]
    count = len(columns)
    faces = [(index, index + 1, count + index + 1, count + index) for index in range(count - 1)]
    grass.add(vertices, faces, numpy.outer(shades, GRASS_COLORS[stripe % 2]), [(x / GRASS_TILE, y / GRASS_TILE) for x, y, _ in vertices])
grass.build("PitchGrass", new_material("grass", "#ffffff", 0.95, unlit=True, image=painted_image("grass", grass_texture(), "JPEG")), pitch, with_coordinates=True)

lines = Patchwork()
LINE_COLOR = linear("#f3f8ee")


def paint_rectangle(left, right, near, far):
    lines.add([(left, near, LINE_HEIGHT), (right, near, LINE_HEIGHT), (right, far, LINE_HEIGHT), (left, far, LINE_HEIGHT)], [(0, 1, 2, 3)], LINE_COLOR)


paint_rectangle(-PITCH_HALF_WIDTH, PITCH_HALF_WIDTH, GOAL_LINE - LINE_WIDTH / 2, GOAL_LINE + LINE_WIDTH / 2)
for half_width, depth in ((9.16, 5.5), (20.16, 16.5)):  # goal area and penalty area, official sizes
    near = GOAL_LINE - depth
    paint_rectangle(-half_width, half_width, near, near + LINE_WIDTH)
    for left in (-half_width, half_width - LINE_WIDTH):
        paint_rectangle(left, left + LINE_WIDTH, near + LINE_WIDTH, GOAL_LINE - LINE_WIDTH / 2)
spot = [(0.11 * math.cos(angle), 0.11 * math.sin(angle), LINE_HEIGHT) for angle in numpy.linspace(0, 2 * math.pi, 20, endpoint=False)]
lines.add(spot, [tuple(range(20))], LINE_COLOR)
arc_reach = math.acos(5.5 / 9.15)  # the part of the circle outside of the penalty area
arc = numpy.linspace(-math.pi / 2 - arc_reach, -math.pi / 2 + arc_reach, 33)
lines.add([(radius * math.cos(angle), radius * math.sin(angle), LINE_HEIGHT) for radius in (9.15 - LINE_WIDTH, 9.15) for angle in arc],
          [(33 + index, 34 + index, index + 1, index) for index in range(32)], LINE_COLOR)
lines.build("PitchLines", new_material("pitch_line", "#ffffff", 0.9, unlit=True), pitch)

# -------------------------------------------------------------------- stadium
stadium = new_group("stadium", (0, AD_BOARDS_LINE, 0))
BOARD_WIDTH, BOARD_COUNT, BOARD_HEIGHT = 6.0, 11, 0.85
STAND_HALF_WIDTH = 36.0
ROW_COUNT, ROW_DEPTH, ROW_RISE = 12, 0.78, 0.50
FIRST_ROW = (1.5, 0.95)  # distance behind the boards, height

boards = Patchwork()
BOARD_BLUE = linear("#0f5795")


def add_text(text, left, bottom, height, color, line):
    curve = bpy.data.curves.new("BoardText", "FONT")
    curve.body = text
    curve.resolution_u = 4
    curve.offset = 0.022  # bold
    holder = bpy.data.objects.new("BoardText", curve)
    scene.collection.objects.link(holder)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(holder.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    points = get_vertices(mesh)
    scale = height / (points[:, 1].max() - points[:, 1].min())
    points = (points - points.min(axis=0)) * scale
    if left is not None:
        boards.add([(left + x, line, bottom + z) for x, z, _ in points], [tuple(polygon.vertices) for polygon in mesh.polygons], color)
    width = points[:, 0].max()
    bpy.data.objects.remove(holder)
    bpy.data.curves.remove(curve)
    bpy.data.meshes.remove(mesh)
    return width


name_widths = [add_text(text, None, 0, 0.46, (1, 1, 1), 0) for text in ("BRAZUCA", "GOL")]
for board in range(BOARD_COUNT):
    left = (board - BOARD_COUNT / 2) * BOARD_WIDTH
    boards.add_box((left + 0.02, 0, 0), (left + BOARD_WIDTH - 0.02, 0.10, BOARD_HEIGHT), BOARD_BLUE, bottom_shade=0.6)
    start = left + (BOARD_WIDTH - sum(name_widths) - 0.10) / 2
    add_text("BRAZUCA", start, 0.20, 0.46, linear("#ffffff"), -0.02)
    add_text("GOL", start + name_widths[0] + 0.10, 0.20, 0.46, linear("#ffd539"), -0.02)
boards.build("AdBoards", new_material("ad_board", "#ffffff", 0.7, unlit=True), stadium)

stand = Patchwork()
crowd = Patchwork()
STEP_FRONT, STEP_TOP = linear("#22304f"), linear("#33456b")
CROWD_COLORS = [linear(value) for value in ("#f2c21a", "#2f8d10", "#e8ecf4", "#e8ecf4", "#1c3fae", "#b3122b", "#d9772b", "#26324d", "#5d7fb8")]
HEAD_COLORS = [linear(value) for value in ("#e0ab86", "#c98d66", "#9a6644", "#6b432c")]
NIGHT_TONE = linear("#1a2540")


def distant(color):
    """The crowd is only the background: its colors must not compete with the players and the ball."""
    return (color * 0.62 + NIGHT_TONE * 0.38) * 0.72


CROWD_COLORS, HEAD_COLORS = [distant(color) for color in CROWD_COLORS], [distant(color) for color in HEAD_COLORS]
SEAT_WIDTH = 0.62


def add_fan(x, y, z, shade):
    """Seen from far away and only from the front: a tapered body and a round head, 9 triangles."""
    half, height = 0.19 * random.uniform(0.9, 1.1), random.uniform(0.52, 0.66)
    has_arms_up = random.random() < 0.16
    shirt = random.choice(CROWD_COLORS) * shade
    crowd.add([(x - half * 0.8, y, z), (x + half * 0.8, y, z), (x + half, y, z + height * 0.8), (x + half * 0.5, y, z + height), (x - half * 0.5, y, z + height), (x - half, y, z + height * 0.8)],
              [(0, 1, 2, 3, 4, 5)], numpy.outer((0.55, 0.55, 1, 1, 1, 1), shirt))
    head = [(x + 0.105 * math.cos(angle), y - 0.02, z + height + 0.09 + 0.125 * math.sin(angle)) for angle in numpy.linspace(0, 2 * math.pi, 7, endpoint=False)]
    skin = random.choice(HEAD_COLORS) * shade
    crowd.add(head, [tuple(range(7))], skin)
    if has_arms_up:
        for side in (-1, 1):
            shoulder, hand = Vector((x + side * half * 0.8, y - 0.01, z + height * 0.82)), Vector((x + side * half * 1.75, y - 0.01, z + height + 0.34))
            crowd.add([shoulder - Vector((0.05, 0, 0)), shoulder + Vector((0.05, 0, 0)), hand + Vector((0.035, 0, 0)), hand - Vector((0.035, 0, 0))], [(0, 1, 2, 3)], [shirt, shirt, skin, skin])


STAND_BEND = 0.10
bend_x = 22.0  # from here the stand turns towards the pitch
for row in range(ROW_COUNT):
    depth, height = FIRST_ROW[0] + row * ROW_DEPTH, FIRST_ROW[1] + row * ROW_RISE
    shade = 0.80 - 0.42 * (row / (ROW_COUNT - 1)) ** 1.3  # darker under the roof
    stand_x_values = (-STAND_HALF_WIDTH, -bend_x, bend_x, STAND_HALF_WIDTH)
    stand_y_values = [depth - max(0.0, abs(x) - bend_x) * STAND_BEND for x in stand_x_values]
    for index in range(3):
        x_pair, y_pair = stand_x_values[index:index + 2], stand_y_values[index:index + 2]
        front = [(x_pair[0], y_pair[0], height - ROW_RISE), (x_pair[1], y_pair[1], height - ROW_RISE), (x_pair[1], y_pair[1], height), (x_pair[0], y_pair[0], height)]
        stand.add(front, [(0, 1, 2, 3)], numpy.outer((0.55, 0.55, 1, 1), STEP_FRONT * shade))
        top = [front[3], front[2], (x_pair[1], y_pair[1] + ROW_DEPTH, height), (x_pair[0], y_pair[0] + ROW_DEPTH, height)]
        stand.add(top, [(0, 1, 2, 3)], numpy.outer((1, 1, 0.5, 0.5), STEP_TOP * shade))
    seat_count = round(2 * STAND_HALF_WIDTH / SEAT_WIDTH)
    for seat in range(seat_count):
        x = -STAND_HALF_WIDTH + (seat + 0.5 + 0.5 * (row % 2)) * SEAT_WIDTH + random.uniform(-0.06, 0.06)
        is_aisle = abs((x + 5.5) % 11 - 5.5) > 5.0
        if is_aisle or abs(x) > STAND_HALF_WIDTH - 0.3 or random.random() < 0.10:
            continue
        add_fan(x, depth - max(0.0, abs(x) - bend_x) * STAND_BEND + 0.30, height, shade * random.uniform(0.88, 1.08))
top_height = FIRST_ROW[1] + (ROW_COUNT - 1) * ROW_RISE
top_depth = FIRST_ROW[0] + ROW_COUNT * ROW_DEPTH
night, roof = linear("#0e1729"), linear("#1b2948")
stand.add([(-STAND_HALF_WIDTH, top_depth, top_height - 0.2), (STAND_HALF_WIDTH, top_depth, top_height - 0.2), (STAND_HALF_WIDTH, top_depth, top_height + 2.6), (-STAND_HALF_WIDTH, top_depth, top_height + 2.6)],
          [(0, 1, 2, 3)], numpy.outer((1, 1, 0.6, 0.6), night))
for low, high, front_shade in (((-STAND_HALF_WIDTH, top_depth - 5.2, top_height + 2.35), (STAND_HALF_WIDTH, top_depth + 0.3, top_height + 2.95), 0.75),):
    stand.add_box(low, high, roof, bottom_shade=front_shade)
    stand.add([(low[0], high[1], low[2]), (high[0], high[1], low[2]), (high[0], low[1], low[2]), (low[0], low[1], low[2])], [(0, 1, 2, 3)], night * 0.7)  # seen from below
lamp_color = linear("#fff6d2")
for x in numpy.arange(-30, 31, 6.0):  # lamps along the edge of the roof
    stand.add_box((x - 0.8, top_depth - 5.32, top_height + 2.47), (x + 0.8, top_depth - 5.2, top_height + 2.80), lamp_color)
for x in numpy.arange(-STAND_HALF_WIDTH + 3, STAND_HALF_WIDTH, 11.0):  # pillars
    stand.add_box((x - 0.10, top_depth - 0.4, top_height - 0.3), (x + 0.10, top_depth - 0.2, top_height + 2.4), roof * 0.8)
stand.build("Stand", new_material("stand", "#ffffff", 0.9, unlit=True), stadium)
crowd.build("Crowd", new_material("crowd", "#ffffff", 0.9, unlit=True), stadium)

# ----------------------------------------------------------------- goalkeeper
# The avatar itself with one option per slot, fewer triangles (he is far away) and his own kit.
KEEPER_SLOTS = {"body": "base", "shirt": "untucked", "socks": "knee", "boots": "boot_01", "eyes": "eye_01", "eyebrows": "eyebrow_01",
                "nose": "nose_01", "ears": "ear_01", "mouth": "mouth_01", "hair": "hair_buzz"}
# He has long sleeves and no crest. His hair is made below.
LEFT_OUT = ("ArmSkin", "SleeveCuff", "CollarCrest", "BootStitch", "HairBuzz")
# The eyes and the mouth are thin layers over the head: with fewer triangles the head would come through them.
FACE_LAYERS = ("Eye", "Iris", "Pupil", "Mouth", "Brow")
FACE_LAYER_LIFT = 0.0018
# first letters of the part: triangles of every piece. Without an entry it keeps all of them.
TRIANGLES = {"Torso": 1700, "CollarTrim": 420, "CollarNumberBack": 260, "ShortsWaist": 1300, "ShortsTrimSide": 220, "ShortsTrim": 560,
             "LegSkin": 260, "SockOverKneeBand": 220, "SockOverKnee": 460, "BootStudTip": 90, "BootStud": 130, "BootSole": 280, "BootLace": 330, "BootTongueBase": 90,
             "BootTongue": 90, "BootHeelTab": 50, "BootHeel": 120, "BootStripe": 160, "Boot": 620, "Head": 4500, "Ear": 560, "Nose": 420, "Neck": 320, "Brow": 200, "HairFade": 1500}
KEEPER_MATERIALS = {"shirt": "gk_shirt", "shorts": "gk_shorts", "sock": "gk_sock", "shirt_trim": "gk_trim", "shorts_trim": "gk_trim", "sock_band": "gk_trim"}
KEEPER_COLORS = {"gk_shirt": "#f2b705", "gk_shorts": "#1d1f26", "gk_sock": "#f2b705", "gk_trim": "#1d1f26", "gk_glove": "#f4f6f8", "number": "#1d1f26",
                 "skin": "#d9a07a", "hair": "#2a1a12", "hair_fade": "#2a1a12", "brow": "#2a1a12", "iris": "#6b4a2c", "boot": "#22252d", "boot_accent": "#f4f6f8", "boot_lace": "#f4f6f8"}

goalkeeper = new_group("goalkeeper", (0, GOALKEEPER_LINE, 0))
keeper_collection = goalkeeper.users_collection[0]
wanted_collections = [f"slot:{slot_name}:{option}" for slot_name, option in KEEPER_SLOTS.items()]
with bpy.data.libraries.load(AVATAR_BLEND, link=False) as (available, loaded):
    missing = set(wanted_collections) - set(available.collections)
    assert not missing, f"avatar.blend has no {missing}"
    loaded.collections = wanted_collections
    loaded.objects = ["AvatarArmature"]
armature_object = loaded.objects[0]
keeper_collection.objects.link(armature_object)
armature_object.name = armature_object.data.name = "GoalkeeperArmature"
armature_object.animation_data_clear()
for action in list(bpy.data.actions):
    bpy.data.actions.remove(action)
for pose_bone in armature_object.pose.bones:
    pose_bone.matrix_basis = Matrix.Identity(4)
sources = [(source, collection.name.split(":")[1:]) for collection in loaded.collections for source in collection.objects]
for collection in loaded.collections:
    scene.collection.children.link(collection)
    collection.hide_viewport = False
bpy.context.view_layer.update()
bones = armature_object.data.bones


def apply_decimation(part, triangle_count):
    current = sum(len(polygon.vertices) - 2 for polygon in part.data.polygons)
    if current <= triangle_count:
        return
    modifier = part.modifiers.new("Decimate", "DECIMATE")
    modifier.ratio = triangle_count / current
    with bpy.context.temp_override(object=part, active_object=part):
        bpy.ops.object.modifier_apply(modifier=modifier.name)


def body_mesh(source):
    """A copy of a part of the avatar in the space of the resting body, without shapes and without shared data."""
    part = source.copy()
    part.data = source.data.copy()
    keeper_collection.objects.link(part)
    part.shape_key_clear()
    part.modifiers.clear()
    part.parent = None
    part.matrix_world = Matrix.Identity(4)
    if part.data.has_custom_normals:
        part.data.attributes.remove(part.data.attributes["custom_normal"])
    part.data.transform(source.matrix_world)
    if source.matrix_world.determinant() < 0:
        part.data.flip_normals()
    if source.parent_type == "BONE":  # everything is skinned, so the pieces of one material can be one mesh
        part.vertex_groups.clear()
        part.vertex_groups.new(name=source.parent_bone).add(range(len(part.data.vertices)), 1.0, "REPLACE")
    return part


pieces = {}  # (slot, option, material, name of the mesh) -> parts
arm_sources = {}
short_sleeves = []
for source, (slot_name, option) in sources:
    prefix = source.name.split(".")[0]
    if prefix == "ArmSkin":
        arm_sources[1 if (source.matrix_world @ source.data.vertices[0].co).x > 0 else -1] = body_mesh(source)
    if prefix.startswith(LEFT_OUT) or source.type != "MESH":
        continue
    part = body_mesh(source)
    limit_name = next((name for name in TRIANGLES if prefix.startswith(name)), None)
    if limit_name:
        apply_decimation(part, TRIANGLES[limit_name])
    if prefix.startswith(FACE_LAYERS):
        set_vertices(part.data, get_vertices(part.data) - [0, FACE_LAYER_LIFT, 0])
    if prefix == "SleeveCloth":
        short_sleeves.append(part)
    source_material = source.data.materials[0].name.split(".")[0]
    material_name = KEEPER_MATERIALS.get(source_material, source_material)
    # these first letters mean something to createAvatar3dMaterial
    group_name = next((name for name in ("EyeShine", "MouthLips", "HairFade", "Head") if prefix.startswith(name)), None) or f"{slot_name.title()}_{material_name}"
    pieces.setdefault((slot_name, option, material_name, group_name), []).append(part)


def part_from_field(name, field, low, high, voxel, triangle_count, colors_of):
    vertices, faces = surface_nets(field, low, high, voxel)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(project_to_surface(field, vertices).tolist(), [], faces.tolist())
    mesh = decimate(mesh, triangle_count)
    set_colors(mesh, colors_of(get_vertices(mesh)))
    part = bpy.data.objects.new(name, mesh)
    keeper_collection.objects.link(part)
    return part


def copy_weights(part, source, place_of=lambda points: points, chosen=None):
    """Every point moves like the nearest point of another part. place_of: where to look for it. chosen: only these points."""
    tree = KDTree(len(source.data.vertices))
    for vertex in source.data.vertices:
        tree.insert(vertex.co, vertex.index)
    tree.balance()
    names = [group.name for group in source.vertex_groups]
    for name in names:
        if name not in part.vertex_groups:
            part.vertex_groups.new(name=name)
    points = place_of(get_vertices(part.data))
    for index in range(len(points)) if chosen is None else chosen.tolist():
        point = points[index]
        for group in part.vertex_groups:
            group.remove([index])
        shares = {}
        for _, nearest, distance in tree.find_n(point, 4):
            for element in source.data.vertices[nearest].groups:
                shares[element.group] = shares.get(element.group, 0) + element.weight / max(distance, 1e-4)
        strongest = sorted(shares.items(), key=lambda item: -item[1])[:4]
        total = sum(share for _, share in strongest)
        for group_index, share in strongest:
            part.vertex_groups[names[group_index]].add([index], share / total, "REPLACE")


# ---- long sleeves and gloves, in the space of the left arm: along it, forward and outward
shoulder, wrist = (numpy.array(bones[name].head_local) for name in ("arm_left", "hand_left"))
wrist_distance = float(numpy.linalg.norm(wrist - shoulder))
along_axis = (wrist - shoulder) / wrist_distance
forward_axis = numpy.array([0.0, -1.0, 0.0])
outward_axis = numpy.array([-along_axis[2], 0.0, along_axis[0]])
arm_axes = numpy.array([along_axis, forward_axis, outward_axis])


def to_arm(points):
    return (points - shoulder) @ arm_axes.T


def to_body(points):
    return points @ arm_axes + shoulder


SLEEVE_START, SHORT_SLEEVE_END, LONG_SLEEVE_END = 0.050, 0.158, 0.480
SLEEVE_STOPS = (0.050, 0.110, 0.165, 0.235, 0.300, 0.390, 0.480)
SLEEVE_SIZES = (1.0, 0.95, 0.88, 0.83, 0.77, 0.70, 0.64)  # of the short sleeve, which is 0.065 thick


def make_long_sleeve(part, side, arm_source):
    """Stretches the short sleeve of the avatar down to the wrist, so it stays one piece of cloth from the shoulder."""
    surface = bmesh.new()  # the stretched part needs more points to bend at the elbow
    surface.from_mesh(part.data)
    end = shoulder * [side, 1, 1] + along_axis * [side, 1, 1] * SLEEVE_START
    stretched = [edge for edge in surface.edges if any((numpy.array(corner.co) - end) @ (along_axis * [side, 1, 1]) > 0 for corner in edge.verts)]
    bmesh.ops.subdivide_edges(surface, edges=stretched, cuts=1, use_grid_fill=True)
    surface.to_mesh(part.data)
    surface.free()
    points = to_arm(get_vertices(part.data) * [side, 1, 1])
    share = numpy.clip((points[:, 0] - SLEEVE_START) / (SHORT_SLEEVE_END - SLEEVE_START), 0, 1)
    is_long = share > 0
    along = SLEEVE_START + share * (SHORT_SLEEVE_END - SLEEVE_START) + (LONG_SLEEVE_END - SHORT_SLEEVE_END) * share ** 1.3
    points[:, 0] = numpy.where(is_long, along, points[:, 0])
    angle = numpy.arctan2(points[:, 2], points[:, 1])
    crease = 0.0020 * numpy.sin(along * 150 + 1.3 * numpy.sin(angle * 2)) + 0.0025 * numpy.sin(along * 210 + angle) * numpy.exp(-((along - 0.24) / 0.05) ** 2)
    crease *= smoothstep(0.10, 0.18, along)
    size = numpy.where(is_long, smooth_profile(SLEEVE_STOPS, SLEEVE_SIZES, along), 1.0) * (1 + crease / 0.05)
    points[:, 1:] *= size[:, None]
    set_vertices(part.data, to_body(points) * [side, 1, 1])
    old_colors = numpy.empty(len(points) * 4)
    part.data.color_attributes[0].data.foreach_get("color", old_colors)
    tone = numpy.clip((0.94 + 24 * crease) * (1 - 0.25 * smoothstep(0.44, 0.48, along)), 0, 1)
    blend = smoothstep(0.06, 0.12, along)[:, None]
    colors = old_colors.reshape(-1, 4)[:, :3] * (1 - blend) + numpy.outer(tone, numpy.ones(3)) * blend
    part.data.color_attributes.remove(part.data.color_attributes[0])
    set_colors(part.data, colors)
    copy_weights(part, arm_source, chosen=numpy.flatnonzero(along > 0.14))
    apply_decimation(part, 1900)


GLOVE_SCALE = 1.42
FINGER_SPREAD = 1.22
finger_paths = {name: [bones[f"{name}_{part}_left"].head_local for part in ("base", "middle")] + [bones[f"{name}_{part}_left"].tail_local for part in (("middle", "tip") if name != "little" else ("middle",))]
                for name in ("index", "middle", "little")}
finger_paths = {name: to_arm(numpy.array([list(joint) for joint in path])) for name, path in finger_paths.items()}
thumb_path = to_arm(numpy.array([list(bones[f"thumb_{part}_left"].head_local) for part in ("base", "middle", "tip")] + [list(bones["thumb_tip_left"].tail_local)]))
between = numpy.array([0, 0.009, 0])  # one bone moves the middle and the ring finger, it is between both
finger_paths["ring"] = finger_paths["middle"] - between
finger_paths["middle"] = finger_paths["middle"] + between
finger_paths["little"] = numpy.vstack([finger_paths["little"], 2 * finger_paths["little"][-1] - finger_paths["little"][-2]])


def to_glove(points):
    """The glove is larger than the hand: around the wrist, and wider across the fingers."""
    offset = (points - [wrist_distance, 0, 0]) * GLOVE_SCALE
    return offset * [1, FINGER_SPREAD, 1] + [wrist_distance, 0, 0]


def from_glove(points):
    offset = (points - [wrist_distance, 0, 0]) / [1, FINGER_SPREAD, 1]
    return offset / GLOVE_SCALE + [wrist_distance, 0, 0]


def glove_field(points):
    palm = ellipsoid_field(points, (wrist_distance + 0.050, 0.0, 0.0), (0.074, 0.064, 0.034))
    glove = palm
    for path in finger_paths.values():
        path = to_glove(path)
        finger = numpy.min([capsule_field(points, start, end, 0.0200, 0.0195) for start, end in zip(path, path[1:])], axis=0)
        glove = smooth_union(glove, finger, 0.008)
    path = to_glove(thumb_path)
    thumb = numpy.min([capsule_field(points, start, end, 0.0215, 0.0200) for start, end in zip(path, path[1:])], axis=0)
    glove = smooth_union(glove, thumb, 0.010)
    cuff_radius = 0.0475 + 0.004 * numpy.exp(-((points[:, 0] - wrist_distance + 0.026) / 0.020) ** 4)  # strap
    cuff = numpy.maximum(numpy.hypot(points[:, 1], points[:, 2]) - cuff_radius, numpy.abs(points[:, 0] - wrist_distance + 0.022) - 0.042)
    return smooth_union(glove, cuff, 0.022)


def glove_colors(points):
    """White back, gray palm and a dark strap: they multiply the color the frontend gives to gk_glove."""
    points = to_arm(points * [numpy.sign(points[:, 0].mean()), 1, 1])
    palm = smoothstep(-0.004, -0.014, points[:, 2]) * smoothstep(wrist_distance + 0.005, wrist_distance + 0.02, points[:, 0])
    strap = numpy.exp(-((points[:, 0] - wrist_distance + 0.026) / 0.019) ** 6)
    grooves = numpy.zeros(len(points))
    for path in finger_paths.values():
        grooves = numpy.maximum(grooves, 1 - smoothstep(0.010, 0.018, numpy.abs(points[:, 1] - to_glove(path)[1][1])))
    grooves = (1 - grooves) * smoothstep(wrist_distance + 0.088, wrist_distance + 0.115, points[:, 0])
    return ((1 - 0.42 * palm) * (1 - 0.93 * strap) * (1 - 0.35 * grooves))[:, None] * numpy.ones(3)


for side in (1, -1):
    arm_source = arm_sources[side]
    short_sleeve = next(part for part in short_sleeves if get_vertices(part.data)[:, 0].mean() * side > 0)
    make_long_sleeve(short_sleeve, side, arm_source)

    def side_field(points, side=side):
        return glove_field(to_arm(points * [side, 1, 1]))

    corners = to_body(numpy.array([(wrist_distance + along, forward, outward) for along in (-0.08, 0.24) for forward in (-0.11, 0.16) for outward in (-0.09, 0.06)])) * [side, 1, 1]
    glove = part_from_field("Glove", side_field, corners.min(axis=0), corners.max(axis=0), 0.0045, 1600, glove_colors)
    copy_weights(glove, arm_source, lambda points, side=side: to_body(from_glove(to_arm(points * [side, 1, 1]))) * [side, 1, 1])
    pieces.setdefault(("body", "base", "gk_glove", "Gloves"), []).append(glove)
    bpy.data.objects.remove(arm_source)

# ---- short, simple hair: a cap a few millimeters over the shaved film of the buzz cut
hair_film = pieces[("hair", "hair_buzz", "hair_fade", "HairFade")][0]
hair_cap = hair_film.copy()
hair_cap.data = hair_film.data.copy()
keeper_collection.objects.link(hair_cap)
film_colors = numpy.empty(len(hair_cap.data.vertices) * 4)
hair_cap.data.color_attributes[0].data.foreach_get("color", film_colors)
density = film_colors.reshape(-1, 4)[:, 3]
points = get_vertices(hair_cap.data)
normals = numpy.empty(len(points) * 3)
hair_cap.data.vertices.foreach_get("normal", normals)
normals = normals.reshape(-1, 3)
set_vertices(hair_film.data, points + normals * 0.0015)
thickness = 0.015 * smoothstep(0.40, 1.0, density) - 0.005
set_vertices(hair_cap.data, points + normals * thickness[:, None])
hair_cap.data.color_attributes.remove(hair_cap.data.color_attributes[0])
set_colors(hair_cap.data, numpy.outer(0.75 + 0.25 * smoothstep(0.0, 0.010, thickness), numpy.ones(3)))
pieces[("hair", "hair_buzz", "hair", "HairKeeper")] = [hair_cap]


def number_picture(width=128, height=108):
    """A white 1: the material gives the color. The frontend can put its own picture (createShirtNumberTexture)."""
    fine = 4
    rows, places = numpy.mgrid[0:height * fine, 0:width * fine] / fine
    stem = (numpy.abs(places - 66) < 10) & (rows > 10) & (rows < 98)
    foot = (numpy.abs(places - 66) < 25) & (rows > 82) & (rows < 98)
    slope = rows + (places - 56) * 0.75
    flag = (places > 38) & (places < 66) & (slope > 10) & (slope < 32) & (rows > 10)
    picture = numpy.ones((height, width, 4))
    picture[:, :, 3] = (stem | foot | flag).reshape(height, fine, width, fine).mean(axis=(1, 3))
    return painted_image("goalkeeper_number", picture, "PNG")


# ---- one mesh per slot and material
keeper_materials = {}
for (slot_name, option, material_name, group_name), parts in pieces.items():
    if material_name not in keeper_materials:
        old_material = bpy.data.materials.get(material_name)
        if old_material:
            old_material.name = f"avatar_{material_name}"
        color = KEEPER_COLORS.get(material_name)
        if material_name == "number":
            material = new_material("number", color, 0.6, image=number_picture(), transparent=True)
        else:
            material = new_material(material_name, color or "#ffffff", 0.65, transparent=material_name == "hair_fade")
            if not color and old_material:
                material.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = old_material.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value
        keeper_materials[material_name] = material
    with bpy.context.temp_override(object=parts[0], active_object=parts[0], selected_objects=parts, selected_editable_objects=parts):
        bpy.ops.object.join()
    part = parts[0]
    part["part_name"] = group_name
    part.data.materials.clear()
    part.data.materials.append(keeper_materials[material_name])
    part.data.polygons.foreach_set("material_index", [0] * len(part.data.polygons))
    part.data.polygons.foreach_set("use_smooth", [True] * len(part.data.polygons))
    if material_name not in ("number", "brow"):
        while part.data.uv_layers:
            part.data.uv_layers.remove(part.data.uv_layers[0])
    for key in list(part.keys()):
        if key != "part_name":
            del part[key]
    part["slot"], part["option"] = slot_name, option
    part.parent = armature_object
    part.modifiers.new("Armature", "ARMATURE").object = armature_object
armature_object.parent = goalkeeper

for collection in loaded.collections:  # what was only needed to make him
    for source in list(collection.objects):
        bpy.data.objects.remove(source)
    bpy.data.collections.remove(collection)
bpy.data.orphans_purge(do_recursive=True)
for part in armature_object.children:  # now that the avatar does not use these names anymore
    part.name = part.data.name = part.pop("part_name")

# --------------------------------------------------------------------- export
bpy.context.view_layer.update()
report = {}
for holder in (goal, ball_group, pitch, stadium, goalkeeper):
    meshes = [part for part in holder.children_recursive if part.type == "MESH"]
    report[holder.name] = {"triangles": sum(len(polygon.vertices) - 2 for part in meshes for polygon in part.data.polygons), "meshes": len(meshes),
                           "parts": {part.name: [sum(len(polygon.vertices) - 2 for polygon in part.data.polygons), part.data.materials[0].name] for part in meshes}}

bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=SCENE_BLEND, compress=True)
# Blender saves folders of this computer too (where avatar.blend is, for example), and the repository is public.
clean_blend_file = runpy.run_path(os.path.join(SOURCE_DIRECTORY, "clean_blend_paths.py"))["clean_blend_file"]
if not clean_blend_file(SCENE_BLEND):
    raise RuntimeError("penalty-scene.blend still has paths of this computer: do not commit it.")

# The exporter only writes the alpha of the vertex colors when the material uses them.
for material in bpy.data.materials:
    tree = material.node_tree
    if material.name == "hair_fade":
        attribute = tree.nodes.new("ShaderNodeVertexColor")
        attribute.layer_name = "Color"
        tree.links.new(attribute.outputs["Color"], tree.nodes["Principled BSDF"].inputs["Base Color"])
        tree.links.new(attribute.outputs["Alpha"], tree.nodes["Principled BSDF"].inputs["Alpha"])

gather_attribute = getattr(primitive_attributes, "__gather_attribute")


def gather_compact_attribute(blender_primitive, attribute, export_settings):
    """Vertex colors in 8 bits, like in build_rig.py (the exporter writes 16)."""
    if not attribute.startswith("COLOR_"):
        return gather_attribute(blender_primitive, attribute, export_settings)
    colors = numpy.asarray(blender_primitive["attributes"][attribute]["data"], dtype=numpy.float32)
    if colors.shape[1] == 3:
        colors = numpy.column_stack([colors, numpy.ones(len(colors), dtype=numpy.float32)])
    colors = numpy.ascontiguousarray(numpy.round(numpy.clip(colors, 0, 1) * 255).astype(numpy.uint8))
    constants = primitive_attributes.gltf2_io_constants
    return {attribute: accessors.array_to_accessor(attribute, colors, export_settings, normalized=True, data_type=constants.DataType.Vec4, component_type=constants.ComponentType.UnsignedByte)}


# Bits kept per attribute, like in build_rig.py: the exporter's own 12 bits, shared by x, y and z, leave steps in the face and sink the lines.
EXPONENTIAL_BITS = {"POSITION": 16, "SK_POSITION": 14, "NORMAL": 9}
encode_attribute = MeshoptEncoder.encode_attribute
exporter_settings = (meshopt.EXP_FILTER_BITS, meshopt.ENCODE_EXP_SHARED_VECTOR)


def encode_compact_attribute(attribute_name, data, *arguments):
    if attribute_name == "WEIGHTS":
        data = (numpy.round(data * 256) / 256).astype(data.dtype)
    elif attribute_name.startswith("TEXCOORD"):
        data = (numpy.round(data * 4096) / 4096).astype(data.dtype)
    if attribute_name in EXPONENTIAL_BITS:
        meshopt.EXP_FILTER_BITS, meshopt.ENCODE_EXP_SHARED_VECTOR = EXPONENTIAL_BITS[attribute_name], meshopt.ENCODE_EXP_SHARED_COMPONENT
    try:
        return encode_attribute(attribute_name, data, *arguments)
    finally:
        meshopt.EXP_FILTER_BITS, meshopt.ENCODE_EXP_SHARED_VECTOR = exporter_settings


os.makedirs(os.path.dirname(EXPORT_PATH), exist_ok=True)
try:
    MeshoptEncoder.encode_attribute = staticmethod(encode_compact_attribute)
    setattr(primitive_attributes, "__gather_attribute", gather_compact_attribute)
    bpy.ops.export_scene.gltf(
        filepath=EXPORT_PATH,
        export_format="GLB",
        export_animations=False,
        export_morph=True,
        export_morph_normal=False,
        export_try_sparse_sk=False,
        export_skins=True,
        export_extras=True,
        export_apply=False,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_active_vertex_color_when_no_material=True,
        export_meshopt_compression_enable=True,
        export_meshopt_extension="EXT_meshopt_compression",
        export_cameras=False,
        export_lights=False,
    )
finally:  # the next export of this session must be a normal one, also after a failure
    MeshoptEncoder.encode_attribute = staticmethod(encode_attribute)
    setattr(primitive_attributes, "__gather_attribute", gather_attribute)


def finish_materials(path):
    """Marks the painted materials as unlit, and gives the color back to the number and the shaved hair (a picture and the alpha took its place)."""
    with open(path, "rb") as file:
        content = file.read()
    json_length = struct.unpack("<I", content[12:16])[0]
    document = json.loads(content[20:20 + json_length])
    for material in document["materials"]:
        if material.pop("extras", {}).get("unlit"):
            material["extensions"] = {"KHR_materials_unlit": {}}
        if material["name"] in ("hair_fade", "number"):
            material["pbrMetallicRoughness"]["baseColorFactor"] = [*linear(KEEPER_COLORS[material["name"]]).round(5).tolist(), 1]
            material["alphaMode"] = "BLEND"
    document["extensionsUsed"] = sorted({*document["extensionsUsed"], "KHR_materials_unlit"})
    text = json.dumps(document, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    rest = content[20 + json_length:]
    with open(path, "wb") as file:
        file.write(struct.pack("<4sII", b"glTF", 2, 20 + len(text) + len(rest)) + struct.pack("<I4s", len(text), b"JSON") + text + rest)


finish_materials(EXPORT_PATH)
report["bytes"] = os.path.getsize(EXPORT_PATH)
print("PENALTY_SCENE", json.dumps(report))
