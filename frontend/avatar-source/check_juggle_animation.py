"""Measures the juggling clips on the files the game loads, and fails when a number is worse than its limit.

    blender -b --factory-startup --python-exit-code 1 --python frontend/avatar-source/check_juggle_animation.py

It puts juggle, juggle_lean and juggle_fat of public/avatar/juggle-animations.glb on the player of public/avatar/avatar.glb and looks at
all of their 60 poses per second. The feet, the arms and the clothes are measured like the kicker of check_penalty_animations.py, and
here also the ball: it has to touch the boot or the thigh at every touch, and nothing in between. Nothing is written to disk.
"""
import math
import os
import sys

import bpy
import numpy

sys.dont_write_bytecode = True  # no __pycache__ in the repository
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_penalty_animations as penalty  # noqa: E402

ANIMATIONS_FILE = os.path.join(penalty.FRONTEND_FOLDER, "public", "avatar", "juggle-animations.glb")
CLIP = "juggle"
# Seconds in which each foot stands on the grass: LANDS and LEAVES around the touches of its side in build_juggle_animation.py.
STANDS = {"right": ((0.25, 0.94), (1.45, 2.17), (2.64, 3.34)), "left": ((0.0, 0.34), (0.85, 1.71), (2.17, 2.74), (3.25, 9.0))}

BALL = (
    ("boot to ball at a touch", "boot, ball at a touch", (-1, 9)), ("farthest boot to ball", "farthest boot, ball at a touch", (-1, 9)),
    ("thigh to ball at a touch", "thigh, ball at a touch", (-3, 9)), ("legs to ball, between touches", "legs, ball", (-3, math.inf)),
    ("ball to shirt", "shirt, ball", (0, math.inf)), ("to head and hair", "head, ball", (0, math.inf)), ("to arms", "arms, ball", (5, math.inf)),
    ("ball from the last pose to the first", "ball, loop", (0, 0.1)), ("bones from the last pose to the first", "bones, loop", (0, 0.1)))


def check_ball(player, ball, shape_keys, bone_sizes, details):
    """build -> Extremes. The player has the meshes that check_kicker left: every boot, sock, beard and hair at the same time."""
    boots = {side: player.surfaces("Boot*", bone_filter=penalty.on_side(side)) for side in penalty.SIDES}
    thighs = player.surfaces("LegSkin", "ShortsWaist", "ShortsTrim")
    legs = [*thighs, *player.surfaces("Sock*"), *boots["left"], *boots["right"]]
    shirt, arms = player.surfaces("Torso"), player.surfaces("ArmSkin", "SleeveCloth", "SleeveCuff")
    head = player.surfaces("Head", "Nose", "BeardFull", "Goatee", "Hair*")
    results = {}
    for build, ending in penalty.CLIP_ENDINGS.items():
        player.set_build(shape_keys[build], bone_sizes[build])
        results[build] = extremes = penalty.Extremes()
        extras = details[CLIP + ending]
        touches = {round(seconds * penalty.FRAMES_PER_SECOND): part.split("_") for seconds, part in zip(extras["touchSeconds"], extras["touchParts"], strict=True)}
        last_frame = player.play(CLIP + ending)
        ball_action, = (action for action in bpy.data.actions if action.name.startswith(CLIP) and action == bpy.data.actions[CLIP + ending])
        ball.animation_data_create().action = ball_action
        ball.animation_data.action_slot, = (slot for slot in ball_action.slots if slot.name_display.startswith(extras["ballNode"]))
        player.armature.animation_data.action_slot, = (slot for slot in ball_action.slots if not slot.name_display.startswith(extras["ballNode"]))
        starts = None
        for frame in range(last_frame + 1):
            player.go_to(frame)
            seconds, center = frame / penalty.FRAMES_PER_SECOND, numpy.array(ball.matrix_world.translation)
            starts = starts or (center, player.bone_places())
            for name, surfaces in (("shirt, ball", shirt), ("head, ball", head), ("arms, ball", arms), ("legs, ball", legs)):
                extremes.note(name, penalty.ball_gap(player, surfaces, center), seconds)
            side, part = touches.get(frame, (None, None))
            if part == "foot":
                for style in sorted({boot.style for boot in boots[side]}):
                    gap = penalty.ball_gap(player, [boot for boot in boots[side] if boot.style == style], center)
                    extremes.note("boot, ball at a touch", gap, seconds)
                    extremes.note("farthest boot, ball at a touch", gap, seconds, max)
            elif part == "thigh":
                gap = penalty.ball_gap(player, thighs, center)
                extremes.note("thigh, ball at a touch", gap, seconds, lambda *gaps: max(gaps, key=abs))
        extremes.note("ball, loop", numpy.linalg.norm(center - starts[0]) * 1000, seconds)
        places = player.bone_places()
        extremes.note("bones, loop", penalty.farthest(places, starts[1], places), seconds)
    return results


def main():
    report = penalty.Report()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = penalty.FRAMES_PER_SECOND
    # its functions read these names: here they mean the juggling
    penalty.ANIMATIONS_FILE, penalty.KICKER_CLIPS, penalty.CLIP_STANDS = ANIMATIONS_FILE, (CLIP,), {CLIP: STANDS}
    penalty.RIGHT_FOOTED_KICKS, penalty.LEFT_FOOTED_KICKS, penalty.KICKING_FOOT = (), {}, {}
    clips = penalty.read_clips()
    details = {clip_name: clip["extras"] for clip_name, clip in clips.items()}
    armatures = {os.path.basename(path): penalty.load(path) for path in (penalty.AVATAR_FILE, ANIMATIONS_FILE)}
    penalty.compare_skeletons(report, armatures)
    if set(details) != {CLIP + ending for ending in penalty.CLIP_ENDINGS.values()}:
        report.failures.append(f"other clips: {sorted(details)}")
    report.table(f"Clips ({os.path.getsize(ANIMATIONS_FILE) / 1000:.0f} kB)", ["Clip", "Seconds", "Tracks"], [[f"`{name}`", f"{clip['seconds']:.3f}", str(clip["tracks"])] for name, clip in clips.items()])

    player, settings = penalty.Character(armatures["avatar.glb"]), penalty.build_settings()
    results, _ = penalty.check_kicker(player, *settings, details)
    rows = [([build], CLIP, results[CLIP, build]) for build in penalty.CLIP_ENDINGS]
    report.measured_table("Smallest clearances (mm)", ["Build"], penalty.KICKER_CLEARANCES, rows)
    report.measured_table("Feet (mm)", ["Build"], penalty.FEET, rows)
    for build in penalty.CLIP_ENDINGS:
        for _, name, deeper in penalty.LIKE_IDLE:
            value, idle_value = (min(results[clip_name, build].values[name][0], 0.0) for clip_name in (CLIP, "idle"))
            if value < idle_value - deeper:
                report.failures.append(f"{build}: {name} is {value:.1f} at {results[CLIP, build].values[name][1]:.2f} s, in idle {idle_value:.1f}")
    ball_results = check_ball(player, bpy.data.objects[details[CLIP]["ballNode"]], *settings, details)
    report.measured_table("Ball (mm)", ["Build"], BALL, [([build], CLIP, extremes) for build, extremes in ball_results.items()])

    print(f"\n{len(report.failures)} values out of their limits")
    for failure in report.failures:
        print(f"  {failure}")
    if report.failures:
        sys.exit(1)


if __name__ == "__main__":
    main()
