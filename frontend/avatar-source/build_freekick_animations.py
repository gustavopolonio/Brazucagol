"""Animates the free kick (three kicks with each foot, the wall and the waiting goalkeeper) on the skeleton of the avatar.

    blender -b frontend/avatar-source/avatar.blend --python-exit-code 1 --python frontend/avatar-source/build_freekick_animations.py

It first builds the avatar and its rig in memory, and then everything of build_penalty_animations.py except its file: the legs, the
arms, the builds, the mirror and the export are the same functions, so both kicks follow the same rules. It saves no .blend and writes
only frontend/public/penalty/freekick-animations.glb: the skeleton and the clips. The goalkeeper dives with the clips of the penalty.
The clips, their moments and how to play them are explained in README-freekick.md. The places are in freekick_layout.py.

Space of a clip: Blender's, with the character at the origin looking at -Y and his left at +X (glTF: +Z and +X).
"""
import math
import os
import sys

import bpy
import numpy
from mathutils import Matrix, Vector

if "keeper_maker" not in globals():
    SOURCE_DIRECTORY = os.path.dirname(bpy.data.filepath)
    if os.path.basename(bpy.data.filepath) != "avatar.blend":
        raise RuntimeError("Open frontend/avatar-source/avatar.blend before running this script.")
    SKIP_EXPORT = True  # avatar.glb stays as it is
    PENALTY_EXPORT_PATH = None  # and penalty-animations.glb too
    for script_name in ("build_avatar.py", "build_rig.py", "build_penalty_animations.py"):
        exec(open(os.path.join(SOURCE_DIRECTORY, script_name)).read())
    FREEKICK_EXPORT_PATH = os.path.join(os.path.dirname(SOURCE_DIRECTORY), "public", "penalty", "freekick-animations.glb")
sys.dont_write_bytecode = True  # no __pycache__ in the repository
sys.path.insert(0, SOURCE_DIRECTORY)
import freekick_layout as layout  # noqa: E402

# The functions of the penalty read these names, so from here on they work for the free kick.
CONTACT_SECONDS = 1.40
BALL_PLACE = Vector((layout.KICKER_PLACE[0] - layout.BALL_SPOT[0], layout.BALL_SPOT[2] - layout.KICKER_PLACE[2], BALL_RADIUS))  # from the kicker, who is turned to the goal
LEFT_FOOTED_START = Vector((2 * BALL_PLACE.x, 0, 0))
PENALTY_CLIPS.clear()

# ---------------------------------------------------------------------- kicks
# He stands with his legs apart, 2.95 m behind the ball and 1.15 m to its left, runs five steps in a curve and hits it. As in the
# penalty all of this is written for the right foot, and sideways places are from the ball, to the left of the kicker.
FREEKICK_SECONDS = 2.40
START_HEADING = -14.0  # he already looks to where he will run
START_SPREAD, START_DROP = 15.0, 0.032  # degrees each leg opens, and how much lower the hips are with the legs apart
START_FEET = {"left": 12.0, "right": -16.0}  # degrees the feet point outwards
STEP_SECONDS = (0.0, 0.12, 0.32, 0.55, 0.77, 1.00, 1.25, 1.40, 1.58, 1.86, 2.14, FREEKICK_SECONDS)
STEP_DISTANCES = (-BALL_PLACE.y, 2.925, 2.63, 2.16, 1.63, 1.07, 0.46, 0.28, 0.08, -0.24, -0.41, KICK_END.y)  # from the hips to the ball, along the run
TAKE_OFF, TOUCH_DOWN = 1.17, 1.90  # of the kicking foot

# The names are explained at KICKS in build_penalty_animations.py. What meets the ball (strike) is the same as there.
FREEKICKS = {
    # Curled over the wall: he comes from far outside, wraps the foot around the ball and the leg goes on across the body.
    "left": {
        "sideways": (-BALL_PLACE.x, 1.155, 1.175, 1.15, 1.05, 0.83, 0.49, 0.355, 0.255, 0.13, 0.10, KICK_END.x),
        "plant": (0.32, 0.13, 4.0),
        "hips_heading": ((0, START_HEADING), (0.12, -13), (0.32, -4), (0.55, -11), (0.77, -20), (1.00, -34), (1.25, -60), (1.40, -10), (1.56, 35), (1.80, 27), (2.10, 2), (FREEKICK_SECONDS, 0)),
        "leg_heading": ((1.10, -30), (1.25, -40), (1.40, 7), (1.56, 41), (1.80, 30), (2.00, 5)),
        "leg_outwards": (13, 15, 18, 8, -6, -4),
        "toes_out": ((1.10, 0), (1.28, 18), (1.40, 30), (1.56, 14), (1.80, 8), (2.00, 8)),
        "strike": KICKS["left"]["strike"],
        "chest_turn": ((0, 0), (0.32, 10), (0.55, -10), (0.77, 10), (1.00, -4), (1.25, 30), (1.40, 4), (1.56, -28), (1.80, -15), (2.10, 0), (FREEKICK_SECONDS, 0)),
        "look": 10.0,
    },
    # Lifted over the wall with the instep.
    "center": {
        "sideways": (-BALL_PLACE.x, 1.15, 1.15, 1.10, 0.97, 0.74, 0.43, 0.32, 0.245, 0.14, 0.10, KICK_END.x),
        "plant": (0.29, 0.14, 0.0),
        "hips_heading": ((0, START_HEADING), (0.12, -13), (0.32, -5), (0.55, -11), (0.77, -18), (1.00, -29), (1.25, -46), (1.40, -13), (1.56, 14), (1.80, 9), (2.10, 0), (FREEKICK_SECONDS, 0)),
        "leg_heading": ((1.10, -22), (1.25, -26), (1.40, -5), (1.56, 7), (1.80, 4), (2.00, 0)),
        "leg_outwards": (10, 12, 14, 10, 4, 3),
        "toes_out": ((1.10, 0), (1.28, 10), (1.40, 16), (1.56, 6), (1.80, 6), (2.00, 10)),
        "strike": KICKS["center"]["strike"],
        "chest_turn": ((0, 0), (0.32, 10), (0.55, -10), (0.77, 10), (1.00, -6), (1.25, 24), (1.40, 3), (1.56, -18), (1.80, -9), (2.10, 0), (FREEKICK_SECONDS, 0)),
        "look": 0.0,
    },
    # Pushed around the wall with the inside of the foot: the hips stay open.
    "right": {
        "sideways": (-BALL_PLACE.x, 1.145, 1.12, 1.03, 0.87, 0.64, 0.38, 0.30, 0.22, 0.14, 0.10, KICK_END.x),
        "plant": (0.28, 0.14, -8.0),
        "hips_heading": ((0, START_HEADING), (0.12, -14), (0.32, -8), (0.55, -13), (0.77, -18), (1.00, -24), (1.25, -48), (1.40, -36), (1.56, -24), (1.80, -12), (2.10, 0), (FREEKICK_SECONDS, 0)),
        "leg_heading": ((1.10, -12), (1.25, -22), (1.40, -20), (1.56, -22), (1.80, -14), (2.00, -4)),
        "leg_outwards": (9, 16, 10, 13, 13, 7),
        "toes_out": ((1.10, 0), (1.28, 40), (1.40, 62), (1.56, 46), (1.80, 14), (2.00, 12)),
        "strike": KICKS["right"]["strike"],
        "chest_turn": ((0, 0), (0.32, 10), (0.55, -10), (0.77, 10), (1.00, -8), (1.25, 20), (1.40, 15), (1.56, 4), (1.80, 4), (2.10, 0), (FREEKICK_SECONDS, 0)),
        "look": -10.0,
    },
}
# seconds, degrees of the thigh forwards and of the knee
FREEKICK_LEG = ((1.25, -33, 94), (1.325, -5, 114), (1.435, 52, 38), (1.48, 67, 20), (1.60, 84, 12), (1.75, 58, 40))
FREEKICK_TOES = ((1.10, 20), (1.18, 36), (1.30, 14), (1.40, 2), (1.52, 26), (1.70, 14), (1.84, 0), (2.00, 0))

# seconds, (degrees backwards, outwards, elbow)
FREEKICK_ARMS = {
    "left": ((0.0, (4, 22, 20)), (0.14, (-12, 28, 50)), (0.32, (34, 34, 66)), (0.55, (-36, 24, 88)), (0.77, (40, 37, 74)), (1.00, (-38, 27, 88)), (1.25, (40, 66, 36)),
             (1.40, (-2, 72, 30)), (1.58, (-54, 40, 44)), (1.82, (-20, 28, 34)), (2.10, (0, 24, 22)), (FREEKICK_SECONDS, (0, 24, 20))),
    "right": ((0.0, (4, 22, 20)), (0.14, (12, 28, 50)), (0.32, (-34, 24, 84)), (0.55, (38, 37, 74)), (0.77, (-38, 24, 90)), (1.00, (40, 37, 74)), (1.25, (-32, 36, 74)),
              (1.40, (14, 44, 50)), (1.58, (48, 48, 34)), (1.82, (24, 36, 32)), (2.10, (2, 26, 22)), (FREEKICK_SECONDS, (0, 24, 20))),
}
# He leans away from the ball more than in the penalty.
FREEKICK_BODY = {
    "drop": ((0.0, START_DROP), (0.12, 0.054), (0.22, 0.054), (0.40, 0.072), (0.515, 0.046), (0.63, 0.074), (0.74, 0.046), (0.855, 0.076), (0.97, 0.048), (1.085, 0.078), (1.22, 0.066),
             (1.29, 0.066), (1.37, 0.050), (1.46, 0.045), (1.58, 0.032), (1.80, 0.044), (1.94, 0.062), (2.16, 0.025), (FREEKICK_SECONDS, STANDING_DROP)),
    "pitch": ((0.0, 0), (0.14, 9), (0.50, 12), (1.00, 9), (1.25, -5), (1.40, -8), (1.56, -11), (1.80, 2), (2.00, 5), (2.22, 1), (FREEKICK_SECONDS, 0)),
    "roll": ((0.0, 0), (0.70, 0), (1.05, 3), (1.30, 16), (1.44, 16), (1.62, 8), (1.86, 0), (2.10, 0), (FREEKICK_SECONDS, 0)),
    "chest_pitch": ((0.0, -1.3), (0.14, 6), (0.50, 8), (1.00, 7), (1.25, -5), (1.40, 12), (1.56, 24), (1.80, 13), (2.06, 2), (FREEKICK_SECONDS, -1.3)),
    "chest_roll": ((0.0, 1), (0.70, 0), (1.10, 0), (1.30, -5), (1.44, -6), (1.62, -3), (1.90, 0), (FREEKICK_SECONDS, 1)),
    # where the face points to: down to the ball until the foot meets it, then up, after the ball that flies over the wall
    "head_pitch": ((0.0, -1), (0.20, 5), (0.70, 10), (1.15, 20), (1.40, 24), (1.50, 20), (1.72, -7), (2.05, -7), (FREEKICK_SECONDS, -1)),
}
FREEKICK_FACE = ((0.0, START_HEADING + 4), (0.30, -18), (1.10, -22), (1.30, -14), (1.46, -10))


def turned_pose(pose, degrees):
    """The pose of someone who faces another way. The parts that are written from their parent turn with it."""
    turn = heading_matrix(degrees)
    turned = {name: ("aim", turn @ Vector(value[1]), turn @ Vector(value[2])) if value[0] == "aim" else value for name, value in pose.items()}
    return {**turned, "hips": ("whole", turn.to_quaternion())}


def start_foot(side_name):
    """The footprint and the heading of a foot before the run."""
    turn = heading_matrix(START_HEADING)
    aside = HIP_JOINTS[side_name].x + SIDES[side_name] * LEG_LENGTH * math.sin(math.radians(START_SPREAD))
    return turn @ Vector((aside, 0.0, 0.0)) + UP * ankle_z, START_HEADING + START_FEET[side_name]


def ready_to_kick(seconds):
    """Before the run: the legs apart, a deep breath, and a look down at the ball between two looks at the goal."""
    pose = standing_proud("fat", seconds, look=lambda moment: 0.0)
    breath = breath_amount(seconds)
    pose = turned_pose(pose, START_HEADING)
    pose["spine_offset"] = (0, 0, 0.0075 * breath)
    for side_name in SIDES:
        pose[f"arm_{side_name}_offset"] = (0, -0.002 * breath, 0.0065 * breath)
    pose["spine"] = ("turn", -1.3 - 2.4 * breath, 1.0, 3.0)
    at_ball = ease(0.95, 1.55, seconds) * (1 - ease(2.35, 3.05, seconds))
    pose["head"] = ("whole", turn_matrix(-1 + 20 * at_ball, -1.5, FREEKICK_FACE[0][1] - 8 * at_ball).to_quaternion())
    pose["hips_offset"] = Vector((0, 0, 0.0016 * breath - START_DROP))
    hips_place = pose["hips_offset"] + UP * HIP_Z
    hips_rotation = heading_matrix(START_HEADING)
    for side_name in SIDES:
        footprint, heading = start_foot(side_name)
        foot_rotation = heading_matrix(heading)
        leg_pose(pose, side_name, hips_place + hips_rotation @ HIP_JOINTS[side_name], footprint, knee_direction(side_name, hips_rotation, foot_rotation), foot_rotation)
    return pose


def freekick_maker(direction):
    """A function of the seconds with the pose of the kick: kick_maker of the penalty with one more step and other keys."""
    kick = FREEKICKS[direction]

    def from_ball(sideways, behind, height=0.0):
        return Vector((BALL_PLACE.x + sideways, BALL_PLACE.y + behind, height))

    hips_path = smooth_curve([(seconds, tuple(from_ball(sideways, distance).xy)) for seconds, sideways, distance in zip(STEP_SECONDS, kick["sideways"], STEP_DISTANCES)])
    curves = {name: smooth_curve(keys) for name, keys in (*FREEKICK_BODY.items(), ("toes", FREEKICK_TOES), *((name, kick[name]) for name in ("hips_heading", "leg_heading", "toes_out", "chest_turn")))}
    arms = {side_name: smooth_curve(keys) for side_name, keys in FREEKICK_ARMS.items()}
    head_turn = smooth_curve((*FREEKICK_FACE, (1.75, kick["look"]), (2.10, kick["look"]), (FREEKICK_SECONDS, 0)))
    first_arms, last_arms = arm_quaternions(ready_to_kick(0.0)), arm_quaternions(STANDING_KICKER)

    def run_step(side_name, lands, leaves):
        """A step of the run: under the hips in the middle of the support, turned to where he runs."""
        middle = (lands + leaves) / 2
        place, ahead = hips_path(middle), hips_path(middle + 0.05) - hips_path(middle - 0.05)
        heading = flat_heading(ahead)
        aside = heading_matrix(heading) @ Vector((SIDES[side_name] * 0.082, 0.045, 0))
        return (lands, leaves, Vector((*place, ankle_z)) + aside, heading + SIDES[side_name] * 4, 0, 36, middle + 0.02)

    plant_sideways, plant_behind, plant_heading = kick["plant"]
    end_left, end_right = (standing_foot(side_name, from_ball(*KICK_END)) for side_name in ("left", "right"))
    feet = {
        "left": Foot([
            (-1, 0.12, *start_foot("left"), 0, 26, 0.01), run_step("left", 0.32, 0.485), run_step("left", 0.77, 0.935),
            (1.25, 1.90, from_ball(plant_sideways, plant_behind, ankle_z), plant_heading, -14, 52, 1.54), (2.20, 9, *end_left, 0, 0, 9)], 0.045),
        "right": Foot([
            (-1, 0.28, *start_foot("right"), 0, 32, 0.12), run_step("right", 0.55, 0.715), run_step("right", 1.00, TAKE_OFF),
            (TOUCH_DOWN, 9, *end_right, -8, 0, 9)], -0.035),
    }
    strike_center, strike_pitch, strike_heading = kick["strike"]
    strike_rotation = heading_matrix(strike_heading) @ Matrix.Rotation(math.radians(strike_pitch), 3, "X")
    strike_place = BALL_PLACE - strike_rotation @ strike_center

    def body_at(seconds):
        return Vector((*hips_path(seconds), HIP_Z - curves["drop"](seconds))), turn_matrix(curves["pitch"](seconds), curves["roll"](seconds), curves["hips_heading"](seconds))

    def angles_to(ankle_place, seconds):
        hips_place, hips_rotation = body_at(seconds)
        return leg_angles(ankle_place - hips_place - hips_rotation @ HIP_JOINTS["right"], heading_matrix(curves["leg_heading"](seconds)), SIDES["right"])

    instant = 0.004
    leaving, landing = (angles_to(feet["right"].at(seconds)[0], seconds) for seconds in (TAKE_OFF, TOUCH_DOWN))
    leaving_speed = (leaving - angles_to(feet["right"].at(TAKE_OFF - instant)[0], TAKE_OFF - instant)) / instant
    landing_speed = (angles_to(feet["right"].at(TOUCH_DOWN + instant)[0], TOUCH_DOWN + instant) - landing) / instant
    leg_keys = [(seconds, (thigh, outwards, knee)) for (seconds, thigh, knee), outwards in zip(FREEKICK_LEG, kick["leg_outwards"])]
    leg_curve = smooth_curve(sorted([(TAKE_OFF, leaving), *leg_keys, (CONTACT_SECONDS, angles_to(strike_place, CONTACT_SECONDS)), (TOUCH_DOWN, landing)], key=lambda key: key[0]), leaving_speed, landing_speed)

    def kicking_leg(seconds, hip_place, ground_knee):
        """The right leg between its last step and its landing."""
        thigh, outwards, knee = leg_curve(seconds)
        ankle_place, air_front, air_rotation = free_leg(hip_place, heading_matrix(curves["leg_heading"](seconds)), thigh, outwards, knee, curves["toes"](seconds), curves["toes_out"](seconds), SIDES["right"])
        near_ball = ease(CONTACT_SECONDS - 0.09, CONTACT_SECONDS, seconds) * (1 - ease(CONTACT_SECONDS, CONTACT_SECONDS + 0.14, seconds))
        air_rotation = blend_rotation(air_rotation, strike_rotation, near_ball)
        in_air = ease(TAKE_OFF, TAKE_OFF + 0.12, seconds) * (1 - ease(TOUCH_DOWN - 0.22, TOUCH_DOWN, seconds))
        ground_rotation = feet["right"].planted(feet["right"].steps[-2 if seconds < CONTACT_SECONDS else -1], seconds)[1]
        return ankle_place, blend_rotation(ground_rotation, air_rotation, in_air), ground_knee.normalized().lerp(air_front, in_air)

    def pose_at(seconds):
        hips_place, hips_rotation = body_at(seconds)
        pose = {"hips": ("whole", hips_rotation.to_quaternion()), "hips_offset": hips_place - UP * HIP_Z}
        for side_name in SIDES:
            hip_place = hips_place + hips_rotation @ HIP_JOINTS[side_name]
            ankle_place, foot_rotation = feet[side_name].at(seconds)
            knee_front = knee_direction(side_name, hips_rotation, foot_rotation)
            if side_name == "right" and TAKE_OFF < seconds < TOUCH_DOWN:
                ankle_place, foot_rotation, knee_front = kicking_leg(seconds, hip_place, knee_front)
            leg_pose(pose, side_name, hip_place, ankle_place, knee_front, foot_rotation)
        at_rest = 1 - ease(0, 0.3, seconds) + ease(2.0, FREEKICK_SECONDS, seconds)
        pose["spine"] = ("turn", curves["chest_pitch"](seconds), curves["chest_roll"](seconds), curves["chest_turn"](seconds) + 3.0 * at_rest)
        chest_rotation = hips_rotation @ turn_matrix(*pose["spine"][1:])
        pose["head"] = ("whole", turn_matrix(curves["head_pitch"](seconds), -1.5 * at_rest, head_turn(seconds)).to_quaternion())
        for side_name in SIDES:
            swinging_arm(pose, side_name, chest_rotation, *arms[side_name](seconds))
        for still_arms, amount in ((first_arms, 1 - ease(0.0, 0.20, seconds)), (last_arms, ease(1.92, FREEKICK_SECONDS - 0.05, seconds))):
            if amount > 0:
                for name, rotation in arm_quaternions(pose).items():
                    pose[name] = ("whole", rotation.slerp(nearest_turn(rotation, still_arms[name]), amount))
        return pose

    return pose_at


def kick_extras(direction, is_left_footed):
    """What the frontend has to know about a kick. direction: of the right-footed one, which a left-footed one is the mirror of."""
    side = -1 if is_left_footed else 1
    flight = {name: [round(side * values[0], 4) + 0.0, values[1]] for name, values in layout.FLIGHTS[direction].items()}
    start = {"startPlace": exported_place(LEFT_FOOTED_START)} if is_left_footed else {}
    return {"ballContactSeconds": CONTACT_SECONDS, "flightSeconds": layout.FLIGHT_SECONDS, "ballPlace": exported_place(BALL_PLACE),
            "endPlace": exported_place((BALL_PLACE.x + side * KICK_END.x, BALL_PLACE.y + KICK_END.y, 0)), **start, **flight}


for build, girth in {"medium": None, **LEG_GIRTHS}.items():
    ending = "" if girth is None else f"_{build}"
    for name, seconds, pose_at in (("freekick_idle", BREATH_SECONDS, ready_to_kick), ("freekick_watch", BREATH_SECONDS, breathing_at(BALL_PLACE.xy + KICK_END))):
        own_pose_at = fitted_clip(pose_at, girth) if girth else pose_at
        add_clip(f"{name}{ending}", seconds, own_pose_at)
        add_clip(f"{name}_left_footed{ending}", seconds, left_footed(own_pose_at))
    for direction in FREEKICKS:
        own_pose_at = freekick_maker(direction)
        if girth:
            own_pose_at = fitted_clip(own_pose_at, girth, nearest_of_boot(FREEKICKS[direction]["strike"][0]))
        add_clip(f"freekick_kick_{direction}{ending}", FREEKICK_SECONDS, own_pose_at, **kick_extras(direction, False))
        add_clip(f"freekick_kick_left_footed_{MIRRORED_DIRECTIONS[direction]}{ending}", FREEKICK_SECONDS, left_footed(own_pose_at), **kick_extras(direction, True))

# ----------------------------------------------------------------------- wall
# Four players side by side, looking at the ball. They are goalkeepers in another kit, so their clips are made like the ones of the
# goalkeeper: see keeper_maker. The hands stay in front of the shorts and the elbows inside of his 62 cm: the next player is right there.
WALL_STAND_SECONDS = 2.8
WALL_KICK_SECONDS = 0.20  # the ball is kicked at this second of wall_jump and wall_flinch
WALL_JUMP_SECONDS = 1.40
WALL_FEET = {"left": (Vector((0.115, 0.03, ankle_z)), 9), "right": (Vector((-0.115, 0.03, ankle_z)), -9)}


def covering_hand(side, aside, front, height, fingers=(-0.42, -0.10, -0.90), back_of_hand=(0.10, -1.0, 0.0)):
    """A hand with the palm to the own body, from where the chest starts. It is written for the left one; side -1 is its mirror."""
    back_of_hand, fingers = Vector(back_of_hand).normalized(), Vector(fingers)
    center = Vector((aside, front, height)) - back_of_hand * PALM_GAP
    return tuple(value * (side if index % 3 == 0 else 1) for index, value in enumerate((*center, *back_of_hand, *fingers)))


COVERING = {side_name: covering_hand(side, 0.118, -0.300, -0.050, (-0.55, -0.12, -0.80)) for side_name, side in SIDES.items()}
COVERING_LOW = {side_name: covering_hand(side, 0.118, -0.370, 0.035, (-0.55, -0.12, -0.80)) for side_name, side in SIDES.items()}  # over the thighs when he crouches
CLOSE_ELBOWS = {side_name: (side * 0.90, 0.0, -0.35) for side_name, side in SIDES.items()}
WALL = {"hips": (0.0, 0.0, 0.774), "turn": (0, 0, 3), "chest": (5, 0, 0), "head": (0, 0, 3), "hands": COVERING, "elbows": CLOSE_ELBOWS}
WALL_STANDING = {side_name: Foot([(-1, 9, *place, 0, 0, 9)]) for side_name, place in WALL_FEET.items()}


def standing_in_wall(seconds):
    """He breathes, shifts his weight a little and looks to both sides of the ball."""
    turn = 2 * math.pi * seconds / WALL_STAND_SECONDS
    sway, breath = math.sin(turn), 0.5 - 0.5 * math.cos(2 * turn)
    moved = {"hips": (0.010 * sway, 0, 0.004 * breath), "turn": (0.5 * sway, 1.0 * sway, 0), "chest": (-1.6 * breath, -0.5 * sway, 0), "head": (1.5 * sway, 7.0 * math.sin(turn + 0.5), -1.5 * breath)}
    channels = {name: ((0, value), (1, value)) for name, value in ((name, tuple(numpy.array(WALL[name]) + numpy.array(change))) for name, change in moved.items())}
    channels.update({name: {side_name: ((0, value), (1, value)) for side_name, value in WALL[name].items()} for name in ("hands", "elbows")})
    return keeper_maker(channels, WALL_STANDING)(0.5)


# ---- the jump: he is at the top when the ball passes, 0.48 s after the kick
WALL_TOP_SECONDS = WALL_KICK_SECONDS + 0.48
JUMP = going_on(WALL, WALL_JUMP_SECONDS, {
    "hips": ((0.12, (0, -0.005, 0.750)), (0.36, (0, 0.0, 0.625)), (0.47, (0, -0.005, 0.785)), (WALL_TOP_SECONDS, (0, -0.01, 1.035)), (0.89, (0, -0.005, 0.765)), (1.01, (0, 0.0, 0.655)), (1.26, (0, 0.0, 0.774)), (WALL_JUMP_SECONDS, WALL["hips"])),
    "turn": ((0.12, (0, 0, 9)), (0.36, (0, 0, 24)), (0.50, (0, 0, 5)), (WALL_TOP_SECONDS, (0, 0, -3)), (0.89, (0, 0, 10)), (1.01, (0, 0, 19)), (1.26, (0, 0, 3)), (WALL_JUMP_SECONDS, WALL["turn"])),
    "chest": ((0.36, (13, 0, 0)), (0.50, (2, 0, 0)), (WALL_TOP_SECONDS, (1, 0, 0)), (0.89, (9, 0, 0)), (1.01, (12, 0, 0)), (1.26, (5, 0, 0)), (WALL_JUMP_SECONDS, WALL["chest"])),
    "head": ((0.14, (0, 0, 5)), (0.36, (0, 0, 2)), (0.55, (0, 0, -14)), (0.74, (0, 0, -18)), (1.01, (0, 0, 8)), (1.26, (0, 0, 3)), (WALL_JUMP_SECONDS, WALL["head"])),
    "hands": {side_name: ((0.12, COVERING[side_name]), (0.36, COVERING_LOW[side_name]), (0.45, COVERING_LOW[side_name]), (0.60, COVERING[side_name]),
                          (0.84, COVERING[side_name]), (1.01, COVERING_LOW[side_name]), (1.26, COVERING[side_name]), (WALL_JUMP_SECONDS, COVERING[side_name])) for side_name in SIDES},
})
JUMP_FEET = {side_name: Foot([(-1, 0.45, *place, 0, 50, 0.31), (0.88, 9, *place, 26, 0, 9)]) for side_name, place in WALL_FEET.items()}

# ---- the flinch: he stays on the grass, turns away from the ball and hides his face behind a forearm
FLINCH_TURN, FLINCH_CHEST = (0, 16, 12), (11, 0, 12)
TURNING_HAND = covering_hand(1, 0.105, -0.34, 0.07, (-0.25, -0.75, -0.45), (1.0, 0.0, 0.1))  # halfway: the palm looks to the other hand
RISING_HAND = covering_hand(1, 0.060, -0.33, 0.26, (-0.45, -0.15, 0.80), (0.35, 0.90, 0.10))
SHIELD = covering_hand(1, -0.065, -0.325, 0.63, (-0.72, -0.05, 0.70), (0.10, 0.95, -0.10))  # the back of the left hand to the face
FLINCH = going_on(WALL, WALL_JUMP_SECONDS, {
    "hips": ((0.14, (0, 0.0, 0.757)), (0.40, (-0.05, 0.035, 0.690)), (0.70, (-0.05, 0.045, 0.680)), (0.92, (-0.03, 0.03, 0.700)), (1.24, (0, 0, 0.774)), (WALL_JUMP_SECONDS, WALL["hips"])),
    "turn": ((0.14, (0, 2, 5)), (0.40, FLINCH_TURN), (0.78, FLINCH_TURN), (1.22, (0, 0, 3)), (WALL_JUMP_SECONDS, WALL["turn"])),
    "chest": ((0.14, (7, 0, 1)), (0.40, FLINCH_CHEST), (0.78, FLINCH_CHEST), (1.22, (5, 0, 0)), (WALL_JUMP_SECONDS, WALL["chest"])),
    "head": ((0.14, (0, 5, 5)), (0.38, (7, 66, 19)), (0.76, (7, 68, 19)), (1.14, (0, 8, 2)), (WALL_JUMP_SECONDS, WALL["head"])),
    "hands": {"left": ((0.10, COVERING["left"]), (0.19, TURNING_HAND), (0.29, RISING_HAND), (0.42, SHIELD), (0.78, SHIELD),
                       (0.96, RISING_HAND), (1.10, TURNING_HAND), (1.27, COVERING["left"]), (WALL_JUMP_SECONDS, COVERING["left"])),
              "right": ((0.12, COVERING["right"]), (0.38, COVERING_LOW["right"]), (0.90, COVERING_LOW["right"]), (1.22, COVERING["right"]), (WALL_JUMP_SECONDS, COVERING["right"]))},
    "elbows": {"left": ((0.10, CLOSE_ELBOWS["left"]), (0.29, (0.45, -0.60, -0.70)), (0.42, (0.45, -0.60, -0.70)), (0.78, (0.45, -0.60, -0.70)), (1.02, (0.45, -0.60, -0.70)), (WALL_JUMP_SECONDS, CLOSE_ELBOWS["left"])),
               "right": ((WALL_JUMP_SECONDS, CLOSE_ELBOWS["right"]),)},
})

# ---- after the ball has passed: he looks back at the goal over a shoulder and stays like that. Written for his left one.
WALL_LOOK_SECONDS = 0.80
LOOK_BACK = going_on(WALL, WALL_LOOK_SECONDS, {
    "hips": ((0.30, (0.012, 0.0, 0.770)), (0.62, (0.018, 0.005, 0.776)), (WALL_LOOK_SECONDS, (0.018, 0.005, 0.776))),
    "turn": ((0.34, (1, 10, 3)), (0.62, (1, 13, 2)), (WALL_LOOK_SECONDS, (1, 13, 2))),
    "chest": ((0.38, (3, 0, 20)), (0.66, (2, 0, 24)), (WALL_LOOK_SECONDS, (2, 0, 24))),
    "head": ((0.10, (0, 10, 4)), (0.40, (2, 84, -3)), (0.64, (3, 98, -4)), (WALL_LOOK_SECONDS, (3, 98, -4))),
})

# ----------------------------------------------------------------- goalkeeper
# While the kicker gets ready he looks past the wall, first on one side and then on the other. His feet are the ones of keeper_wait.
PEEK_SECONDS = 3.2


def peeking(seconds):
    turn = 2 * math.pi * seconds / PEEK_SECONDS
    side = math.tanh(2.2 * math.sin(turn)) / math.tanh(2.2)  # he stays a moment on each side
    bounce = 0.5 - 0.5 * math.cos(4 * turn)
    values = {
        "hips": (0.085 * side, -0.01, 0.690 - 0.012 * bounce), "turn": (4.0 * side, 0, 17 + bounce),
        "chest": (12 + bounce, 7.0 * side, -3.0 * side), "head": (9.0 * side, -4.0 * side, 2 + bounce)}
    channels = {name: ((0, value), (1, value)) for name, value in values.items()}
    hands = {side_name: numpy.array(place) + numpy.array((0.012 * side, -0.01 * bounce, 0.03 * bounce + 0.02 * hand_side * side, *(0,) * 6)) for (side_name, place), hand_side in zip(READY["hands"].items(), (1, -1))}
    channels["hands"] = {side_name: ((0, tuple(place)), (1, tuple(place))) for side_name, place in hands.items()}
    channels["elbows"] = {side_name: ((0, value), (1, value)) for side_name, value in READY["elbows"].items()}
    return keeper_maker(channels, STANDING_FEET_OF_KEEPER)(0.5)


add_clip("freekick_keeper_wait", PEEK_SECONDS, peeking)
add_clip("wall_stand", WALL_STAND_SECONDS, standing_in_wall)
add_clip("wall_jump", WALL_JUMP_SECONDS, keeper_maker(JUMP, JUMP_FEET, lift=0.20), kickSeconds=WALL_KICK_SECONDS, topSeconds=WALL_TOP_SECONDS)
add_clip("wall_flinch", WALL_JUMP_SECONDS, keeper_maker(FLINCH, WALL_STANDING), kickSeconds=WALL_KICK_SECONDS)
look_back = keeper_maker(LOOK_BACK, WALL_STANDING)
# left and right are the ones of the kicker, like everywhere: the wall looks at him, so his right is the left of the wall
add_clip("wall_look_back_right", WALL_LOOK_SECONDS, look_back)
add_clip("wall_look_back_left", WALL_LOOK_SECONDS, mirrored(look_back))

# --------------------------------------------------------------------- export
if FREEKICK_EXPORT_PATH:
    build_penalty_actions()
    export_penalty_clips(FREEKICK_EXPORT_PATH)
    print("Free kick clips:", {name: clip["seconds"] for name, clip in PENALTY_CLIPS.items()}, os.path.getsize(FREEKICK_EXPORT_PATH), "bytes")
