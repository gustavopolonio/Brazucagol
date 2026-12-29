"""Haircuts of the avatar (loaded with exec by build_avatar.py, once the head is sculpted).

Every cut is designed as one piece from the forehead to the nape: its own hairline, sides, back and top. The layers are
  HairFade   shaved hair: a film on the scalp whose vertex alpha fades into the skin, so there is no edge and no lip
  HairCap    the dark inside of the thick cuts, only seen as depth between the locks
  Hair...    the locks: tapered clumps combed over the shape of that cut ("volume": a field around the skull)
Shared look: dark roots, light tips and a soft shadow where the hair is crowded (baked in COLOR_0).
"""

SKULL_CENTER = numpy.array([0.0, 0.012, 1.735])
CROWN = numpy.array([0.0, 0.42, 0.90])  # direction from the center of the skull: where the hair starts to turn
SHAVED_TONE = 0.045
COLOR_STEPS = 40

# Hairlines: height by angle around the head (0 = middle of the forehead, 90 = ear, 180 = nape).
LINE_ANGLES = numpy.radians((0, 20, 34, 44, 52, 58, 66, 78, 103, 143, 180))
NATURAL_LINE = (1.853, 1.853, 1.849, 1.828, 1.775, 1.706, 1.660, 1.652, 1.655, 1.598, 1.570)


# ------------------------------------------------------------ hair: helpers


def unit(vectors):
    return vectors / numpy.maximum(numpy.linalg.norm(vectors, axis=-1, keepdims=True), 1e-9)


def head_angle(points):
    return numpy.arctan2(numpy.abs(points[:, 0]), -(points[:, 1] - SKULL_CENTER[1]))


def above_line(points, line):
    """Height of the points over a hairline. The hairline can also be a function (positive where the hair is)."""
    if callable(line):
        return line(points)
    return points[:, 2] - smooth_profile(LINE_ANGLES, line, head_angle(points))


def on_skull(directions):
    """Where rays from the center of the skull come out."""
    directions = unit(numpy.asarray(directions, dtype=float))
    near, far = numpy.full(len(directions), 0.06), numpy.full(len(directions), 0.36)
    for _ in range(24):
        middle = (near + far) / 2
        is_inside = skull_field(SKULL_CENTER + directions * middle[:, None]) < 0
        near, far = numpy.where(is_inside, middle, near), numpy.where(is_inside, far, middle)
    return SKULL_CENTER + directions * ((near + far) / 2)[:, None]


def scalp_rays(columns, crown=CROWN):
    """Directions around the crown: rays(sweep) turns every one of them away from it by an angle."""
    pole = unit(crown)
    first = unit(numpy.cross(pole, [1.0, 0.0, 0.0]))
    turns = 2 * math.pi * numpy.arange(columns) / columns
    around = numpy.cos(turns)[:, None] * first + numpy.sin(turns)[:, None] * numpy.cross(pole, first)
    return lambda sweeps: numpy.cos(sweeps)[..., None] * pole + numpy.sin(sweeps)[..., None] * around


def scalp_patch(line, rows, columns, crown=CROWN, crisp=0.0):
    """Grid over the scalp from the crown to a hairline. Returns the points (first the crown, then the rows) and the faces.

    crisp: distance (meters) of one more row right behind the edge, for a film that ends sharply.
    """
    rays = scalp_rays(columns, crown)
    sweeps = numpy.linspace(0.02, 2.9, 180)
    samples = on_skull(rays(numpy.repeat(sweeps[:, None], columns, axis=1)).reshape(-1, 3))
    heights = above_line(samples, line).reshape(len(sweeps), columns)
    outside = numpy.argmax(heights < 0, axis=0)
    column = numpy.arange(columns)
    before, after = heights[outside - 1, column], heights[outside, column]
    edge = sweeps[outside - 1] + (sweeps[1] - sweeps[0]) * before / (before - after)
    progress = numpy.concatenate([[0.05], numpy.linspace(0, 1, rows)[1:]])  # a small first ring keeps the crown round
    if crisp:
        progress = numpy.insert(progress, -1, 1 - crisp / 0.2 / edge.mean())
        rows += 1
    points = on_skull(rays(progress[:, None] * edge).reshape(-1, 3))
    faces = [[0, 1 + current, 1 + following] for current, following in zip(column, numpy.roll(column, -1))]
    faces += [[1 + index for index in face][::-1] for face in grid_topology(rows, columns)]
    points = numpy.concatenate([on_skull(unit(crown)[None]), points])
    return points, faces, numpy.concatenate([[0.0], numpy.repeat(progress, columns)])


def tone_at(tone, points):
    """A tone can be a number or a function of the points."""
    return numpy.broadcast_to(tone(points) if callable(tone) else tone, len(points))


def shaved(target, line, alpha, rows=17, columns=64, tone=SHAVED_TONE, crown=CROWN, crisp=0.0):
    """Shaved or very short hair. alpha(points) is how much it covers the skin."""
    points, faces, _ = scalp_patch(line, rows, columns, crown, crisp)
    normals = field_normals(skull_field, points)
    colors = numpy.column_stack([hair_colors(tone_at(tone, points)), numpy.clip(alpha(points), 0, 1) * smoothstep(-0.002, 0.005, every_ear_field(points))])
    offset = numpy.full(len(points), 0.0018)
    for _ in range(3):  # where the head bends the flat faces would cut into it: lift their corners
        for face in faces:
            middle = (points[face] + normals[face] * offset[face, None]).mean(axis=0)
            offset[face] += max(0.0, 0.0012 - float(skull_field(middle[None])[0])) if middle[2] > 1.72 else 0.0
    place("HairFade", raw_mesh("HairFade", points + normals * offset[:, None], faces, colors, normals), "hair_fade", target)


def side_height(points, line):
    """Height over the hairline of the sides: the clipper works in level bands all around the head."""
    return points[:, 2] - smooth_profile(LINE_ANGLES, line, numpy.maximum(head_angle(points), math.radians(66)))


def fade_between(line, low, high, density=0.92, edge=0.55):
    """Alpha of a fade: skin up to `low` meters over the ears, full from `high` on. edge: how sharp the line of the forehead is."""
    def alpha(points):
        grown = smoothstep(low, high, side_height(points, line)) ** 0.8
        return density * grown * (edge + (1 - edge) * smoothstep(0.0, 0.016, above_line(points, line)))
    return alpha


def spread_points(field, accept, distance, seed, voxel=0.010):
    """Evenly spaced points (with normals) over the part of a surface where accept(points) holds. The distance can be a function."""
    vertices, _ = surface_nets(field, (-0.36, -0.36, 1.36), (0.36, 0.38, 2.2), voxel)
    vertices = vertices[accept(vertices)]
    vertices = vertices[numpy.random.default_rng(seed).permutation(len(vertices))]
    distances = tone_at(distance, vertices)
    crowding = distances ** -4.0
    chosen = vertices[:1]
    for point, own_distance in zip(vertices[1:], distances[1:]):
        if ((chosen - point) ** 2).sum(axis=1).min() >= own_distance ** 2:
            chosen = numpy.concatenate([chosen, point[None]])
    for _ in range(8):  # every point moves to the middle of the area around it: no gaps and no clusters
        nearest = numpy.concatenate([((part[:, None] - chosen[None]) ** 2).sum(axis=2).argmin(axis=1) for part in numpy.array_split(vertices, 1 + len(vertices) // 1500)])
        amounts = numpy.maximum(numpy.bincount(nearest, crowding, len(chosen)), 1e-9)
        chosen = numpy.column_stack([numpy.bincount(nearest, vertices[:, axis] * crowding, len(chosen)) / amounts for axis in range(3)])
    chosen = project_to_surface(field, chosen)
    return chosen, field_normals(field, chosen)


def comb(volume, roots, flow, lengths, samples, inertia=0.3):
    """Combs one line of hair per root over a volume. flow(points, progress) gives the wanted directions."""
    points = project_to_surface(volume, roots)
    paths, normals, previous = [], [], None
    for index in range(samples):
        normal = field_normals(volume, points)
        paths.append(points)
        normals.append(normal)
        direction = unit(flow(points, index / (samples - 1)))
        if previous is not None:
            direction = direction * (1 - inertia) + previous * inertia
        previous = unit(direction - normal * (direction * normal).sum(axis=1, keepdims=True))
        points = project_to_surface(volume, points + previous * (lengths / (samples - 1))[:, None], iterations=2, max_step=0.012)
    return numpy.stack(paths, axis=1), numpy.stack(normals, axis=1)


def hairline_lift(points, line=NATURAL_LINE):
    """Pushes the locks up where they come close to the hairline of the forehead and the temples."""
    lift = smoothstep(0.022, 0.003, above_line(points, line)) * smoothstep(0.03, 0.0, points[:, 1])
    return numpy.column_stack([numpy.zeros((len(points), 2)), lift])


def off_the_ears(points, distance=0.011):
    return any_ear_field(points) > distance


def fitted_lengths(volume, roots, flow, lengths, is_allowed, generator, samples=22):
    """Cuts the locks where they would touch an ear or leave the allowed area (face, below the hairline)."""
    paths, _ = comb(volume, roots, flow, lengths, samples)
    points = paths.reshape(-1, 3)
    allowed = (is_allowed(points) & off_the_ears(points)).reshape(len(roots), samples)
    allowed[:, 0] = True
    first_outside = numpy.where(allowed.all(axis=1), samples, numpy.argmin(allowed, axis=1))
    return lengths * numpy.minimum(1.0, first_outside / samples) * numpy.where(first_outside < samples, generator.uniform(0.86, 1.0, len(roots)), 1.0)


def along(values, samples, positions=None):
    """Profile along a lock: values at even (or given) positions, one per sample."""
    positions = numpy.linspace(0, 1, len(values)) if positions is None else positions
    return smooth_profile(positions, values, numpy.linspace(0, 1, samples))


def lock_shapes(paths, up_directions, widths, thicknesses, sides=6, twist=None, underside=0.55):
    """Clumps of hair along the paths (locks, samples, 3): an oval section, wide across and flat along `up_directions`.

    Returns the parts mesh_of_locks needs: vertices, faces, direction out of the lock, progress and lock number per vertex, uv
    (U goes around the lock, for the hair lines of the shader; V only makes the lines of every lock different).
    """
    count, samples = paths.shape[:2]
    tangents = unit(numpy.gradient(paths, axis=1))
    depth_axis = unit(up_directions - tangents * (up_directions * tangents).sum(axis=2, keepdims=True))
    width_axis = numpy.cross(depth_axis, tangents)
    if twist is not None:
        cosine, sine = numpy.cos(twist)[..., None], numpy.sin(twist)[..., None]
        depth_axis, width_axis = depth_axis * cosine + width_axis * sine, width_axis * cosine - depth_axis * sine
    angles = 2 * math.pi * numpy.arange(sides) / sides
    across = numpy.cos(angles)
    height = numpy.where(numpy.sin(angles) < 0, underside, 1.0) * numpy.sin(angles)
    offsets = (across[:, None] * (widths[..., None, None] * width_axis[:, :, None])
               + height[:, None] * (thicknesses[..., None, None] * depth_axis[:, :, None]))
    vertices = (paths[:, :, None] + offsets).reshape(-1, 3)
    strip = numpy.array(grid_topology(samples, sides))
    faces = (strip[None] + (numpy.arange(count) * samples * sides)[:, None, None]).reshape(-1, 4)
    progress = numpy.tile(numpy.repeat(numpy.linspace(0, 1, samples), sides), count)
    return {"vertices": vertices, "faces": faces, "outward": unit(offsets.reshape(-1, 3)), "progress": progress,
            "lock": numpy.repeat(numpy.arange(count), samples * sides), "count": count,
            "uv": numpy.column_stack([strand_uv(len(vertices), sides, samples)[:, 0], numpy.repeat(numpy.arange(count) * 0.375 % 1, samples * sides)])}


def joined(*groups):
    """Several groups of locks as one."""
    result, vertex_offset, lock_offset = {key: [] for key in groups[0]}, 0, 0
    for group in groups:
        for key, value in group.items():
            result[key].append(value + vertex_offset if key == "faces" else value + lock_offset if key == "lock" else value)
        vertex_offset += len(group["vertices"])
        lock_offset += group["count"]
    return {key: sum(value) if key == "count" else numpy.concatenate(value) for key, value in result.items()}


CROWD_VOXEL = 0.008
CROWD_LOW = numpy.array([-0.33, -0.33, 1.32])
CROWD_COUNTS = (83, 88, 108)


def open_sky(vertices, outward, solid):
    """0..1: how much light reaches every vertex between the other locks and the solid inside of the hair."""
    axes = [CROWD_LOW[axis] + CROWD_VOXEL * numpy.arange(CROWD_COUNTS[axis]) for axis in range(3)]
    grid = numpy.stack(numpy.meshgrid(*axes, indexing="ij"), axis=-1).reshape(-1, 3)
    filled = (solid(grid) < 0).astype(float).reshape(CROWD_COUNTS)
    cells = numpy.round((vertices - CROWD_LOW) / CROWD_VOXEL).astype(int)
    cells = numpy.clip(cells, 1, numpy.array(CROWD_COUNTS) - 2)
    filled[tuple(cells.T)] = 1.0
    for axis in range(3):
        filled = (numpy.roll(filled, 1, axis) + 2 * filled + numpy.roll(filled, -1, axis)) / 4

    def crowd(points):
        position = numpy.clip((points - CROWD_LOW) / CROWD_VOXEL, 0, numpy.array(CROWD_COUNTS) - 1.001)
        low = position.astype(int)
        ratio = position - low
        total = 0.0
        for corner in numpy.ndindex(2, 2, 2):
            weight = numpy.prod(numpy.where(corner, ratio, 1 - ratio), axis=1)
            total = total + weight * filled[tuple((low + corner).T)]
        return total
    away = unit(vertices - SKULL_CENTER)
    blocked = 0.0
    side = unit(numpy.cross(away, [0.31, 0.87, 0.38]))
    for lean, weight in ((0.0, 0.34), (1.0, 0.165), (-1.0, 0.165), (2.0, 0.165), (3.0, 0.165)):
        turned = {0.0: 0.0, 1.0: side, -1.0: -side, 2.0: numpy.cross(away, side), 3.0: -numpy.cross(away, side)}[lean]
        direction = unit(away * 0.75 + outward * 0.55 + turned * 0.9)
        blocked = blocked + weight * sum(share * crowd(vertices + direction * distance) for distance, share in ((0.010, 0.40), (0.020, 0.35), (0.034, 0.25)))
    return numpy.clip(1 - blocked, 0, 1)


def hair_colors(value):
    """The dark parts keep a warm tone: the player's hair color is the color of the tips."""
    value = numpy.round(numpy.clip(value, 0, 1) * COLOR_STEPS) / COLOR_STEPS  # few different colors: a smaller file
    return numpy.column_stack([value ** 0.90, value ** 1.06, value ** 1.02])


def mesh_of_locks(name, target, locks, solid, tones, root=0.35, tip_from=0.70, shadow=1.25, buried=0.0015, normals=None):
    """Joins the locks in one mesh. tones: brightness of every lock; root: at the scalp (one for all or one per lock); solid: inside of the hair."""
    vertices, progress = locks["vertices"], locks["progress"]
    root = numpy.broadcast_to(root, locks["count"])[locks["lock"]]
    gradient = root + (1 - root) * smoothstep(0.02, tip_from, progress)
    light = open_sky(vertices, locks["outward"], solid) ** shadow
    value = gradient * numpy.asarray(tones)[locks["lock"]] * (0.12 + 0.88 * numpy.clip(light * 1.35, 0, 1))
    hidden = solid(vertices) < -buried  # the roots are never seen: drop their faces
    faces = locks["faces"][~hidden[locks["faces"]].all(axis=1)]
    used, faces_in_use = numpy.unique(faces, return_inverse=True)
    mesh = raw_mesh(name, vertices[used], faces_in_use.reshape(faces.shape), hair_colors(value)[used], None if normals is None else normals[used])
    set_vertex_uv(mesh, locks["uv"][used])
    return place(name, mesh, "hair", target)


def hair_inside(target, volume, triangles=1300, tone=SHAVED_TONE, lumps=0.0, voxel=0.0095, name="HairCap", lines=0.0):
    """Dark inside of a thick cut. It gets thin at the hairline, where the shaved film takes over. lines: hair lines per meter."""
    def field(points):
        relief = numpy.sin(points[:, 0] * 170 + 1.3 * numpy.sin(points[:, 2] * 120)) * numpy.sin(points[:, 1] * 165 + 1.5 * numpy.sin(points[:, 0] * 110)) * numpy.sin(points[:, 2] * 150 + 0.7)
        return numpy.maximum(volume(points) - lumps * relief, 0.004 - any_ear_field(points))
    mesh = sculpt(name, field, (-0.33, -0.33, 1.34), (0.33, 0.36, 2.14), voxel, triangles, keep=lambda points: skull_field(points) > 0.0012,
                  color=lambda points: hair_colors(tone_at(tone, points)), occlusion=0.0)
    set_vertex_uv(mesh, numpy.column_stack([get_vertices(mesh)[:, 0] * lines, numpy.zeros(len(mesh.vertices))]))
    return place(name, mesh, "hair", target)


def shell(thickness, line=NATURAL_LINE, taper=0.030, edge=0.0):
    """Volume around the skull: thickness(points) that grows from `edge` at the hairline to its full size `taper` higher."""
    def field(points):
        height = above_line(points, line)
        grown = smoothstep(-0.004, taper, height)
        return skull_field(points) - edge - (thickness(points) - edge) * grown + 0.014 * smoothstep(-0.002, -0.014, height)
    return field


def inset(volume, depth):
    return lambda points: volume(points) + depth


def tangent_frame(normals):
    first = unit(numpy.cross(normals, [0.12, 0.20, 0.97]))
    return first, numpy.cross(normals, first)


def ringlets(points, normals, sizes, generator, samples=15, turns=(1.0, 1.45), lean=(0.25, 0.9), strand=0.40, sides=7, pull=None):
    """Springy curls: tapered spirals that leave the scalp and turn to one side."""
    count = len(points)
    first, second = tangent_frame(normals)
    heading = generator.uniform(0, 2 * math.pi, count)[:, None]
    sideways = first * numpy.cos(heading) + second * numpy.sin(heading)
    axis = unit(normals + sideways * generator.uniform(*lean, count)[:, None] + (0 if pull is None else pull(points)))
    first, second = tangent_frame(axis)
    ratio = numpy.linspace(0, 1, samples)[None]
    direction = generator.choice((-1, 1), count)[:, None]
    angle = generator.uniform(0, 2 * math.pi, count)[:, None] + direction * ratio * generator.uniform(*turns, count)[:, None] * 2 * math.pi
    radial = first[:, None] * numpy.cos(angle)[..., None] + second[:, None] * numpy.sin(angle)[..., None]
    coil = sizes[:, None] * (0.92 - 0.50 * ratio)
    paths = points[:, None] + axis[:, None] * (sizes[:, None] * (ratio * 1.45 - 0.35))[..., None] + radial * coil[..., None]
    radii = sizes[:, None] * strand * along((0.35, 0.95, 1.0, 0.88, 0.62, 0.10), samples)[None]
    return lock_shapes(paths, radial, radii * 1.12, radii * 0.86, sides, underside=1.0)


def untangled(paths, reach, solid, iterations=10):
    """Moves locks that go through each other apart, so they pile up in layers. reach: distance between their middles."""
    count, samples = paths.shape[:2]
    owner = numpy.repeat(numpy.arange(count), samples)
    points = paths.reshape(-1, 3).copy()
    freedom = numpy.tile(smoothstep(0.0, 0.25, numpy.linspace(0, 1, samples)), count)[:, None]  # the roots stay
    for _ in range(iterations):
        push = numpy.zeros_like(points)
        for part in numpy.array_split(numpy.arange(len(points)), 1 + len(points) // 600):
            offset = points[part, None] - points[None]
            distance = numpy.linalg.norm(offset, axis=2) + 1e-6
            closeness = numpy.clip(reach - distance, 0, None) * (owner[part, None] != owner[None])
            push[part] = (offset / distance[..., None] * closeness[..., None]).sum(axis=1) / numpy.maximum((closeness > 0).sum(axis=1), 1)[:, None]
        moved = (points + push * 0.55 * freedom).reshape(count, samples, 3)
        moved[:, 1:-1] = moved[:, 1:-1] * 0.6 + (moved[:, :-2] + moved[:, 2:]) * 0.2
        points = moved.reshape(-1, 3)
        depth = solid(points)
        points = points + field_normals(solid, points) * (numpy.clip(reach * 0.35 - depth, 0, 0.004)[:, None] * freedom)
    return points.reshape(count, samples, 3)


def spikes(roots, directions, bends, lengths, widths, thicknesses, up_directions, samples=6, sides=5, profile=(0.85, 1.0, 0.80, 0.42, 0.05)):
    """Straight or slightly bent pointed clumps that stand on their own."""
    ratio = numpy.linspace(0, 1, samples)[None, :, None]
    paths = roots[:, None] + (directions[:, None] * ratio + bends[:, None] * ratio ** 2) * lengths[:, None, None]
    shape = along(profile, samples)[None]
    return lock_shapes(paths, numpy.repeat(up_directions[:, None], samples, axis=1), widths[:, None] * shape, thicknesses[:, None] * shape, sides, underside=1.0)


def gathered(directions, roots, lengths, group_count, strength, seed):
    """Neighbouring clumps lean towards a shared tip, like hair with gel."""
    generator = numpy.random.default_rng(seed)
    centers = roots[generator.permutation(len(roots))[:group_count]]
    for _ in range(6):
        nearest = ((roots[:, None] - centers[None]) ** 2).sum(axis=2).argmin(axis=1)
        centers = numpy.stack([roots[nearest == index].mean(axis=0) if (nearest == index).any() else centers[index] for index in range(group_count)])
    tips = roots + directions * lengths[:, None]
    shared = numpy.stack([tips[nearest == index].mean(axis=0) if (nearest == index).any() else centers[index] for index in range(group_count)])
    leaned = tips + (shared[nearest] - tips) * strength
    return unit(leaned - roots), nearest


# ------------------------------------------------------------ hair: Cacheado
# Tight curls like the first reference: full on top, smaller towards the temples, melting into a mid fade.
CURLY_LINE = (1.853, 1.853, 1.850, 1.836, 1.806, 1.786, 1.776, 1.772, 1.768, 1.756, 1.750)
hair_curly = slot("hair", "hair_curly")
shaved(hair_curly, NATURAL_LINE, fade_between(NATURAL_LINE, 0.018, 0.105))
curly_volume = shell(lambda points: 0.016 + 0.052 * smoothstep(1.775, 1.92, points[:, 2]), CURLY_LINE, 0.034, 0.002)
hair_inside(hair_curly, inset(curly_volume, 0.004), tone=0.05, lumps=0.004)
curly_generator = numpy.random.default_rng(11)
curly_points, curly_normals = spread_points(curly_volume, lambda points: above_line(points, CURLY_LINE) > 0.001,
                                           lambda points: 0.0167 + 0.0107 * smoothstep(1.775, 1.87, points[:, 2]), 4, voxel=0.008)
curly_top = smoothstep(1.77, 1.89, curly_points[:, 2])
curly_sizes = (0.0105 + 0.0180 * curly_top) * curly_generator.uniform(0.86, 1.18, len(curly_points))
curly_locks = ringlets(curly_points - curly_normals * 0.004, curly_normals, curly_sizes, curly_generator, samples=13, strand=0.42, sides=6)
is_light = curly_generator.random(len(curly_points)) < 0.12 + 0.50 * curly_top
curly_tones = numpy.where(is_light, curly_generator.uniform(0.86, 1.0, len(curly_points)), curly_generator.uniform(0.13, 0.40, len(curly_points)))
mesh_of_locks("HairCurls", hair_curly, curly_locks, inset(curly_volume, 0.004), curly_tones, root=0.42, tip_from=0.45)

# ------------------------------------------------------- hair: Black power
# A round cloud of small coils with a clean outline all around.
AFRO_LINE = (1.853, 1.853, 1.846, 1.822, 1.786, 1.752, 1.735, 1.728, 1.700, 1.638, 1.622)
hair_afro = slot("hair", "hair_afro")
shaved(hair_afro, AFRO_LINE, lambda points: 0.95 * smoothstep(-0.002, 0.026, above_line(points, AFRO_LINE)))


def afro_volume(points):
    ball = ellipsoid_field(points, (0, 0.034, 1.812), (0.232, 0.236, 0.218))
    height = above_line(points, AFRO_LINE)
    return numpy.maximum(ball, skull_field(points) - 0.004 - 0.140 * smoothstep(-0.004, 0.060, height) + 0.014 * smoothstep(-0.002, -0.014, height))


hair_inside(hair_afro, inset(afro_volume, 0.005), triangles=2200, tone=0.07, lumps=0.006)
afro_generator = numpy.random.default_rng(8)
afro_points, afro_normals = spread_points(afro_volume, lambda points: above_line(points, AFRO_LINE) > 0.0, 0.0212, 6)
afro_sizes = 0.0160 * afro_generator.uniform(0.85, 1.2, len(afro_points))
afro_locks = ringlets(afro_points - afro_normals * 0.004, afro_normals, afro_sizes, afro_generator, samples=8, turns=(0.80, 1.10), lean=(0.2, 1.0), strand=0.52, sides=4)
mesh_of_locks("HairAfro", hair_afro, afro_locks, inset(afro_volume, 0.005), afro_generator.uniform(0.38, 1.0, len(afro_points)), root=0.40, tip_from=0.5)

# --------------------------------------------------------- hair: Volumoso
# Long wavy layers that turn around the crown, sweep over the forehead and cover the temples down to the ears. No fade.
hair_round = slot("hair", "hair_round")
shaved(hair_round, NATURAL_LINE, fade_between(NATURAL_LINE, 0.0, 0.040, 0.95))
ROUND_LINE = (1.812, 1.808, 1.800, 1.784, 1.748, 1.704, 1.672, 1.662, 1.655, 1.584, 1.556)
ROUND_CROWN = numpy.array([0.015, 0.070])


def round_volume(points):
    grown = smoothstep(-0.010, 0.075, above_line(points, ROUND_LINE))
    return skull_field(points) - 0.008 - (0.013 + 0.045 * smoothstep(1.75, 1.93, points[:, 2])) * grown


def round_middle(points):
    """1 at the crown, where the hair starts to turn."""
    return numpy.exp(-(numpy.linalg.norm(points[:, :2] - ROUND_CROWN, axis=1) / 0.042) ** 2) * (points[:, 2] > 1.85)


def round_parting(points):
    """1 where the hair swept over the forehead leaves the hair of the side."""
    return numpy.exp(-((points[:, 0] - 0.082) / 0.026) ** 2) * smoothstep(0.0, -0.05, points[:, 1])


def round_inside(points):
    """The base under the locks. It comes closer to them at the crown, where they part and the light would show through."""
    return round_volume(points) + 0.011 - 0.005 * round_middle(points)


hair_inside(hair_round, lambda points: numpy.maximum(round_inside(points), -above_line(points, NATURAL_LINE)), tone=lambda points: 0.07 + 0.40 * round_middle(points) + 0.10 * round_parting(points))
round_generator = numpy.random.default_rng(5)


def round_flow(points, progress):
    offset = points[:, :2] - ROUND_CROWN
    distance = numpy.linalg.norm(offset, axis=1)
    away = unit(offset)
    around = numpy.column_stack([-away[:, 1], away[:, 0]])
    swept = smoothstep(0.02, -0.11, points[:, 1]) * smoothstep(0.110, 0.060, points[:, 0])
    turning = numpy.exp(-(distance / 0.050) ** 2)
    level = away * (0.10 + 0.90 * smoothstep(0.0, 0.06, distance) - 0.35 * swept)[:, None] + around * (1.0 * turning + 0.10)[:, None]
    return numpy.column_stack([level[:, 0] - 0.78 * swept, level[:, 1] - 0.10 * swept, -0.50 - 0.22 * swept * smoothstep(1.90, 1.84, points[:, 2])])


round_roots, _ = spread_points(round_volume, lambda points: above_line(points, NATURAL_LINE) > 0.002,
                               lambda points: 0.0209 + 0.0082 * smoothstep(1.72, 1.86, points[:, 2]) - 0.0125 * round_middle(points) - 0.0060 * round_parting(points), 9)
round_count = len(round_roots)
round_lengths = (0.066 + 0.070 * smoothstep(1.70, 1.88, round_roots[:, 2])) * round_generator.uniform(0.85, 1.15, round_count)
round_limits = numpy.repeat(round_generator.uniform(-0.016, 0.006, round_count), 22)
round_lengths = fitted_lengths(round_volume, round_roots, round_flow, round_lengths, lambda points: above_line(points, ROUND_LINE) > round_limits, round_generator)
kept = round_lengths > 0.026
round_roots, round_lengths, round_count = round_roots[kept], round_lengths[kept], kept.sum()
ROUND_SAMPLES = 10
round_paths, round_normals = comb(round_volume, round_roots, round_flow, round_lengths, ROUND_SAMPLES)
round_side = unit(numpy.cross(round_normals, numpy.gradient(round_paths, axis=1)))
ratio = numpy.linspace(0, 1, ROUND_SAMPLES)[None]
sway = 0.0085 * numpy.sin(ratio * 5.6 + round_generator.uniform(-0.6, 0.6, round_count)[:, None] + round_paths[:, 0, 2][:, None] * 40) * smoothstep(0.04, 0.11, round_lengths)[:, None]
rise = along((-0.020, 0.003, 0.005, 0.004, 0.005), ROUND_SAMPLES)[None] + round_generator.uniform(-0.003, 0.006, round_count)[:, None]
rise[:, 0] += 0.008 * round_middle(round_roots)  # they show from the very crown: no bald spot
round_paths = round_paths + round_side * sway[..., None] + round_normals * rise[..., None]
round_widths = (round_generator.uniform(0.0140, 0.0200, round_count) * numpy.clip(round_lengths / 0.090, 0.55, 1))[:, None] * along((0.25, 0.95, 1.0, 0.66, 0.04), ROUND_SAMPLES)
round_locks = lock_shapes(round_paths, round_normals, round_widths, round_widths * 0.42, twist=0.25 * numpy.sin(ratio * 4 + round_generator.uniform(0, 6, round_count)[:, None]))
mesh_of_locks("HairRound", hair_round, round_locks, round_inside, round_generator.uniform(0.62, 1.0, round_count), root=0.36 + 0.34 * numpy.maximum(round_middle(round_roots), 0.6 * round_parting(round_roots)), shadow=1.5)

# --------------------------------------------------------- hair: Espetado
# Gelled hair: it lies flat over the ears, lifts little by little and ends in tall spikes of many lengths.
hair_spiky = slot("hair", "hair_spiky")
shaved(hair_spiky, NATURAL_LINE, fade_between(NATURAL_LINE, 0.0, 0.034, 0.95), tone=0.12)
spiky_volume = shell(lambda points: 0.0075 + 0.011 * smoothstep(1.80, 1.90, points[:, 2]), NATURAL_LINE, 0.030, 0.003)
hair_inside(hair_spiky, inset(spiky_volume, 0.004), triangles=900, tone=0.12)
spiky_generator = numpy.random.default_rng(3)


def choppy_flow(points, progress):
    side = smoothstep(math.radians(25), math.radians(70), head_angle(points)) * smoothstep(math.radians(160), math.radians(110), head_angle(points))
    return numpy.column_stack([points[:, 0] * 0.8, 0.45 * side, numpy.full(len(points), -1.0)])


spike_roots, spike_normals = spread_points(spiky_volume, lambda points: (points[:, 2] > 1.834 + 0.009 * numpy.sin(head_angle(points) * 17 + 2.0 * numpy.sin(head_angle(points) * 7))) & (above_line(points, NATURAL_LINE) > 0.001),
                                           lambda points: 0.0170 + 0.0045 * smoothstep(1.83, 1.89, points[:, 2]), 2, voxel=0.008)
spike_count = len(spike_roots)
spike_top = numpy.maximum(smoothstep(1.812, 1.885, spike_roots[:, 2]), smoothstep(math.radians(54), math.radians(32), head_angle(spike_roots)))
upright = numpy.column_stack([spike_roots[:, 0] * 1.8, -0.30 - 1.0 * spike_roots[:, 1], numpy.full(spike_count, 0.85)])
spike_directions = unit(spike_normals * (0.12 + 0.59 * spike_top)[:, None] + upright * (0.70 + 0.30 * spike_top)[:, None])
spike_lengths = (0.044 + 0.044 * spike_top) * spiky_generator.uniform(0.70, 1.22, spike_count)
leaning_directions, _ = gathered(spike_directions, spike_roots, spike_lengths, spike_count // 4, 0.62, 5)
spike_directions = unit(spike_directions + (leaning_directions - spike_directions) * smoothstep(0.35, 0.8, spike_top)[:, None])
spike_bends = numpy.column_stack([spiky_generator.uniform(-0.12, 0.12, spike_count), numpy.full(spike_count, -0.10), numpy.full(spike_count, -0.05)])
spike_locks = spikes(spike_roots - spike_normals * 0.006, spike_directions, spike_bends, spike_lengths, spiky_generator.uniform(0.0085, 0.0105, spike_count) + 0.0040 * spike_top,
                     spiky_generator.uniform(0.0044, 0.0060, spike_count) + 0.0034 * spike_top, unit(spike_normals + 0.001), samples=7)
chop_roots, _ = spread_points(spiky_volume, lambda points: (points[:, 2] < 1.868) & (above_line(points, NATURAL_LINE) > 0.004) & (head_angle(points) > math.radians(34)), 0.0155, 12, voxel=0.008)
chop_lengths = fitted_lengths(spiky_volume, chop_roots, choppy_flow, spiky_generator.uniform(0.040, 0.058, len(chop_roots)),
                              lambda points: above_line(points, NATURAL_LINE) > -0.005, spiky_generator)
chop_roots, chop_lengths = chop_roots[chop_lengths > 0.012], chop_lengths[chop_lengths > 0.012]
chop_paths, chop_normals = comb(spiky_volume, chop_roots, choppy_flow, chop_lengths, 5)
chop_paths = chop_paths + chop_normals * (along((-0.003, 0.001, 0.001, 0.001, 0.0), 5)[None] + spiky_generator.uniform(0.0, 0.004, len(chop_roots))[:, None] * numpy.linspace(0, 1, 5)[None])[..., None]
chop_widths = spiky_generator.uniform(0.0072, 0.0100, len(chop_roots))[:, None] * along((0.7, 1.0, 0.85, 0.55, 0.05), 5)
chop_locks = lock_shapes(chop_paths, chop_normals, chop_widths, chop_widths * 0.36, sides=5)
mesh_of_locks("HairSpikes", hair_spiky, joined(spike_locks, chop_locks), inset(spiky_volume, 0.004),
              numpy.concatenate([spiky_generator.uniform(0.86, 1.0, spike_count) * (0.74 + 0.26 * spike_top), spiky_generator.uniform(0.40, 0.62, len(chop_roots))]),
              root=numpy.concatenate([0.60 - 0.33 * spike_top, numpy.full(len(chop_roots), 0.75)]))

# ---------------------------------------------------------- hair: Máquina
# Clipper cut: a dense carpet of tiny hairs that gets shorter down the sides and ends in a skin fade, with a sharp line-up.
BUZZ_LINE = (1.853, 1.853, 1.852, 1.840, 1.778, 1.708, 1.662, 1.652, 1.655, 1.598, 1.570)
hair_buzz = slot("hair", "hair_buzz")


def buzz_height(points):
    """0 where the clipper starts, 1 on the top of the head."""
    return smoothstep(1.785, 1.875, points[:, 2])


shaved(hair_buzz, BUZZ_LINE, fade_between(BUZZ_LINE, 0.012, 0.125, 0.95, edge=0.92), rows=20, columns=80, tone=lambda points: SHAVED_TONE + 0.20 * buzz_height(points))
buzz_generator = numpy.random.default_rng(17)


def whorl(points, turn=0.55):
    """Hair that grows away from the crown, turning around it."""
    away = points - (SKULL_CENTER + unit(CROWN) * 0.18)
    return unit(away) + turn * unit(numpy.cross(away, unit(CROWN)))


buzz_roots, buzz_normals = spread_points(skull_field, lambda points: (points[:, 2] > 1.785) & (above_line(points, BUZZ_LINE) > 0.002), 0.0072, 21, voxel=0.0045)
buzz_top = buzz_height(buzz_roots)
buzz_flow = whorl(buzz_roots)
buzz_flow = unit(buzz_flow - buzz_normals * (buzz_flow * buzz_normals).sum(axis=1, keepdims=True))
buzz_directions = unit(buzz_normals * 0.50 + buzz_flow * 0.90 + buzz_generator.normal(0, 0.13, buzz_roots.shape))
buzz_locks = spikes(buzz_roots - buzz_normals * 0.0014, buzz_directions, -buzz_normals * 0.25, (0.0050 + 0.0075 * buzz_top) * buzz_generator.uniform(0.85, 1.2, len(buzz_roots)),
                    0.0026 + 0.0014 * buzz_top, 0.0014 + 0.0012 * buzz_top, buzz_normals, samples=3, sides=3, profile=(0.95, 1.0, 0.10))
buzz_locks["uv"] *= 0  # too small for hair lines
mesh_of_locks("HairBuzz", hair_buzz, buzz_locks, skull_field, (0.24 + 0.62 * buzz_top) * buzz_generator.uniform(0.80, 1.0, len(buzz_roots)), root=0.45, tip_from=0.9, shadow=0.6)

# ----------------------------------------------------------- hair: Cascão
# The haircut of the 2002 World Cup: everything is shaved to the skin, only a patch of very short hair stays on the front.
# Seen from above it is a triangle: a straight low line over the forehead and two cuts that run from the temples back to a
# round tip before the crown.
CASCAO_LINE = (1.849, 1.849, 1.8475, 1.839, 1.824, 1.810, 1.800, 1.800, 1.800, 1.800, 1.800)  # drops to a point at the temples
CASCAO_CORNER = (0.137, -0.093)
CASCAO_TIP = 0.014  # y of the tip: the crown is behind it
CASCAO_ROUNDNESS = 0.085
CASCAO_MIDDLE = (0.0, -0.40, 0.90)
hair_cascao = slot("hair", "hair_cascao")


def cascao_patch(points):
    """Positive inside of the patch, about in meters."""
    slope = (CASCAO_TIP - CASCAO_CORNER[1]) / (math.hypot(CASCAO_CORNER[0], CASCAO_ROUNDNESS) - CASCAO_ROUNDNESS)
    across = numpy.hypot(points[:, 0], CASCAO_ROUNDNESS)
    behind = CASCAO_TIP - slope * (across - CASCAO_ROUNDNESS) - points[:, 1]
    behind = behind / numpy.hypot(1, slope * points[:, 0] / across)
    return smooth_union(above_line(points, CASCAO_LINE), behind, 0.012)


def cascao_depth(points):
    """Distance to the edge of the patch, measured on the scalp."""
    gradient, normals = field_gradient(cascao_patch, points), field_normals(skull_field, points)
    along_scalp = gradient - normals * (gradient * normals).sum(axis=1, keepdims=True)
    return cascao_patch(points) / numpy.maximum(numpy.linalg.norm(along_scalp, axis=1), 0.2)


shaved(hair_cascao, cascao_patch, lambda points: 0.96 * smoothstep(0.0, 0.0022, cascao_depth(points)), rows=9, columns=128,
       tone=0.50, crown=CASCAO_MIDDLE, crisp=0.0030)
cascao_generator = numpy.random.default_rng(23)
cascao_roots, cascao_normals = spread_points(skull_field, lambda points: (points[:, 2] > 1.77) & (cascao_patch(points) > 0.0008), 0.0047, 31, voxel=0.0030)
cascao_full = smoothstep(0.0, 0.014, cascao_depth(cascao_roots))  # 0 at the edge, where the clipper leaves the hair shorter
cascao_flow = whorl(cascao_roots, 0.3)
cascao_flow = unit(cascao_flow - cascao_normals * (cascao_flow * cascao_normals).sum(axis=1, keepdims=True))
cascao_directions = unit(cascao_normals * 0.55 + cascao_flow * 0.80 * (0.4 + 0.6 * cascao_full[:, None]) + cascao_generator.normal(0, 0.24, cascao_roots.shape))
cascao_widths = (0.0022 + 0.0009 * cascao_full) * cascao_generator.uniform(0.85, 1.15, len(cascao_roots))
cascao_locks = spikes(cascao_roots - cascao_normals * 0.0012, cascao_directions, numpy.zeros_like(cascao_normals), (0.0052 + 0.0042 * cascao_full) * cascao_generator.uniform(0.80, 1.15, len(cascao_roots)),
                      cascao_widths, cascao_widths * 0.8, cascao_normals, samples=2, sides=3, profile=(1.0, 0.14))
cascao_locks["uv"] *= 0
# The hairs are lit almost like the scalp under them: with their own normals light hair gets dark specks on the shadow side.
cascao_light = numpy.repeat(unit(cascao_normals + cascao_generator.normal(0, 0.08, cascao_normals.shape)), 6, axis=0)
mesh_of_locks("HairCascao", hair_cascao, cascao_locks, skull_field, cascao_generator.uniform(0.74, 1.0, len(cascao_roots)), root=0.55, tip_from=0.9, shadow=0.4, normals=cascao_light)

# ------------------------------------------------------------ hair: Waves
# "360 waves": short hair brushed from the crown, with ripples that go all around and down to a low taper.
hair_waves = slot("hair", "hair_waves")
shaved(hair_waves, BUZZ_LINE, fade_between(BUZZ_LINE, 0.004, 0.044, 0.96, edge=0.95))
WAVES_LINE = (1.854, 1.854, 1.853, 1.843, 1.796, 1.746, 1.716, 1.706, 1.702, 1.646, 1.618)
WAVE_ROWS, WAVE_COLUMNS = 90, 84
wave_points, wave_faces, _ = scalp_patch(WAVES_LINE, WAVE_ROWS, WAVE_COLUMNS)
wave_normals = field_normals(skull_field, wave_points)
wave_turns = numpy.concatenate([[0.0], numpy.tile(numpy.arange(WAVE_COLUMNS) / WAVE_COLUMNS * 2 * math.pi, WAVE_ROWS)])
wave_grid = numpy.concatenate([numpy.repeat(wave_points[:1, None], WAVE_COLUMNS, axis=1), wave_points[1:].reshape(WAVE_ROWS, WAVE_COLUMNS, 3)])
wave_reach = numpy.cumsum(numpy.linalg.norm(numpy.diff(wave_grid, axis=0), axis=2), axis=0)
wave_distance = numpy.concatenate([[0.0], wave_reach.ravel()])
wave_to_edge = numpy.concatenate([[0.2], (wave_reach[-1] - wave_reach).ravel()])
wave_bend = smoothstep(0.012, 0.120, wave_distance)
wave_phase = wave_distance * 2 * math.pi / 0.0195 + wave_turns + wave_bend * (
    1.4 * numpy.sin(wave_turns * 6 + 1.1 * numpy.sin(wave_distance * 40)) + 1.0 * numpy.sin(wave_turns * 13 + wave_distance * 24) + 0.5 * numpy.sin(wave_turns * 23 - wave_distance * 31))
wave_ripple = 0.5 + 0.5 * numpy.sin(wave_phase + 0.55 * numpy.sin(wave_phase))
wave_side = smoothstep(math.radians(40), math.radians(60), head_angle(wave_points))
wave_surface = wave_points + wave_normals * (0.0010 - 0.0004 * wave_side + (0.0030 + 0.0042 * wave_ripple) * smoothstep(0.0, 0.018 + 0.034 * wave_side, wave_to_edge))[:, None]
wave_value = SHAVED_TONE + (0.10 + 0.78 * wave_ripple ** 1.3) * smoothstep(0.0, 0.012 + 0.075 * wave_side, wave_to_edge) ** (1 + 0.5 * wave_side)
wave_mesh = raw_mesh("HairWaves", wave_surface, wave_faces, hair_colors(wave_value))
set_vertex_uv(wave_mesh, numpy.column_stack([numpy.minimum(wave_turns, 2 * math.pi - wave_turns) / math.pi * 26, wave_distance * 8]))
place("HairWaves", wave_mesh, "hair", hair_waves)

# ----------------------------------------------------------- hair: Topete
# Pompadour: long locks roll up from the forehead and back; the sides are combed back and tapered.
QUIFF_LINE = (1.853, 1.853, 1.850, 1.834, 1.784, 1.724, 1.694, 1.694, 1.690, 1.640, 1.612)
hair_quiff = slot("hair", "hair_quiff")
shaved(hair_quiff, NATURAL_LINE, fade_between(NATURAL_LINE, 0.004, 0.062, 0.95))
quiff_sides = shell(lambda points: numpy.full(len(points), 0.0095), QUIFF_LINE, 0.040, 0.002)
QUIFF_TILT = math.radians(17)


def quiff_volume(points):
    tilt = numpy.array([[1, 0, 0], [0, math.cos(QUIFF_TILT), math.sin(QUIFF_TILT)], [0, -math.sin(QUIFF_TILT), math.cos(QUIFF_TILT)]])
    roll = ellipsoid_field(points, (0, -0.040, 1.897), (0.122, 0.142, 0.094), tilt)
    roll = numpy.maximum(roll, 1.846 - points[:, 2])
    return smooth_union(quiff_sides(points), roll, 0.026)


hair_inside(hair_quiff, inset(quiff_volume, 0.006), tone=lambda points: 0.14 - 0.08 * smoothstep(1.84, 1.88, points[:, 2]))
quiff_generator = numpy.random.default_rng(21)


def quiff_topness(points):
    return smoothstep(1.850, 1.905, points[:, 2]) * smoothstep(0.150, 0.112, numpy.abs(points[:, 0])) * smoothstep(0.17, 0.10, points[:, 1])


def quiff_flow(points, progress):
    top = quiff_topness(points)
    front = smoothstep(-0.105, -0.150, points[:, 1])
    upward = 2.4 * front * smoothstep(0.13, 0.10, numpy.abs(points[:, 0])) - 0.42 * (1 - top) * (1 - front)
    return numpy.column_stack([points[:, 0] * 0.9 * top + 0.14 * top, numpy.ones(len(points)), upward])


quiff_roots, _ = spread_points(quiff_volume, lambda points: above_line(points, QUIFF_LINE) > 0.0, 0.0191, 12)
quiff_top = numpy.maximum(quiff_topness(quiff_roots), smoothstep(-0.12, -0.15, quiff_roots[:, 1]) * smoothstep(0.125, 0.100, numpy.abs(quiff_roots[:, 0])))
quiff_lengths = fitted_lengths(quiff_volume, quiff_roots, quiff_flow, (0.072 + 0.062 * quiff_top) * quiff_generator.uniform(0.85, 1.15, len(quiff_roots)),
                               lambda points: above_line(points, QUIFF_LINE) > -0.012, quiff_generator)
kept = quiff_lengths > 0.018
quiff_roots, quiff_top, quiff_lengths, quiff_count = quiff_roots[kept], quiff_top[kept], quiff_lengths[kept], kept.sum()
quiff_light = numpy.maximum(quiff_top, smoothstep(1.70, 1.93, quiff_roots[:, 2]))
quiff_paths, quiff_normals = comb(quiff_volume, quiff_roots, quiff_flow, quiff_lengths, 8)
quiff_rise = along((-0.012, 0.002, 0.003, 0.002, 0.001), 8)[None] * (0.55 + 0.7 * quiff_top)[:, None] + (quiff_generator.uniform(0, 0.007, quiff_count) * quiff_top)[:, None] * numpy.linspace(0, 1, 8) ** 2
quiff_paths = quiff_paths + quiff_normals * quiff_rise[..., None]
quiff_widths = ((0.0082 + 0.0064 * quiff_top) * quiff_generator.uniform(0.80, 1.20, quiff_count))[:, None] * along((0.25, 0.95, 1.0, 0.74, 0.06), 8)
quiff_locks = lock_shapes(quiff_paths, quiff_normals, quiff_widths, quiff_widths * (0.34 + 0.14 * quiff_top)[:, None])
mesh_of_locks("HairQuiff", hair_quiff, quiff_locks, inset(quiff_volume, 0.006), (0.46 + 0.36 * quiff_light) * quiff_generator.uniform(0.80, 1.20, quiff_count),
              root=0.78 - 0.40 * quiff_top * smoothstep(0.06, -0.04, quiff_roots[:, 1]))

# ---------------------------------------------------------- hair: Moicano
# A crest of spikes from the forehead to the nape. The sides are shaved and disappear around the ears.
hair_mohawk = slot("hair", "hair_mohawk")


def mohawk_sides(points):
    height = above_line(points, NATURAL_LINE)
    behind = smoothstep(1.75, 1.62, points[:, 2]) * (points[:, 1] > 0)
    strip = smoothstep(0.050 - 0.026 * behind, 0.026 - 0.022 * behind, numpy.abs(points[:, 0])) * smoothstep(-0.02 + 0.03 * behind, 0.004 + 0.06 * behind, height)
    return numpy.maximum(0.96 * strip, 0.86 * smoothstep(0.024, 0.170, side_height(points, NATURAL_LINE)) * (0.50 + 0.50 * smoothstep(0.0, 0.045, height)))


shaved(hair_mohawk, NATURAL_LINE, mohawk_sides, rows=18, columns=80)
mohawk_generator = numpy.random.default_rng(13)
crest_angles = numpy.linspace(math.radians(10), math.radians(215), 400)
crest_line = on_skull(numpy.column_stack([numpy.zeros(400), -numpy.cos(crest_angles), numpy.sin(crest_angles)]))
crest_line = crest_line[above_line(crest_line, NATURAL_LINE) > 0.004]
crest_lengths = numpy.concatenate([[0], numpy.cumsum(numpy.linalg.norm(numpy.diff(crest_line, axis=0), axis=1))])
crest_total = crest_lengths[-1]
crest_places, crest_sides = [], []
for row, place_along in enumerate(numpy.arange(0.004, crest_total, 0.0145)):
    lanes = (-1.0, -0.33, 0.33, 1.0) if row % 2 else (-0.67, 0.0, 0.67)
    crest_places += [place_along] * len(lanes)
    crest_sides += lanes
crest_ratio = numpy.clip(numpy.array(crest_places) + mohawk_generator.uniform(-0.003, 0.003, len(crest_places)), 0, crest_total) / crest_total
crest_half_width = 0.036 * numpy.interp(crest_ratio, (0, 0.08, 0.7, 1), (0.70, 1.0, 0.92, 0.30))
crest_across = numpy.array(crest_sides) * crest_half_width
crest_middle = numpy.column_stack([numpy.interp(crest_ratio * crest_total, crest_lengths, crest_line[:, axis]) for axis in range(3)])
crest_roots = project_to_surface(skull_field, crest_middle + numpy.column_stack([crest_across, numpy.zeros((len(crest_across), 2))]))
crest_normals = field_normals(skull_field, crest_middle)
crest_heights = numpy.interp(crest_ratio, (0, 0.05, 0.22, 0.45, 0.70, 0.88, 1), (0.066, 0.090, 0.122, 0.122, 0.096, 0.066, 0.042))
crest_heights = crest_heights * (1 - 0.22 * numpy.abs(crest_sides)) * mohawk_generator.uniform(0.80, 1.14, len(crest_across))
crest_down = smoothstep(0.36, 0.92, crest_ratio)
crest_directions = unit(crest_normals + numpy.column_stack([crest_across * 7.5, numpy.full(len(crest_across), 0.16), 0.10 - 1.35 * crest_down]))
crest_directions, _ = gathered(crest_directions, crest_roots, crest_heights, len(crest_across) // 5, 0.42, 3)
crest_bends = numpy.column_stack([numpy.zeros(len(crest_across)), numpy.full(len(crest_across), 0.14), numpy.zeros(len(crest_across))])
crest_locks = spikes(crest_roots - crest_normals * 0.006, crest_directions, crest_bends, crest_heights, mohawk_generator.uniform(0.0135, 0.0185, len(crest_across)),
                     mohawk_generator.uniform(0.0085, 0.0110, len(crest_across)), numpy.tile([1.0, 0.0, 0.0], (len(crest_across), 1)), samples=7, sides=6)
mesh_of_locks("HairMohawk", hair_mohawk, crest_locks, skull_field, mohawk_generator.uniform(0.66, 1.0, len(crest_across)), root=0.14, tip_from=0.62)

# ------------------------------------------------------- hair: Trança nagô
# Cornrows: real three-strand plaits that follow the scalp from the forehead to the nape and end in short tails.
hair_braids = slot("hair", "hair_braids")
shaved(hair_braids, NATURAL_LINE, fade_between(NATURAL_LINE, 0.002, 0.060, 0.74, edge=0.80))
BRAID_PITCH = 0.0398
BRAID_ROWS = 13


def plait(path, up_directions, half_widths, strand_ratio=0.86):
    """Three strands that cross over each other along a path: a parts dictionary like lock_shapes."""
    distance = numpy.concatenate([[0], numpy.cumsum(numpy.linalg.norm(numpy.diff(path, axis=0), axis=1))])
    samples = int(distance[-1] / (BRAID_PITCH / 7.0))
    stations = numpy.linspace(0, distance[-1], samples)
    half_width = numpy.interp(stations, distance, half_widths)
    path = numpy.column_stack([numpy.interp(stations, distance, path[:, axis]) for axis in range(3)])
    up_directions = unit(numpy.column_stack([numpy.interp(stations, distance, up_directions[:, axis]) for axis in range(3)]))
    sideways = unit(numpy.cross(up_directions, unit(numpy.gradient(path, axis=0))))
    strands = []
    for strand in range(3):
        turn = 2 * math.pi * (stations / BRAID_PITCH + strand / 3)
        strands.append(path + sideways * (numpy.sin(turn) * half_width)[:, None] + up_directions * ((numpy.sin(2 * turn) * 0.44 + 0.25) * half_width)[:, None])
    widths = numpy.repeat((strand_ratio * half_width)[None], 3, axis=0)
    return lock_shapes(numpy.stack(strands), numpy.repeat(up_directions[None], 3, axis=0), widths, widths * 0.90, sides=6, underside=1.0)


def spline(anchors, samples):
    """Smooth curve through anchor points."""
    positions = numpy.concatenate([[0], numpy.cumsum(numpy.linalg.norm(numpy.diff(anchors, axis=0), axis=1))])
    query = numpy.linspace(0, positions[-1], samples)
    return numpy.column_stack([smooth_profile(positions, anchors[:, axis], query) for axis in range(3)])


def around_head(angle, height):
    """Point of the scalp at an angle (0 = forehead, 180 = nape; the sign is the side) and a height."""
    angle, reach = math.radians(angle), numpy.linspace(0.02, 0.30, 400)
    points = numpy.column_stack([reach * math.sin(angle), SKULL_CENTER[1] - reach * math.cos(angle), numpy.full(400, height)])
    return points[numpy.argmin(numpy.abs(skull_field(points)))]


braid_parts = []
for braid_row in range(BRAID_ROWS):
    place_across = (braid_row / (BRAID_ROWS - 1) - 0.5) * 2  # -1..1 from the right temple to the left one
    side = abs(place_across)
    start_angle = 62 * place_across
    start_height = float(smooth_profile(LINE_ANGLES, NATURAL_LINE, numpy.radians([62 * side]))[0]) + 0.004 + 0.080 * smoothstep(0.84, 1.0, side)
    over_angle = math.radians(74) * place_across  # where the row passes over the top of the head
    over = on_skull([[math.sin(over_angle), 0.12, math.cos(over_angle)]])[0]
    end_angle = 180 - 60 * side
    end = around_head(math.copysign(end_angle, place_across), float(smooth_profile(LINE_ANGLES, NATURAL_LINE, numpy.radians([end_angle]))[0]) + 0.006)
    behind = on_skull([unit(over - SKULL_CENTER) * 0.75 + unit(end - SKULL_CENTER) + numpy.array([0, 0.62, 0.10])])[0]
    row_points = spline(numpy.stack([around_head(start_angle, start_height), over, behind, end]), 90)
    row_points = on_skull(row_points - SKULL_CENTER)
    row_normals = field_normals(skull_field, row_points)
    tail_steps = numpy.linspace(0, 1, 12)[1:, None]
    tail_length = 0.050 + 0.016 * math.cos(braid_row * 2.1)
    leaving = unit(row_points[-1] - row_points[-6])
    tail = row_points[-1] + tail_length * (leaving * (tail_steps - 0.5 * tail_steps ** 2) + numpy.array([0.0, 0.10, -1.0]) * 0.62 * tail_steps ** 2)
    row_path = numpy.concatenate([row_points, tail])
    along_row = numpy.linspace(0, 1, len(row_points))
    half_widths = numpy.concatenate([numpy.interp(along_row, (0, 0.05, 0.35, 0.65, 1), (0.0045, 0.0078, 0.0098, 0.0092, 0.0066)), 0.0066 - 0.0032 * tail_steps[:, 0] ** 2])
    row_ups = numpy.concatenate([row_normals, numpy.repeat(row_normals[-1:], len(tail), axis=0)])
    braid_parts.append(plait(row_path + row_ups * (0.45 * half_widths)[:, None], row_ups, half_widths))
braid_locks = joined(*braid_parts)
braid_locks["progress"] = numpy.full(len(braid_locks["progress"]), 1.0)
mesh_of_locks("HairBraids", hair_braids, braid_locks, skull_field, numpy.random.default_rng(2).uniform(0.86, 1.0, braid_locks["count"]), shadow=2.2)

# ------------------------------------------------------------ hair: Dreads
# Thick locs of many lengths that go back from the forehead, over the ears, and hang behind them.
hair_dreads = slot("hair", "hair_dreads")
shaved(hair_dreads, NATURAL_LINE, fade_between(NATURAL_LINE, 0.0, 0.016, 0.95))


def falling_volume(thickness, reach, width, line=NATURAL_LINE):
    """Hair over the skull with a curtain behind it, down to `reach`."""
    cover = shell(lambda points: numpy.full(len(points), thickness), line, 0.030, 0.003)
    middle, half = (1.80 + reach) / 2, (1.80 - reach) / 2 + 0.03

    def field(points):
        curtain = ellipsoid_field(points, (0, 0.104, middle), (width, 0.098, half))
        curtain = numpy.maximum(curtain, 0.058 - points[:, 1])
        return smooth_union(cover(points), curtain, 0.040)
    return field


def tucked_behind_ears(points):
    """Hair stays off the face and goes over or behind the ears."""
    over_ears = points[:, 2] > smooth_profile(LINE_ANGLES, (1.842, 1.840, 1.816, 1.778, 1.738, 1.716, 1.712, 1.712, 1.708, 1.3, 1.3), head_angle(points))
    return over_ears | (points[:, 1] > 0.066)


def dreads_flow(points, progress):
    """Everything goes back from the forehead; it only falls once it is behind the ears."""
    top = smoothstep(1.80, 1.93, points[:, 2])
    front = smoothstep(0.110, 0.020, points[:, 1])
    return numpy.column_stack([points[:, 0] * (1.0 + 2.6 * top) - 0.10 * top, 0.15 + 1.25 * front, -(1 - 0.75 * top) * (1 - 0.62 * front)]) + 1.2 * hairline_lift(points)


dreads_generator = numpy.random.default_rng(17)
dreads_volume = falling_volume(0.013, 1.500, 0.160)
dread_roots, _ = spread_points(skull_field, lambda points: above_line(points, NATURAL_LINE) > 0.003, lambda points: 0.0286 - 0.0050 * smoothstep(1.84, 1.90, points[:, 2]), 17)
dread_count = len(dread_roots)
dread_lengths = (0.130 + 0.110 * smoothstep(1.72, 1.90, dread_roots[:, 2])) * dreads_generator.uniform(0.72, 1.14, dread_count)
dread_lengths = fitted_lengths(dreads_volume, dread_roots, dreads_flow, dread_lengths, lambda points: tucked_behind_ears(points) & (points[:, 2] > 1.480), dreads_generator)
kept = dread_lengths > 0.026
dread_roots, dread_lengths, dread_count = dread_roots[kept], dread_lengths[kept], kept.sum()
DREAD_SAMPLES = 15
dread_paths, dread_ups = comb(dreads_volume, dread_roots, dreads_flow, dread_lengths, DREAD_SAMPLES, inertia=0.45)
dread_ratio = numpy.linspace(0, 1, DREAD_SAMPLES)[None]
dread_layer = (dreads_generator.uniform(-0.002, 0.016, dread_count) + 0.008 * smoothstep(1.84, 1.92, dread_roots[:, 2]))[:, None]
dread_rise = along((-0.022, 0.003, 0.005, 0.004, 0.003), DREAD_SAMPLES)[None] + dread_layer * smoothstep(0.0, 0.25, dread_ratio)
dread_side = unit(numpy.cross(dread_ups, numpy.gradient(dread_paths, axis=1)))
dread_sway = 0.0045 * numpy.sin(dread_ratio * 6 + dreads_generator.uniform(0, 6, dread_count)[:, None]) * dread_ratio
dread_knots = 1 + 0.17 * numpy.sin(numpy.arange(DREAD_SAMPLES)[None] * 2.5 + dreads_generator.uniform(0, 6, dread_count)[:, None])
dread_widths = dreads_generator.uniform(0.0100, 0.0132, dread_count)[:, None] * along((0.70, 0.95, 1.0, 1.0, 0.62), DREAD_SAMPLES)[None] * dread_knots
dread_widths[:, -1] *= 0.45  # rounded ends
dread_paths = dread_paths + dread_ups * dread_rise[..., None] + dread_side * dread_sway[..., None]
dread_paths = untangled(dread_paths, 0.0205, skull_field)
dread_locks = lock_shapes(dread_paths, dread_ups, dread_widths, dread_widths * 0.94, sides=7, underside=1.0)
mesh_of_locks("HairDreads", hair_dreads, dread_locks, skull_field, dreads_generator.uniform(0.46, 1.0, dread_count), root=0.34, tip_from=0.6, shadow=2.4)

# ---------------------------------------------------------- hair: Comprido
# Long layers with a parting on one side, tucked behind the ears and falling on the back. The tips lie on the shirt, so
# the lower part follows the body when the head turns (long_hair_weights in build_rig.py).
hair_long = slot("hair", "hair_long")
shaved(hair_long, NATURAL_LINE, fade_between(NATURAL_LINE, 0.0, 0.050, 0.95))
long_generator = numpy.random.default_rng(23)
LONG_TIPS = 1.335
long_cover = shell(lambda points: numpy.full(len(points), 0.018), NATURAL_LINE, 0.030, 0.003)
LONG_LEVELS = (1.300, 1.360, 1.450, 1.560, 1.680, 1.800)
LONG_WIDTHS = (0.118, 0.132, 0.150, 0.160, 0.163, 0.158)
LONG_BACKS = (0.152, 0.154, 0.164, 0.186, 0.201, 0.196)


def long_volume(points):
    """The hair over the head and a mantle that goes down behind the ears, over the neck and the back of the shirt."""
    width = smooth_profile(LONG_LEVELS, LONG_WIDTHS, points[:, 2])
    depth = smooth_profile(LONG_LEVELS, LONG_BACKS, points[:, 2]) - 0.070
    mantle = (numpy.hypot(points[:, 0] / width, (points[:, 1] - 0.070) / depth) - 1) * depth
    mantle = numpy.maximum(numpy.maximum(mantle, 0.060 - points[:, 1]), numpy.maximum(points[:, 2] - 1.80, LONG_TIPS - 0.04 - points[:, 2]))
    return smooth_union(long_cover(points), mantle, 0.040)


LONG_PARTING = 0.038


def long_inside(points):
    before_ears = numpy.minimum(0.066 - points[:, 1], 1.745 - points[:, 2])
    return numpy.maximum(numpy.maximum(inset(long_volume, 0.010)(points), before_ears), LONG_TIPS + 0.150 - points[:, 2])  # shorter than the locks


hair_inside(hair_long, long_inside, tone=lambda points: 0.10 + 0.22 * smoothstep(1.84, 1.91, points[:, 2]), triangles=1500, name="HairCapLong", lines=24)


def long_flow(points, progress):
    """From the parting to the sides, down to the temples, back over the ears and then straight down."""
    away = unit(numpy.column_stack([points[:, 0] - LONG_PARTING, points[:, 1] - numpy.minimum(points[:, 1], 0.040) + 1e-4, numpy.zeros(len(points))]))
    front = smoothstep(0.095, 0.020, points[:, 1])
    top = smoothstep(1.82 - 0.03 * front, 1.94 - 0.02 * front, points[:, 2])
    at_temples = smoothstep(1.85, 1.765, points[:, 2]) * front
    lifted = 0.75 * smoothstep(1.765, 1.70, points[:, 2]) * front  # over the ear
    near_line = smoothstep(0.024, 0.004, above_line(points, NATURAL_LINE)) * front
    level = away * (0.10 + 0.90 * top)[:, None]
    return level + numpy.column_stack([numpy.zeros(len(points)), front * 0.30 + 1.9 * at_temples + 0.7 * near_line,
                                       lifted + 0.5 * near_line - (1 - 0.80 * top) * (1 - 0.75 * at_temples)])


long_roots, _ = spread_points(long_volume, lambda points: (above_line(points, NATURAL_LINE) > 0.002) & (points[:, 2] > 1.68), 0.0230, 23)
# Both sides of the parting have their own row of roots: a thin clean line, not a bald strip.
parting_y = numpy.arange(-0.142, 0.046, 0.0125)
parting_roots = numpy.concatenate([numpy.column_stack([numpy.full(len(parting_y), LONG_PARTING + side), parting_y + side * 0.6, numpy.full(len(parting_y), 1.95)]) for side in (-0.0030, 0.0030)])
parting_end = 2 * math.pi * numpy.arange(9) / 9  # behind the parting the hair falls all around
parting_roots = numpy.concatenate([parting_roots, numpy.column_stack([LONG_PARTING + 0.010 * numpy.sin(parting_end), 0.044 + 0.010 * numpy.cos(parting_end), numpy.full(9, 1.95)])])
parting_places = parting_roots[:, :2].copy()
for _ in range(6):  # down to the hair without sliding away from the line
    parting_roots[:, :2] = parting_places
    parting_roots = project_to_surface(long_volume, parting_roots, iterations=4, max_step=0.02)
parting_roots = parting_roots[above_line(parting_roots, NATURAL_LINE) > 0.002]
far_from_parting = ((long_roots[:, None] - parting_roots[None]) ** 2).sum(axis=2).min(axis=1) > 0.013 ** 2
long_roots = numpy.concatenate([long_roots[far_from_parting], parting_roots])
long_count = len(long_roots)
long_ends = LONG_TIPS + long_generator.uniform(-0.004, 0.060, long_count)
long_lengths = (0.300 + 0.130 * smoothstep(1.72, 1.93, long_roots[:, 2])) * long_generator.uniform(0.62, 1.12, long_count)
long_lengths = fitted_lengths(long_volume, long_roots, long_flow, long_lengths, lambda points: tucked_behind_ears(points) & off_the_ears(points, 0.012) & (points[:, 2] > numpy.repeat(long_ends, 34)), long_generator, samples=34)
kept = (long_lengths > 0.055) & ~((above_line(long_roots, NATURAL_LINE) < 0.006) & (head_angle(long_roots) > math.radians(36)))
long_roots, long_lengths, long_count = long_roots[kept], long_lengths[kept], kept.sum()
LONG_SAMPLES = 13
long_paths, long_ups = comb(long_volume, long_roots, long_flow, long_lengths, LONG_SAMPLES, inertia=0.40)
long_side = unit(numpy.cross(long_ups, numpy.gradient(long_paths, axis=1)))
ratio = numpy.linspace(0, 1, LONG_SAMPLES)[None]
long_sway = 0.0060 * numpy.sin(ratio * 5.0 + long_paths[:, 0, 0][:, None] * 30 + long_generator.uniform(-0.5, 0.5, long_count)[:, None]) * ratio * smoothstep(0.06, 0.16, long_lengths)[:, None]
long_rise = along((-0.018, 0.002, 0.003, 0.003, 0.003), LONG_SAMPLES)[None] + long_generator.uniform(-0.002, 0.004, long_count)[:, None]
near_parting = smoothstep(0.045, 0.015, numpy.abs(long_roots[:, 0] - LONG_PARTING)) * smoothstep(0.046, 0.026, long_roots[:, 1]) * smoothstep(1.835, 1.865, long_roots[:, 2])
long_rise[:, 0] += 0.0110 * near_parting  # the locks show right from the parting: a thin line
long_paths = long_paths + long_side * long_sway[..., None] + long_ups * long_rise[..., None]
at_hairline = smoothstep(0.030, 0.008, above_line(long_roots, NATURAL_LINE)) * (long_roots[:, 1] < 0.02)
long_widths = (long_generator.uniform(0.0120, 0.0180, long_count) * (1 - 0.25 * at_hairline))[:, None] * (along((0.12, 0.90, 1.0, 0.85, 0.05), LONG_SAMPLES)[None] + near_parting[:, None] * along((0.55, 0.10, 0, 0, 0), LONG_SAMPLES)[None])
long_locks = lock_shapes(long_paths, long_ups, long_widths, long_widths * 0.36)
# Between the ears and the shoulders the hair is seen from the front: locks that hang beside the neck (across, depth).
BESIDE_PLACES = ((0.056, 0.064), (0.070, 0.058), (0.083, 0.056), (0.096, 0.057), (0.109, 0.056), (0.122, 0.057), (0.134, 0.057), (0.144, 0.060), (0.150, 0.069), (0.151, 0.080))
beside_x = numpy.array([side * across for side in (-1, 1) for across, _ in BESIDE_PLACES])
beside_y = numpy.array([depth for _ in (-1, 1) for _, depth in BESIDE_PLACES])
beside_count = len(beside_x)
beside_top = 1.665 + long_generator.uniform(0, 0.02, beside_count)
beside_end = 1.392 + long_generator.uniform(0, 0.050, beside_count)
beside_heights = beside_top[:, None] + (beside_end - beside_top)[:, None] * ratio
beside_paths = numpy.stack([beside_x[:, None] * (1 - 0.10 * ratio) + 0.004 * numpy.sin(ratio * 5 + long_generator.uniform(0, 6, beside_count)[:, None]),
                            beside_y[:, None] + 0.004 * ratio + long_generator.uniform(-0.002, 0.002, beside_count)[:, None], beside_heights], axis=2)
beside_ups = unit(numpy.column_stack([numpy.sign(beside_x) * smoothstep(0.136, 0.148, numpy.abs(beside_x)) * 2.5, -numpy.ones(beside_count) + 0.9 * smoothstep(0.060, 0.078, beside_y), numpy.zeros(beside_count)]))
beside_widths = long_generator.uniform(0.0095, 0.0130, beside_count)[:, None] * along((0.6, 1.0, 1.0, 0.80, 0.05), LONG_SAMPLES)[None]
beside_locks = lock_shapes(beside_paths, numpy.repeat(beside_ups[:, None], LONG_SAMPLES, axis=1), beside_widths, beside_widths * 0.42)
long_tones = numpy.concatenate([long_generator.uniform(0.66, 1.0, long_count), long_generator.uniform(0.50, 0.74, beside_count)])
long_starts = numpy.concatenate([0.72 - 0.34 * numpy.maximum(near_parting, at_hairline), numpy.full(beside_count, 0.45)])
mesh_of_locks("HairLong", hair_long, joined(long_locks, beside_locks), inset(long_volume, 0.010), long_tones, root=long_starts, tip_from=0.40, shadow=1.6)
