# Penalty animations

`public/penalty/penalty-animations.glb` (about 0.2 MB): the skeleton of the avatar and 14 clips for the kicker and the goalkeeper. It has no meshes. It is separate from `avatar.glb` (already 4.5 MB) so only the penalty loads it.

```
/Applications/Blender.app/Contents/MacOS/Blender -b frontend/avatar-source/avatar.blend --python-exit-code 1 --python frontend/avatar-source/build_penalty_animations.py
```

The script builds the avatar and its rig in memory (`build_avatar.py`, `build_rig.py`), so the clips always fit the skeleton of `avatar.glb`, and writes only the GLB. It takes about two and a half minutes. Run it again after a change of the skeleton. It saves no `.blend`. If you save `avatar.blend` yourself, clean it before the commit: see "Before committing a .blend" in `README-penalty-scene.md`.

All poses are keys at the top of each section of `build_penalty_animations.py`; the feet, knees and elbows are solved from them.

## Loading

- Meshopt compression (`EXT_meshopt_compression`): drei's `useGLTF` decodes it.
- The 39 bones have the names, parents and resting pose of `avatar.glb` and of the goalkeeper in `penalty-scene.glb`. Every track finds its bone on both. The mixer's root is the group of the avatar, or `goalkeeper`.
- The three builds only change the thickness of legs and head, so the same clip works for all of them.
- **Set `frustumCulled = false` on the meshes of both characters.** The clips carry them away from their origin, and three.js would hide them.
- The numbers below are also in the file, as `clip.userData`.

## Who moves the character

The clips do: the way of the run-up and of the dive is in the `hips` bone. The groups never move.

| | Position of the group | Turn around Y |
| --- | --- | --- |
| Kicker | (-0.52, 0, 2.6) | PI |
| Goalkeeper | (0, 0, -10.6), as in the file | 0 |

A shadow on the grass has to follow the `hips` bone, not the group.

`left` and `right` are always the kicker's, like in `components/penalty`: `keeper_dive_right` goes to +X.

## Clips

| Clip | Seconds | Starts from | What happens |
| --- | --- | --- | --- |
| `penalty_kick_left` `penalty_kick_center` `penalty_kick_right` | 2.2 | `idle` | run-up, kick, follow-through, stands still |
| `kicker_watch` | 3.5, loop | any kick | he stands where the kick left him and breathes |
| `keeper_wait` | 1.6, loop | | ready, bounces on his knees |
| `keeper_dive_left` `keeper_dive_right` | 1.2 | `keeper_wait` | a step to the side, flight, lands on his side |
| `keeper_jump_center` | 1.4 | `keeper_wait` | jumps, catches and brings the ball to the chest |
| `keeper_save_pose` | 3.5, loop | `keeper_jump_center` | stands with the ball |
| `keeper_save_pose_left` `keeper_save_pose_right` | 1.2, stays at the end | the dive to that side | curls around the ball on the grass |
| `keeper_beaten` | 1.6, stays at the end | `keeper_wait` | falls to his knees, the head drops |
| `keeper_beaten_left` `keeper_beaten_right` | 1.6, stays at the end | the dive to that side | face to the grass, hits it twice |

"Stays at the end": `LoopOnce` with `clampWhenFinished`.

He kicks with the right foot in the three directions, like a right-footed player. What changes is the way he does it:

- left: he comes from outside, the hips turn and the leg crosses in front of the body;
- center: straight, with the instep;
- right: he comes almost straight, the hips stay open and the inside of the foot pushes the ball.

After a kick play `kicker_watch`, not `idle`: `idle` would take him back to the start mark.

## Moments

Seconds from the start of each clip. The ball is in no clip.

| Clip | `userData` | Value |
| --- | --- | --- |
| kicks | `ballContactSeconds` | **1.2**: the boot meets the ball, launch it here |
| | `ballPlace` | (-0.52, 0.13, 2.6) in the kicker's group = the ball spot |
| | `endPlace` | (-0.42, 0, 3.02) in the kicker's group = (-0.1, 0, -0.42) of the field, where he ends |
| `keeper_dive_*` | `ballTouchSeconds` | **0.6**: the gloves close around the ball |
| | `ballTouchPlace` | (±2.75, 1.15, 0.42) in the goalkeeper's group = (±2.75, 1.15, -10.18) of the field |
| `keeper_jump_center` | `ballTouchSeconds` | **0.6** |
| | `ballTouchPlace` | (0, 1.3, 0.52) in his group = (0, 1.3, -10.08) of the field |
| dives, jump, save poses | `heldBallInLeftHand`, `heldBallInRightHand` | center of the held ball, in the space of `hand_left` and `hand_right` |

The places are the targets of `penaltyKickTypes.ts`. If those change, change `SAVE_POINT` and `CATCH_POINT` in the script.

**Held ball.** From `ballTouchSeconds` on, and in the save poses, the ball belongs to the gloves:

```ts
const heldBall = leftHand.localToWorld(new Vector3(...clip.userData.heldBallInLeftHand));
```

The right hand gives the same place (they differ about 9 mm at most, in the air right after the touch).

Other moments of the kick, for sounds or dust: the feet land at 0.33, 0.56, 0.80 and 1.05 (next to the ball), and 1.70 and 2.00 after it. The goalkeeper's body lands 0.9 after the start of the dive.

## Suggested sequence

`flight` is how long the ball flies (0.65 now).

| Seconds | With flight 0.65 | |
| --- | --- | --- |
| 0 | 0 | the kick starts |
| 1.2 | 1.2 | contact, the ball leaves |
| 1.2 + `flight` - 0.6 | 1.25 | the dive or the jump starts |
| 1.2 + `flight` | 1.85 | the ball is in the gloves, or in the goal |
| 2.2 | 2.2 | `kicker_watch` |
| start of the dive + 1.2 (jump: + 1.4) | 2.45 (2.65) | save pose or beaten |
| | about 4 | everything is still: result |

The run-up and the kick last 1.2 s until the contact; the placeholder used 1.75 s (`runUp` 1.4 + `kick` 0.35).

When it is a goal, send him to another side, or to the same side 0.15 s later: on time, his gloves are where the ball passes.

Stretched on the grass the gloves reach x = 3.34; the inner side of the post is at 3.66.

## Crossfades

| From | To | Seconds |
| --- | --- | --- |
| `idle` | a kick | 0.2 |
| a kick | `kicker_watch` | 0.2 |
| `keeper_wait`, at any moment | dive, jump, `keeper_beaten` | 0.12 |
| dive, jump | save pose, beaten | 0: the first pose is the last one of the clip before |

Longer ones than 0.2 s at the start of a dive or of a kick make the feet slide.

## Quality of the export

60 keys per second. Rotations have 16 bits and positions 20 (the exporter's 8 and 12 make the planted feet tremble). The export removes tracks that never move, so a clip has between 16 and 22 tracks.
