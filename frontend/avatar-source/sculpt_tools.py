"""Procedural sculpting helpers used by build_avatar.py (loaded with exec, runs inside Blender).

Shapes are signed distance fields: functions that take an (N, 3) array of points and return N distances
(negative = inside). Fields blend smoothly into each other, which gives soft organic forms, and they also
provide exact normals and ambient occlusion. `mesh_from_field` turns a field into a light mesh.
"""
import math

import bmesh
import bpy
import numpy
from mathutils import Matrix, Vector

# ------------------------------------------------------------ field primitives


def smooth_union(first, second, blend):
    mix = numpy.clip(0.5 + 0.5 * (second - first) / blend, 0.0, 1.0)
    return second + (first - second) * mix - blend * mix * (1.0 - mix)


def smooth_intersection(first, second, blend):
    return -smooth_union(-first, -second, blend)


def smooth_subtraction(solid, removed, blend):
    return smooth_intersection(solid, -removed, blend)


def smoothstep(low, high, value):
    ratio = numpy.clip((value - low) / (high - low), 0.0, 1.0)
    return ratio * ratio * (3.0 - 2.0 * ratio)


def gaussian(points, center, radii):
    offset = (points - numpy.array(center)) / numpy.array(radii)
    return numpy.exp(-numpy.sum(offset * offset, axis=1))


def ellipsoid_field(points, center, radii, rotation=None):
    offset = points - numpy.array(center)
    if rotation is not None:
        offset = offset @ numpy.array(rotation)
    radii = numpy.array(radii)
    scaled = numpy.linalg.norm(offset / radii, axis=1)
    gradient = numpy.linalg.norm(offset / (radii * radii), axis=1)
    return scaled * (scaled - 1.0) / numpy.maximum(gradient, 1e-6)


def capsule_field(points, start, end, start_radius, end_radius):
    start = numpy.array(start, dtype=float)
    axis = numpy.array(end, dtype=float) - start
    ratio = numpy.clip(((points - start) @ axis) / (axis @ axis), 0.0, 1.0)
    distance = numpy.linalg.norm(points - start - ratio[:, None] * axis, axis=1)
    return distance - (start_radius + (end_radius - start_radius) * ratio)


def mirrored(points):
    """Fold the character's right side onto the left one (symmetric shapes)."""
    folded = points.copy()
    folded[:, 0] = numpy.abs(folded[:, 0])
    return folded


def smooth_profile(positions, values, query):
    """Monotone-ish smooth interpolation (Catmull-Rom) of values over increasing positions."""
    positions = numpy.asarray(positions, dtype=float)
    values = numpy.asarray(values, dtype=float)
    slopes = numpy.gradient(values, positions)
    query = numpy.clip(query, positions[0], positions[-1])
    index = numpy.clip(numpy.searchsorted(positions, query) - 1, 0, len(positions) - 2)
    width = positions[index + 1] - positions[index]
    ratio = (query - positions[index]) / width
    squared, cubed = ratio ** 2, ratio ** 3
    return ((2 * cubed - 3 * squared + 1) * values[index] + (cubed - 2 * squared + ratio) * width * slopes[index]
            + (-2 * cubed + 3 * squared) * values[index + 1] + (cubed - squared) * width * slopes[index + 1])


def field_gradient(field, points, step=0.0012):
    gradient = numpy.empty_like(points)
    for axis in range(3):
        offset = numpy.zeros(3)
        offset[axis] = step
        gradient[:, axis] = field(points + offset) - field(points - offset)
    return gradient / (2 * step)


def field_normals(field, points):
    gradient = field_gradient(field, points)
    return gradient / numpy.maximum(numpy.linalg.norm(gradient, axis=1, keepdims=True), 1e-9)


def project_to_surface(field, points, iterations=4, max_step=0.006):
    for _ in range(iterations):
        gradient = field_gradient(field, points)
        squared_length = numpy.maximum(numpy.sum(gradient * gradient, axis=1), 0.05)
        step = (field(points) / squared_length)[:, None] * gradient
        length = numpy.maximum(numpy.linalg.norm(step, axis=1, keepdims=True), 1e-12)
        points = points - step * numpy.minimum(1.0, max_step / length)
    return points


def front_surface_y(field, x_values, z_values, start_y=-0.4, end_y=0.1):
    """y of the first surface hit when looking at the character from the front."""
    x_values = numpy.atleast_1d(numpy.asarray(x_values, dtype=float))
    z_values = numpy.atleast_1d(numpy.asarray(z_values, dtype=float))
    samples = numpy.linspace(start_y, end_y, 260)
    result = numpy.full(len(x_values), end_y)
    found = numpy.zeros(len(x_values), dtype=bool)
    previous = None
    for sample in samples:
        distance = field(numpy.column_stack([x_values, numpy.full(len(x_values), sample), z_values]))
        if previous is not None:
            hit = (~found) & (distance <= 0) & (previous > 0)
            ratio = previous[hit] / (previous[hit] - distance[hit])
            result[hit] = sample - (samples[1] - samples[0]) * (1 - ratio)
            found |= hit
        previous = distance
    return result


def ambient_occlusion(field, points, normals, reach=0.045, strength=1.0):
    occlusion = numpy.zeros(len(points))
    # blended fields are not exact distances: normalize by the slope at the surface
    slope = numpy.maximum(numpy.linalg.norm(field_gradient(field, points), axis=1), 0.3)
    for step_index, weight in enumerate((0.5, 0.3, 0.2)):
        distance = reach * (step_index + 1) / 3
        free_space = numpy.clip(field(points + normals * distance) / (distance * slope), 0.0, 1.0)
        occlusion += weight * (1.0 - free_space)
    return numpy.clip(1.0 - strength * occlusion, 0.15, 1.0)


# ------------------------------------------------------------ field -> mesh


def surface_nets(field, minimum, maximum, voxel):
    """Quad mesh of the zero level of a field on a regular grid (naive surface nets)."""
    minimum = numpy.array(minimum, dtype=float)
    counts = numpy.ceil((numpy.array(maximum) - minimum) / voxel).astype(int) + 1
    axes = [minimum[axis] + voxel * numpy.arange(counts[axis]) for axis in range(3)]
    grid = numpy.stack(numpy.meshgrid(*axes, indexing="ij"), axis=-1).reshape(-1, 3)
    values = numpy.concatenate([field(chunk) for chunk in numpy.array_split(grid, max(1, len(grid) // 250000))])
    values = values.reshape(counts)
    cell_shape = tuple(counts - 1)
    position_sum = numpy.zeros(cell_shape + (3,))
    crossing_count = numpy.zeros(cell_shape)
    for axis in range(3):
        lower = numpy.take(values, range(counts[axis] - 1), axis=axis)
        upper = numpy.take(values, range(1, counts[axis]), axis=axis)
        crosses = (lower < 0) != (upper < 0)
        ratio = numpy.where(crosses, lower / numpy.where(lower == upper, 1.0, lower - upper), 0.0)
        others = [other for other in range(3) if other != axis]
        for first_offset in (0, 1):
            for second_offset in (0, 1):
                selection = [slice(None)] * 3
                selection[others[0]] = slice(first_offset, counts[others[0]] - 1 + first_offset)
                selection[others[1]] = slice(second_offset, counts[others[1]] - 1 + second_offset)
                edge_crosses = crosses[tuple(selection)]
                crossing_count += edge_crosses
                position_sum[..., axis] += ratio[tuple(selection)] * edge_crosses
                position_sum[..., others[0]] += first_offset * edge_crosses
                position_sum[..., others[1]] += second_offset * edge_crosses
    active = crossing_count > 0
    vertex_index = numpy.full(cell_shape, -1)
    vertex_index[active] = numpy.arange(active.sum())
    cells = numpy.argwhere(active)
    vertices = minimum + voxel * (cells + position_sum[active] / crossing_count[active][:, None])
    faces = []
    for axis in range(3):
        lower = numpy.take(values, range(counts[axis] - 1), axis=axis)
        upper = numpy.take(values, range(1, counts[axis]), axis=axis)
        next_axis, last_axis = (axis + 1) % 3, (axis + 2) % 3
        edges = numpy.argwhere((lower < 0) != (upper < 0))
        inside_first = lower[tuple(edges.T)] < 0
        valid = ((edges[:, next_axis] > 0) & (edges[:, last_axis] > 0)
                 & (edges[:, next_axis] < counts[next_axis] - 1) & (edges[:, last_axis] < counts[last_axis] - 1))
        edges, inside_first = edges[valid], inside_first[valid]
        corners = []
        for next_offset, last_offset in ((-1, -1), (0, -1), (0, 0), (-1, 0)):
            cell = edges.copy()
            cell[:, next_axis] += next_offset
            cell[:, last_axis] += last_offset
            corners.append(vertex_index[tuple(cell.T)])
        quads = numpy.column_stack(corners)
        quads[~inside_first] = quads[~inside_first][:, ::-1]
        faces.append(quads)
    return vertices, numpy.concatenate(faces)


def get_vertices(mesh):
    coordinates = numpy.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", coordinates)
    return coordinates.reshape(-1, 3)


def set_vertices(mesh, vertices):
    mesh.vertices.foreach_set("co", numpy.asarray(vertices, dtype=float).ravel())
    mesh.update()


def set_colors(mesh, colors):
    """colors: (N, 3) or (N, 4) linear multipliers stored as the COLOR_0 attribute."""
    colors = numpy.asarray(colors, dtype=float)
    if colors.shape[1] == 3:
        colors = numpy.column_stack([colors, numpy.ones(len(colors))])
    attribute = mesh.color_attributes.new("Color", "BYTE_COLOR", "POINT")
    attribute.data.foreach_set("color", numpy.clip(colors, 0, 1).ravel())
    mesh.color_attributes.active_color = attribute
    mesh.color_attributes.render_color_index = 0


def set_smooth_normals(mesh, normals=None):
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()
    if normals is not None:
        mesh.normals_split_custom_set_from_vertices(normals.tolist())


def decimate(mesh, triangle_count):
    """Adaptive collapse down to roughly triangle_count triangles (keeps detail where the surface bends)."""
    current = sum(len(polygon.vertices) - 2 for polygon in mesh.polygons)
    if current <= triangle_count:
        return mesh
    holder = bpy.data.objects.new("DecimateHolder", mesh)
    bpy.context.scene.collection.objects.link(holder)
    modifier = holder.modifiers.new("Decimate", "DECIMATE")
    modifier.ratio = triangle_count / current
    bpy.context.view_layer.update()
    evaluated = holder.evaluated_get(bpy.context.evaluated_depsgraph_get())
    reduced = bpy.data.meshes.new_from_object(evaluated)
    bpy.data.objects.remove(holder, do_unlink=True)
    bpy.data.meshes.remove(mesh)
    return reduced


def split_long_edges(mesh, longest_edge, rounds=2):
    """More triangles where the skin bends a lot. longest_edge(points): how long an edge may be there, in meters."""
    surface = bmesh.new()
    surface.from_mesh(mesh)
    for _ in range(rounds):
        edges = surface.edges[:]
        middles = numpy.array([(edge.verts[0].co + edge.verts[1].co) / 2 for edge in edges])
        long_edges = [edge for edge, limit in zip(edges, longest_edge(middles)) if edge.calc_length() > limit]
        bmesh.ops.subdivide_edges(surface, edges=long_edges, cuts=1)
        bmesh.ops.triangulate(surface, faces=[face for face in surface.faces if len(face.verts) > 3], quad_method="SHORT_EDGE")
    surface.to_mesh(mesh)
    surface.free()


def bisect(mesh, plane_point, plane_normal, face_filter=None):
    """Insert a clean edge loop where a plane crosses the mesh (seams)."""
    editable_mesh = bmesh.new()
    editable_mesh.from_mesh(mesh)
    faces = [face for face in editable_mesh.faces if face_filter is None or face_filter(face.calc_center_median())]
    edges = {edge for face in faces for edge in face.edges}
    vertices = {vertex for face in faces for vertex in face.verts}
    bmesh.ops.bisect_plane(editable_mesh, geom=[*vertices, *edges, *faces], plane_co=plane_point, plane_no=plane_normal, dist=1e-5)
    bmesh.ops.triangulate(editable_mesh, faces=[face for face in editable_mesh.faces if len(face.verts) > 4])
    editable_mesh.to_mesh(mesh)
    editable_mesh.free()


def grid_topology(row_count, column_count, closed=True):
    faces = []
    for row in range(row_count - 1):
        for column in range(column_count if closed else column_count - 1):
            next_column = (column + 1) % column_count
            faces.append([row * column_count + column, row * column_count + next_column,
                          (row + 1) * column_count + next_column, (row + 1) * column_count + column])
    return faces


def swept_strand(path, radii, sides, reference=None, flatness=None, squareness=2.0, lobes=0, lobe_depth=0.0, lobe_turns=0.0):
    """Tube through path points. radii per point; flatness scales the thickness along the reference direction.

    lobes: strands twisted together like a rope (lobe_turns turns from root to tip).
    Returns (vertices, faces, position along the path 0..1 for every vertex).
    """
    path = numpy.asarray(path, dtype=float)
    radii = numpy.asarray(radii, dtype=float)
    tangents = numpy.gradient(path, axis=0)
    tangents /= numpy.maximum(numpy.linalg.norm(tangents, axis=1, keepdims=True), 1e-9)
    count = len(path)
    vertices, progress = [], []
    transported = numpy.array([0.0, 0.0, 1.0]) if abs(tangents[0][2]) < 0.9 else numpy.array([1.0, 0.0, 0.0])
    for index in range(count):
        if reference is not None:
            transported = numpy.asarray(reference[index] if numpy.ndim(reference) == 2 else reference, dtype=float)
        depth_axis = transported - tangents[index] * (transported @ tangents[index])
        depth_axis /= max(numpy.linalg.norm(depth_axis), 1e-9)
        transported = depth_axis
        width_axis = numpy.cross(depth_axis, tangents[index])  # this order makes the faces point outwards
        for side in range(sides):
            angle = 2 * math.pi * side / sides
            cosine, sine = math.cos(angle), math.sin(angle)
            width = math.copysign(abs(cosine) ** (2 / squareness), cosine)
            depth = math.copysign(abs(sine) ** (2 / squareness), sine) * (1.0 if flatness is None else flatness)
            lobe = 1 + lobe_depth * math.cos(lobes * angle + 2 * math.pi * lobe_turns * index / (count - 1)) if lobes else 1.0
            vertices.append(path[index] + lobe * radii[index] * (width * width_axis + depth * depth_axis))
            progress.append(index / (count - 1))
    faces = grid_topology(count, sides)
    for end_index, order in ((0, -1), (count - 1, 1)):
        faces.append([end_index * sides + side for side in range(sides)][::order])
    return numpy.array(vertices), faces, numpy.array(progress)


def strand_uv(vertex_count, sides, rows_per_strand):
    """UV of swept strands: U goes 0..1..0 around the tube (no seam), V goes 0..1 along it. Hair lines are drawn over U."""
    side = numpy.arange(vertex_count) % sides
    row = (numpy.arange(vertex_count) // sides) % rows_per_strand
    return numpy.column_stack([2 * numpy.minimum(side, sides - side) / sides, row / (rows_per_strand - 1)])


def set_vertex_uv(mesh, vertex_uv):
    loop_vertices = numpy.empty(len(mesh.loops), dtype=int)
    mesh.loops.foreach_get("vertex_index", loop_vertices)
    layer = mesh.uv_layers.new(name="UVMap")
    layer.data.foreach_set("uv", numpy.asarray(vertex_uv, dtype=float)[loop_vertices].ravel())


def merge_parts(parts):
    """Concatenate (vertices, faces, values...) tuples into single arrays."""
    vertices, faces, extras = [], [], [[] for _ in parts[0][2:]]
    offset = 0
    for part in parts:
        vertices.append(part[0])
        faces.extend([[index + offset for index in face] for face in part[1]])
        for extra, value in zip(extras, part[2:]):
            extra.append(value)
        offset += len(part[0])
    return (numpy.concatenate(vertices), faces, *[numpy.concatenate(extra) for extra in extras])
