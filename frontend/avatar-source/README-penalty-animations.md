# Penalty animations

`public/penalty/penalty-animations.glb` (about 0.25 MB): the skeleton of the avatar and 22 clips for the kicker (4 for each of his three builds) and the goalkeeper (10). It has no meshes. It is separate from `avatar.glb` (already 4.5 MB) so only the penalty loads it.

```
/Applications/Blender.app/Contents/MacOS/Blender -b frontend/avatar-source/avatar.blend --python-exit-code 1 --python frontend/avatar-source/build_penalty_animations.py
```

The script builds the avatar and its rig in memory (`build_avatar.py`, `build_rig.py`), so the clips always fit the skeleton of `avatar.glb`, and writes only the GLB. It takes about two minutes. Run it again after a change of the skeleton. It saves no `.blend`. If you save `avatar.blend` yourself, clean it before the commit: see "Before committing a .blend" in `README-penalty-scene.md`.

All poses are keys at the top of each section of `build_penalty_animations.py`; the feet, knees and elbows are solved from them. After any change of the clips, of `avatar.glb` or of the builds in `Avatar3dModel.tsx`, run the check: see [Check](#check).

## Loading

- Meshopt compression (`EXT_meshopt_compression`): drei's `useGLTF` decodes it.
- The 39 bones have the names, parents and resting pose of `avatar.glb` and of the goalkeeper in `penalty-scene.glb`. Only the node above them has another name: it is `AvatarArmature` here and in `avatar.glb`, and `GoalkeeperArmature` in `penalty-scene.glb`. No track moves that node, so every track finds its bone on both. The mixer's root is the group of the avatar, or `goalkeeper`.
- **The kicker needs the clip of his build**, as with `idle`: see [Builds](#builds). The goalkeeper has only one body, so his clips have no versions.
- **Set `frustumCulled = false` on the meshes of both characters.** The clips carry them away from their origin, and three.js would hide them.
- The numbers below are also in the file, as `clip.userData`.

## Builds

| Build | Clips |
| --- | --- |
| medium | `penalty_kick_left` `penalty_kick_center` `penalty_kick_right` `kicker_watch` |
| lean | the same names with `_lean` at the end |
| fat | the same names with `_fat` at the end |

`Avatar3dModel.tsx` makes the legs of the lean and of the fat player thinner and thicker with the size of the bones `leg_left` and `leg_right`. The shin and the boot are below those bones and are not parallel to them when the knee bends, so the size also changes how long the shin is and how the boot stands. With the clip of the medium build:

| | lean | fat |
| --- | --- | --- |
| next to the ball, the boot is | up to 32 mm over the grass | up to 31 mm in the grass |
| at the contact, the kicking boot is | 5 to 26 mm inside of the ball | 18 to 37 mm away from it |

The versions have other angles in the legs, so the boots stand and meet the ball in the same places as in the medium build. The trunk, the head, the arms, the moments and `userData` are the same in the three. `LEG_GIRTHS` in the script has the sizes of `BUILD_BONE_SCALES`: change both together (the check reads the ones of `Avatar3dModel.tsx`).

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
| `..._lean` `..._fat` | | | the four clips above for these builds |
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

## Pictures

![Moments of the clips](penalty-animations.jpg)

This sheet is all there is in the repository. It was taken in the browser with `Avatar3dModel` and `penalty-scene.glb`, and the red moments are the ones in which the ball is touched. The large prints of every tenth of a second and the GIFs are too big for it: they were delivered with the review of the issue.

## Check

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 --python frontend/avatar-source/check_penalty_animations.py
```

It loads the three GLB files that the game loads, applies the builds of `Avatar3dModel.tsx`, measures every pose (60 per second) and prints the tables below. It ends with an error when a value is out of its limits. It takes about four minutes.

| Value | Limits | Why |
| --- | --- | --- |
| clearances | at least -0.5 mm | below 0 a part is inside of the other; 0.5 is the precision of the meshes |
| drift of a standing boot | toes 4 mm, heel 10 mm | nothing slides in the medium build. The boots of the other two get up to 3% longer or shorter when the leg leans over them (the size of the bone): the front stud stays and the rest moves away from it |
| sole, lowest | at least -0.5 mm | the grass is at 0 |
| standing, highest | 10 mm | he lands on the heel and leaves over the round tip of the boot, which is a little higher than the studs |
| boot to ball at the contact | -3 to 9 mm | from the thickest to the thinnest of the three boots; the foot moves more than 60 mm in one frame there |
| gloves to ball at the touch | -1 to 9 mm | |
| hands off the place of the ball | 1 mm at the touch, 10 mm between both hands after it | |
| hair, beard and sleeve in the shirt | 1 mm deeper than in `idle`, long hair 4 mm | they touch the shirt in `idle` too |

"Arm" is the hand, the forearm and the elbow. "Standing" are the seconds from the landing of a foot until it leaves: left 0 to 0.26, 0.56 to 0.73, 1.05 to 1.69 and from 2.0 on; right 0 to 0.10, 0.33 to 0.50, 0.80 to 0.96 and from 1.70 on. The kicker wears both shirts and all boots, socks, beards and hairs at the same time.

### Known issues

They have their own limits in the script (`KNOWN_ISSUES`), right above the value of today, so they cannot get worse without notice.

- **Sleeves of the goalkeeper in his shirt**: up to 21.5 mm in `keeper_save_pose_left` and `_right` (0.57 s, when he pulls the ball to the chest), 10.3 mm in `keeper_beaten` and 5.1 mm in the dives. It is the upper arm pressed against the chest: both are the same yellow cloth, so no edge is visible.
- **Clothes of the goalkeeper in the grass**: when he lies on his side, the shorts are up to 6.5 mm and a sleeve 5.3 mm below it. The lowest side of the body gets flat, as if his weight pressed it.
- **Longer arms**: in the dives they stretch up to 28%, because his head is big and his arms could not pass it. In the clip after the dive they get short again: 4.5% are left with the ball, 9% when he is beaten.
- **Long hair**: it is up to 3.1 mm deeper in the shirt than in `idle`, while he runs with the head bent.
- **Sleeves of the kicker**: in the fat build they are 23 mm in the shirt, the same as in `idle_fat`.
- **Boots of the lean and of the fat build**: the drift of the heel above, up to 8.8 mm, in the 0.3 s in which the leg goes over the standing foot.

### Results

**Skeletons**

| File | Root | Bones | Largest difference of the resting pose |
| --- | --- | --- | --- |
| avatar.glb | AvatarArmature | 39 | 0.000000 |
| penalty-scene.glb | GoalkeeperArmature | 39 | 0.000002 |
| penalty-animations.glb | AvatarArmature | 39 | 0.000000 |

**Kicker: smallest clearances (mm)**

| Clip | Build | arm to shirt | to shorts | to legs | to head | to sleeve | to other arm | boot to other boot | to other leg | to shorts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `penalty_kick_left` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 36.7 | 37.6 |
| `penalty_kick_left` | medium | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 32.0 | 24.4 |
| `penalty_kick_left` | fat | 15.0 | 43.8 | > 60 | > 60 | > 60 | > 60 | > 60 | 24.7 | 24.3 |
| `penalty_kick_center` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `penalty_kick_center` | medium | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 57.5 | 47.8 |
| `penalty_kick_center` | fat | 15.0 | 43.8 | > 60 | > 60 | > 60 | > 60 | > 60 | 44.9 | 45.0 |
| `penalty_kick_right` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `penalty_kick_right` | medium | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 54.7 |
| `penalty_kick_right` | fat | 15.0 | 43.8 | > 60 | > 60 | > 60 | > 60 | > 60 | 52.3 | 50.9 |
| `kicker_watch` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `kicker_watch` | medium | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `kicker_watch` | fat | 14.8 | 43.7 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |

**Kicker: feet and ball (mm)**

| Clip | Build | toes drift | heel drifts | sole, lowest | standing, highest | boot to ball | farthest boot to ball | one frame before | standing boot to ball |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `penalty_kick_left` | lean | 1.3 | 4.4 | 0.5 | 8.1 | 5.5 | 8.0 | > 60 | > 60 |
| `penalty_kick_left` | medium | 0.1 | 0.1 | 0.5 | 8.3 | 4.7 | 7.4 | > 60 | > 60 |
| `penalty_kick_left` | fat | 2.8 | 8.8 | 0.5 | 9.2 | 2.7 | 5.7 | > 60 | > 60 |
| `penalty_kick_center` | lean | 1.3 | 4.2 | 0.5 | 8.2 | 1.6 | 3.4 | > 60 | > 60 |
| `penalty_kick_center` | medium | 0.1 | 0.1 | 0.5 | 8.3 | 0.6 | 2.6 | > 60 | > 60 |
| `penalty_kick_center` | fat | 2.9 | 7.2 | 0.5 | 9.0 | -1.5 | 0.6 | > 60 | > 60 |
| `penalty_kick_right` | lean | 1.4 | 4.4 | 0.5 | 8.3 | 3.9 | 6.9 | > 60 | > 60 |
| `penalty_kick_right` | medium | 0.1 | 0.1 | 0.5 | 8.3 | 4.7 | 7.8 | > 60 | > 60 |
| `penalty_kick_right` | fat | 3.0 | 7.3 | 0.5 | 9.1 | 5.1 | 8.3 | > 60 | > 60 |
| `kicker_watch` | lean | 0.0 | 0.8 | -0.1 | 3.1 | - | - | - | - |
| `kicker_watch` | medium | 0.0 | 0.7 | 0.0 | 2.3 | - | - | - | - |
| `kicker_watch` | fat | 0.0 | 1.0 | 0.2 | 2.8 | - | - | - | - |

**Kicker: how deep it is in the shirt, and in brackets the same in idle (mm)**

| Clip | Build | sleeve | long hair | dreads | braids | full beard | goatee | other hair |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `penalty_kick_left` | lean | 0 | 19.0 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_left` | medium | 0.7 (13.5) | 18.8 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_left` | fat | 23.0 (22.9) | 18.7 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_center` | lean | 0 | 19.2 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_center` | medium | 0.7 (13.5) | 19.0 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_center` | fat | 23.0 (22.9) | 18.9 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_right` | lean | 0 | 19.7 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_right` | medium | 0.7 (13.5) | 19.6 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_right` | fat | 23.0 (22.9) | 19.4 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `kicker_watch` | lean | 0 | 15.0 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `kicker_watch` | medium | 0.7 (13.5) | 14.8 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `kicker_watch` | fat | 23.0 (22.9) | 14.6 (16.3) | 0 | 0 | 0 | 0 | 0 |

**Goalkeeper: smallest clearances (mm)**

| Clip | arm to shirt | to shorts | to legs | to head | to other arm | boot to other boot | to other leg | to shorts | upper sleeve to shirt |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `keeper_dive_left` | 55.1 | 11.7 | 56.0 | 7.8 | > 60 | 50.5 | > 60 | > 60 | -5.1 |
| `keeper_dive_right` | 55.7 | 11.2 | 56.6 | 8.2 | > 60 | 50.5 | > 60 | > 60 | -4.8 |
| `keeper_jump_center` | > 60 | > 60 | > 60 | > 60 | 15.2 | > 60 | > 60 | > 60 | 19.0 |
| `keeper_wait` | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 41.3 |
| `keeper_save_pose` | > 60 | > 60 | > 60 | > 60 | 41.9 | > 60 | > 60 | > 60 | 32.2 |
| `keeper_save_pose_left` | 59.9 | > 60 | > 60 | 45.9 | > 60 | 49.5 | > 60 | > 60 | -21.4 |
| `keeper_save_pose_right` | 59.7 | > 60 | > 60 | 45.8 | > 60 | 49.5 | > 60 | > 60 | -21.5 |
| `keeper_beaten` | 35.0 | 31.1 | 55.1 | > 60 | > 60 | > 60 | > 60 | > 60 | -10.3 |
| `keeper_beaten_left` | > 60 | > 60 | > 60 | 30.2 | 12.6 | 50.5 | > 60 | > 60 | -1.1 |
| `keeper_beaten_right` | > 60 | > 60 | > 60 | 30.0 | 12.5 | 50.5 | > 60 | > 60 | -1.1 |

**Goalkeeper: feet, and height over the grass (mm)**

| Clip | toes drift | heel drifts | sole, lowest | standing, highest | boot, lowest | shirt | shorts | arms | head | arms longer, % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `keeper_dive_left` | 0.0 | 0.1 | 0.4 | 9.1 | 0.4 | 34.7 | -4.8 | 20.2 | > 60 | 28.0 |
| `keeper_dive_right` | 0.0 | 0.1 | 0.4 | 9.1 | 0.4 | 34.5 | -6.1 | 20.2 | > 60 | 28.0 |
| `keeper_jump_center` | 0.0 | 0.1 | 0.4 | 9.1 | 0.4 | > 60 | > 60 | > 60 | > 60 | 0.0 |
| `keeper_wait` | 0.0 | 0.1 | 0.4 | 0.7 | 0.4 | > 60 | > 60 | > 60 | > 60 | 0.0 |
| `keeper_save_pose` | 0.0 | 0.1 | 0.4 | 0.7 | 0.4 | > 60 | > 60 | > 60 | > 60 | 0.0 |
| `keeper_save_pose_left` | - | - | - | - | 28.5 | 8.1 | -5.7 | -5.3 | 20.7 | 22.4 |
| `keeper_save_pose_right` | - | - | - | - | 28.9 | 8.1 | -6.5 | -5.3 | 21.0 | 22.4 |
| `keeper_beaten` | - | - | - | - | 0.4 | > 60 | > 60 | > 60 | > 60 | 0.0 |
| `keeper_beaten_left` | - | - | - | - | 47.0 | 32.2 | 10.3 | 0.6 | 48.8 | 22.4 |
| `keeper_beaten_right` | - | - | - | - | 47.0 | 31.9 | 6.4 | 0.6 | 48.6 | 22.4 |

**Goalkeeper: ball (mm)**

| Clip | left glove to ball | right glove to ball | left hand off its place | right hand off its place | then between the hands | held ball to body | to grass |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `keeper_dive_left` | 6.3 | 6.5 | 0.0 | 0.1 | 9.3 | > 60 | > 60 |
| `keeper_dive_right` | 6.3 | 6.4 | 0.1 | 0.0 | 9.3 | > 60 | > 60 |
| `keeper_jump_center` | 6.3 | 6.5 | 0.0 | 0.0 | 0.0 | 26.6 | > 60 |
| `keeper_save_pose` | - | - | - | - | 0.0 | 26.6 | > 60 |
| `keeper_save_pose_left` | - | - | - | - | 0.1 | > 60 | > 60 |
| `keeper_save_pose_right` | - | - | - | - | 0.1 | > 60 | > 60 |
