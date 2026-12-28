# Penalty animations

`public/penalty/penalty-animations.glb` (0.44 MB): the skeleton of the avatar and 37 clips in total: 27 for the kicker (9 for each of his three builds: 4 with the right foot and 5 with the left) and 10 for the goalkeeper. It has no meshes. It is separate from `avatar.glb` (already 4.5 MB) so only the penalty loads it.

```
/Applications/Blender.app/Contents/MacOS/Blender -b frontend/avatar-source/avatar.blend --python-exit-code 1 --python frontend/avatar-source/build_penalty_animations.py
```

The script builds the avatar and its rig in memory (`build_avatar.py`, `build_rig.py`), so the clips always fit the skeleton of `avatar.glb`, and writes only the GLB. It takes about two minutes. Run it again after a change of the skeleton. It saves no `.blend`. If you save `avatar.blend` yourself, clean it before the commit: see "Before committing a .blend" in `README-penalty-scene.md`.

All poses are keys at the top of each section of `build_penalty_animations.py`; the feet, knees and elbows are solved from them. The boots roll over the outline of their own soles, which the script takes from their meshes. After any change of the clips, of `avatar.glb` or of the builds in `Avatar3dModel.tsx`, run the check: see [Check](#check).

## Loading

- Meshopt compression (`EXT_meshopt_compression`): drei's `useGLTF` decodes it.
- The 39 bones have the names, parents and resting pose of `avatar.glb` and of the goalkeeper in `penalty-scene.glb`. Only the node above them has another name: it is `AvatarArmature` here and in `avatar.glb`, and `GoalkeeperArmature` in `penalty-scene.glb`. No track moves that node, so every track finds its bone on both. The mixer's root is the group of the avatar, or `goalkeeper`.
- **The kicker needs the clip of his foot and of his build**: see [Names](#names). The goalkeeper has only one body, so his clips have no versions.
- **Set `frustumCulled = false` on the meshes of both characters.** The clips carry them away from their origin, and three.js would hide them.
- The numbers below are also in the file, as `clip.userData`. The loader of drei leaves it empty: `usePenaltyAnimations` fills it from the `extras` of the file.

## Names

The name of a clip of the kicker is `what he does` + `foot` + `where the ball goes` + `build`:

| | Right-footed (nothing in the name) | Left-footed (`_left_footed`) |
| --- | --- | --- |
| before the kick | `idle`, from `avatar.glb` | `kicker_idle_left_footed` |
| the ball goes to the left | `penalty_kick_left` | `penalty_kick_left_footed_left` |
| to the center | `penalty_kick_center` | `penalty_kick_left_footed_center` |
| to the right | `penalty_kick_right` | `penalty_kick_left_footed_right` |
| after the kick | `kicker_watch` | `kicker_watch_left_footed` |

The build goes at the end of all of them: nothing for medium, `_lean` or `_fat` for the others (`penalty_kick_left_footed_right_fat`, `idle_lean`).

```ts
const footName = isLeftFooted ? "_left_footed" : "";
const buildName = { lean: "_lean", medium: "", fat: "_fat" }[build];
const clipBeforeKick = isLeftFooted ? `kicker_idle_left_footed${buildName}` : `idle${buildName}`;
const kickClip = `penalty_kick${footName}_${direction}${buildName}`; // left, center or right: where the ball goes
const clipAfterKick = `kicker_watch${footName}${buildName}`;
```

## The left-footed kicker

His clips are the mirror of the right-footed ones: the run-up, the hips, the arms and both legs. For the kicker and the ball only the names of the clips change. The ball is hit at the same place and moment, and goes to the side that the name says. So each clip is the mirror of the kick to the **other** side: `penalty_kick_left_footed_left` is the mirror of `penalty_kick_right`.

- **He starts on the other side of the ball**: 1.04 m to the right of the right-footed one (`startPlace`), and he ends 0.2 m to the right of where that one ends (`endPlace`). The clips do it: the group of the kicker stays where it is.
- **Play `kicker_idle_left_footed` and not `idle` until he kicks.** `idle` would put him at the right-footed start, and he would slide 1.04 m sideways when the kick begins. `kicker_idle_left_footed` is the clip at the start: he breathes, but does not look around like in `idle`.
- **The camera has to change sides too.** The one of `penaltyFraming.ts` stands to the right, where it sees the ball next to a right-footed kicker. From there a left-footed one hides the ball during the run-up: most of it on a wide screen, a part of it on a phone. With the opposite `x` in `position` and `target` the picture is the same as for the right-footed one, in a mirror.

The script makes them from the right-footed clips (`left_footed`), also the ones of each build. A change of a right-footed kick changes the left-footed one by itself.

## Builds

`Avatar3dModel.tsx` makes the legs of the lean and of the fat player thinner and thicker with the size of the bones `leg_left` and `leg_right`. The shin and the boot are below those bones and are not parallel to them when the knee bends, so that size also makes the shin longer or shorter, and the boot longer, shorter and slanted. With the right-footed clips of the medium build:

| | lean | fat |
| --- | --- | --- |
| the boots are | up to 28.0 mm over the grass where they stand | up to 33.8 mm in the grass |
| a standing boot slides | up to 23.1 mm | up to 27.6 mm |
| at the contact, the kicking boot is | 4.9 to 24.6 mm inside of the ball | 17.7 to 36.7 mm away from it |

The versions of each build have:

- other angles in the legs, so the boots stand and meet the ball in the same places as in the medium build;
- tracks for the size of `foot_left` and `foot_right`, so the boots have the length, the width and the height of `idle` all the time;
- tracks for the size of `shin_left` and `shin_right`: the shins get a few percent wider and flatter, or the other way, and the sides of the boots stay straight. Without these sizes the heels would slide while the leg goes over them.

**Do not set the size of the shins and feet in the frontend**: these tracks do (`BUILD_BONE_SCALES` only has the legs and the head). The clips without them do not touch it, and after a crossfade three.js puts it back to 1.

The trunk, the head, the arms, the moments and `userData` are the same in the three. `LEG_GIRTHS` in the script has the sizes of `BUILD_BONE_SCALES`: change both together (the check reads the ones of `Avatar3dModel.tsx`).

## Who moves the character

The clips do: the way of the run-up and of the dive is in the `hips` bone. The groups never move.

| | Position of the group | Turn around Y |
| --- | --- | --- |
| Kicker, with either foot | (-0.52, 0, 2.6) | PI |
| Goalkeeper | (0, 0, -10.6), as in the file | 0 |

A shadow on the grass has to follow the `hips` bone, not the group.

`left` and `right` are always the kicker's, like in `components/penalty`: `keeper_dive_right` goes to +X.

## Clips

| Clip | Seconds | Starts from | What happens |
| --- | --- | --- | --- |
| `penalty_kick_left` `penalty_kick_center` `penalty_kick_right` | 2.2 | `idle` | run-up, kick, follow-through, stands still |
| `kicker_watch` | 3.5, loop | any kick | he stands where the kick left him and breathes |
| `kicker_idle_left_footed` | 3.5, loop | | he stands at the left-footed start and breathes |
| `penalty_kick_left_footed_left` `penalty_kick_left_footed_center` `penalty_kick_left_footed_right` | 2.2 | `kicker_idle_left_footed` | the kicks with the left foot |
| `kicker_watch_left_footed` | 3.5, loop | any left-footed kick | he stands where that kick left him and breathes |
| `..._lean` `..._fat` | | | the nine clips above for these builds |
| `keeper_wait` | 1.6, loop | | ready, bounces on his knees |
| `keeper_dive_left` `keeper_dive_right` | 1.2 | `keeper_wait` | a step to the side, flight, lands on his side |
| `keeper_jump_center` | 1.4 | `keeper_wait` | jumps, catches and brings the ball to the chest |
| `keeper_save_pose` | 3.5, loop | `keeper_jump_center` | stands with the ball |
| `keeper_save_pose_left` `keeper_save_pose_right` | 1.2, stays at the end | the dive to that side | curls around the ball on the grass |
| `keeper_beaten` | 1.6, stays at the end | `keeper_wait` | falls to his knees, the head drops |
| `keeper_beaten_left` `keeper_beaten_right` | 1.6, stays at the end | the dive to that side | face to the grass, hits it twice |

"Stays at the end": `LoopOnce` with `clampWhenFinished`.

He kicks with the same foot in the three directions. What changes is the way he does it:

| Right-footed, the ball goes to the | Left-footed, the ball goes to the | |
| --- | --- | --- |
| left | right | he comes from outside, the hips turn and the leg crosses in front of the body |
| center | center | straight, with the instep |
| right | left | he comes almost straight, the hips stay open and the inside of the foot pushes the ball |

`strike` in `KICKS` is where the boot meets the ball. The one of the center kick changed by 1 to 2 mm, from (0.045, -0.290, 0.055) to (0.045, -0.292, 0.056), when the builds got their own versions, so that none of the three boots goes into the ball.

After a kick play `kicker_watch` (or `kicker_watch_left_footed`), not `idle`: `idle` would take him back to the start mark.

## Moments

Seconds from the start of each clip. The ball is in no clip.

| Clip | `userData` | Value |
| --- | --- | --- |
| kicks | `ballContactSeconds` | **1.2**: the boot meets the ball, launch it here |
| | `ballPlace` | (-0.52, 0.13, 2.6) in the kicker's group = the ball spot, with both feet |
| | `endPlace` | where he ends. Right-footed: (-0.42, 0, 3.02) in the kicker's group = (-0.1, 0, -0.42) of the field. Left-footed: (-0.62, 0, 3.02) = (0.1, 0, -0.42) |
| left-footed kicks | `startPlace` | (-1.04, 0, 0) in the kicker's group = (0.52, 0, 2.6) of the field, where he starts. A right-footed kicker starts at the place of the group |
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

The right hand gives the same place (they differ 9.3 mm at most, in the air right after the touch).

Other moments of the kick, for sounds or dust: the feet land at 0.33, 0.57, 0.80 and 1.05 (next to the ball), and at 1.68 (1.70 in `penalty_kick_right` and `penalty_kick_left_footed_left`) and 2.00 after it. They are the same with both feet. The goalkeeper steps at 0.20 and his body lands at 0.93 in the dives; after the jump his feet land at 0.78.

## Suggested sequence

`flight` is how long the ball flies (0.65 now).

| Seconds | With flight 0.65 | |
| --- | --- | --- |
| 0 | 0 | the kick starts |
| 1.2 | 1.2 | contact, the ball leaves |
| 1.2 + `flight` - 0.6 | 1.25 | the dive or the jump starts |
| 1.2 + `flight` | 1.85 | the ball is in the gloves, or in the goal |
| 2.2 | 2.2 | `kicker_watch` or `kicker_watch_left_footed` |
| start of the dive + 1.2 (jump: + 1.4) | 2.45 (2.65) | save pose or beaten |
| | about 4 | everything is still: result |

The run-up and the kick last 1.2 s until the contact; the placeholder used 1.75 s (`runUp` 1.4 + `kick` 0.35).

When it is a goal, send him to another side, or to the same side 0.15 s later: on time, his gloves are where the ball passes.

Stretched on the grass the gloves reach x = 3.34; the inner side of the post is at 3.66.

## Crossfades

| From | To | Seconds |
| --- | --- | --- |
| `idle` | a right-footed kick | 0.2 |
| `kicker_idle_left_footed` | a left-footed kick | 0.2 |
| a kick | `kicker_watch` or `kicker_watch_left_footed` | 0.2 |
| `keeper_wait`, at any moment | dive, jump, `keeper_beaten` | 0.12 |
| dive, jump | save pose, beaten | 0: the first pose is the last one of the clip before |

Longer ones than 0.2 s at the start of a dive or of a kick make the feet slide.

## Quality of the export

60 keys per second. Rotations have 16 bits and positions 20 (the exporter's 8 and 12 make the planted feet tremble). The export removes tracks that never move, so a clip has between 16 and 22 tracks: the rotations of the bones, the place of the hips, the sizes of the shins and feet (`_lean` and `_fat`), the chest and shoulders that breathe (`kicker_watch` and `kicker_idle_left_footed`) and the arms of the goalkeeper that stretch (see [Known issues](#known-issues)).

## Pictures

![Moments of the clips](penalty-animations.jpg)

This sheet is all there is in the repository. It was taken in the browser with `Avatar3dModel` and `penalty-scene.glb`, and the red moments are the ones in which the ball is touched. The left-footed kicker is seen from his left. The large prints of every tenth of a second and the GIFs are too big for the repository: they were delivered with the reviews of the issues.

## Check

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 --python frontend/avatar-source/check_penalty_animations.py
```

It loads the three GLB files that the game loads, applies the builds of `Avatar3dModel.tsx`, measures every pose (60 per second) and prints the tables below. It ends with an error when a value is out of its limits. It takes about eight minutes. Every measured number of this page is in those tables. The others are settings: the keys and `userData` of the clips, the limits of the check and the times of `components/penalty`.

| Value | Limits | Why |
| --- | --- | --- |
| clearances | at least -0.5 mm | below 0 a part is inside of the other; 0.5 is the precision of the meshes |
| drift of a standing boot | toes 1 mm, heel 1.5 mm | no foot slides, in any build: what is left (0.9 and 1.3 mm at most) is less than a pixel of a phone |
| sole, lowest | at least 0 mm | the grass is at 0 |
| standing, highest | 3 mm | the clips roll over the longest boot; the boots of the goalkeeper are a little shorter |
| boot to ball at the contact | -3 to 9 mm | from the thickest to the thinnest of the three boots; the foot moves more than 60 mm in one frame there |
| gloves to ball at the touch | -1 to 9 mm | |
| hands off the place of the ball | 1 mm at the touch, 10 mm between both hands after it | |
| hair, beard and sleeve in the shirt | 1 mm deeper than in `idle`, long hair 4 mm | they touch the shirt in `idle` too |
| hips and feet from the pose before the kick to its first one | 15 mm | a right-footed kick starts a little lower than `idle`; the crossfade hides it |
| hips and feet from the end of the kick to the pose after it | 3 mm | he stands still there |
| hips off the start and off `endPlace` | 1 mm | the start is `startPlace`, or the place of the group |
| left-footed kick off the mirror of the right-footed one | 0.5 mm | the bone that is farthest in any of its poses |

The drift is how far a point of the sole moves while it is on the grass (less than 1.5 mm above the lowest one), from the moment it gets there until it leaves. "Toes" are the first quarter of the sole and "heel" is the rest. "Arm" is the hand, the forearm and the elbow. "Standing" are the seconds from the landing of a foot until it leaves: the kicking foot 0 to 0.10, 0.33 to 0.50, 0.80 to 0.96 and from 1.70 on (`KICKING_FOOT_STANDS`); the other one 0 to 0.26, 0.56 to 0.73, 1.05 to 1.69 and from 2.0 on (`OTHER_FOOT_STANDS`). The kicker wears both shirts and all boots, socks, beards and hairs at the same time.

### Known issues

They have their own limits in the script (`KNOWN_ISSUES`), right above the value of today, so they cannot get worse without notice. The last table of the results has each value, its second and its limit. No foot is in this list: the general limits of the feet are for all clips and builds.

- **Sleeves of the goalkeeper in his shirt**: up to 21.5 mm in `keeper_save_pose_left` and `_right` (0.57 s, when he pulls the ball to the chest), 10.3 mm in `keeper_beaten`, 5.1 mm in the dives and 1.1 mm in `keeper_beaten_left` and `_right`. It is the upper arm pressed against the chest: both are the same yellow cloth, so no edge is visible.
- **Clothes of the goalkeeper in the grass**: when he lies on his side, the shorts are up to 6.5 mm and a sleeve 5.3 mm below it. The lowest side of the body gets flat, as if his weight pressed it.
- **Longer arms**: in the dives they stretch up to 28.0%, because his head is big and his arms could not pass it. They are 22.4% longer when the dive ends. In the clip after it they get short again: at its end 4.5% are left with the ball and 9.0% when he is beaten.

These are inside of the general limits, but good to know:

- **Long hair**: with both feet it is up to 19.7 mm in the shirt while he runs with the head bent, and 16.6 mm in `idle`.
- **Sleeves of the kicker**: in the fat build they are 23.0 mm in the shirt, as in `idle_fat` (22.9 mm).

### Results

**Skeletons**

| File | Root | Bones | Largest difference of the resting pose |
| --- | --- | --- | --- |
| avatar.glb | AvatarArmature | 39 | 0.000000 |
| penalty-scene.glb | GoalkeeperArmature | 39 | 0.000002 |
| penalty-animations.glb | AvatarArmature | 39 | 0.000000 |

**Clips (37 in 0.44 MB)**

| Clip | Seconds | Tracks | Moments and places |
| --- | --- | --- | --- |
| `keeper_beaten` | 1.6 | 16 | - |
| `keeper_beaten_left` | 1.6 | 22 | - |
| `keeper_beaten_right` | 1.6 | 22 | - |
| `keeper_dive_left` | 1.2 | 22 | `ballTouchPlace` (-2.75, 1.15, 0.42), `ballTouchSeconds` 0.6, `heldBallInLeftHand`, `heldBallInRightHand` |
| `keeper_dive_right` | 1.2 | 22 | `ballTouchPlace` (2.75, 1.15, 0.42), `ballTouchSeconds` 0.6, `heldBallInLeftHand`, `heldBallInRightHand` |
| `keeper_jump_center` | 1.4 | 16 | `ballTouchPlace` (0, 1.3, 0.52), `ballTouchSeconds` 0.6, `heldBallInLeftHand`, `heldBallInRightHand` |
| `keeper_save_pose` | 3.5 | 16 | `heldBallInLeftHand`, `heldBallInRightHand` |
| `keeper_save_pose_left` | 1.2 | 22 | `heldBallInLeftHand`, `heldBallInRightHand` |
| `keeper_save_pose_right` | 1.2 | 22 | `heldBallInLeftHand`, `heldBallInRightHand` |
| `keeper_wait` | 1.6 | 16 | - |
| `kicker_idle_left_footed` | 3.5 | 18 | - |
| `kicker_idle_left_footed_fat` | 3.5 | 22 | - |
| `kicker_idle_left_footed_lean` | 3.5 | 22 | - |
| `kicker_watch` | 3.5 | 18 | - |
| `kicker_watch_fat` | 3.5 | 22 | - |
| `kicker_watch_lean` | 3.5 | 22 | - |
| `kicker_watch_left_footed` | 3.5 | 18 | - |
| `kicker_watch_left_footed_fat` | 3.5 | 22 | - |
| `kicker_watch_left_footed_lean` | 3.5 | 22 | - |
| `penalty_kick_center` | 2.2 | 16 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.42, 0, 3.02) |
| `penalty_kick_center_fat` | 2.2 | 20 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.42, 0, 3.02) |
| `penalty_kick_center_lean` | 2.2 | 20 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.42, 0, 3.02) |
| `penalty_kick_left` | 2.2 | 16 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.42, 0, 3.02) |
| `penalty_kick_left_fat` | 2.2 | 20 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.42, 0, 3.02) |
| `penalty_kick_left_footed_center` | 2.2 | 16 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.62, 0, 3.02), `startPlace` (-1.04, 0, 0) |
| `penalty_kick_left_footed_center_fat` | 2.2 | 20 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.62, 0, 3.02), `startPlace` (-1.04, 0, 0) |
| `penalty_kick_left_footed_center_lean` | 2.2 | 20 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.62, 0, 3.02), `startPlace` (-1.04, 0, 0) |
| `penalty_kick_left_footed_left` | 2.2 | 16 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.62, 0, 3.02), `startPlace` (-1.04, 0, 0) |
| `penalty_kick_left_footed_left_fat` | 2.2 | 20 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.62, 0, 3.02), `startPlace` (-1.04, 0, 0) |
| `penalty_kick_left_footed_left_lean` | 2.2 | 20 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.62, 0, 3.02), `startPlace` (-1.04, 0, 0) |
| `penalty_kick_left_footed_right` | 2.2 | 16 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.62, 0, 3.02), `startPlace` (-1.04, 0, 0) |
| `penalty_kick_left_footed_right_fat` | 2.2 | 20 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.62, 0, 3.02), `startPlace` (-1.04, 0, 0) |
| `penalty_kick_left_footed_right_lean` | 2.2 | 20 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.62, 0, 3.02), `startPlace` (-1.04, 0, 0) |
| `penalty_kick_left_lean` | 2.2 | 20 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.42, 0, 3.02) |
| `penalty_kick_right` | 2.2 | 16 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.42, 0, 3.02) |
| `penalty_kick_right_fat` | 2.2 | 20 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.42, 0, 3.02) |
| `penalty_kick_right_lean` | 2.2 | 20 | `ballContactSeconds` 1.2, `ballPlace` (-0.52, 0.13, 2.6), `endPlace` (-0.42, 0, 3.02) |

**When the feet land (seconds)**

| Clip | left foot | right foot |
| --- | --- | --- |
| `penalty_kick_left` | 0.57, 1.05, 2.00 | 0.33, 0.80, 1.68 |
| `penalty_kick_center` | 0.57, 1.05, 2.00 | 0.33, 0.80, 1.68 |
| `penalty_kick_right` | 0.57, 1.05, 2.00 | 0.33, 0.80, 1.70 |
| `penalty_kick_left_footed_left` | 0.33, 0.80, 1.70 | 0.57, 1.05, 2.00 |
| `penalty_kick_left_footed_center` | 0.33, 0.80, 1.68 | 0.57, 1.05, 2.00 |
| `penalty_kick_left_footed_right` | 0.33, 0.80, 1.68 | 0.57, 1.05, 2.00 |
| `keeper_dive_left` | - | 0.20 |
| `keeper_dive_right` | 0.20 | - |
| `keeper_jump_center` | 0.78 | 0.78 |

**Kicker: smallest clearances (mm)**

| Clip | Build | arm to shirt | to shorts | to legs | to head | to sleeve | to other arm | boot to other boot | to other leg | to shorts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `penalty_kick_left` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 31.7 | 34.0 |
| `penalty_kick_left` | medium | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 27.9 | 21.8 |
| `penalty_kick_left` | fat | 15.0 | 43.8 | > 60 | > 60 | > 60 | > 60 | > 60 | 23.3 | 13.1 |
| `penalty_kick_center` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 59.6 |
| `penalty_kick_center` | medium | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 55.1 | 46.5 |
| `penalty_kick_center` | fat | 15.0 | 43.8 | > 60 | > 60 | > 60 | > 60 | > 60 | 46.1 | 36.0 |
| `penalty_kick_right` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `penalty_kick_right` | medium | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 53.8 |
| `penalty_kick_right` | fat | 15.0 | 43.8 | > 60 | > 60 | > 60 | > 60 | > 60 | 53.6 | 41.4 |
| `kicker_watch` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `kicker_watch` | medium | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `kicker_watch` | fat | 14.8 | 43.7 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `kicker_idle_left_footed` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `kicker_idle_left_footed` | medium | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `kicker_idle_left_footed` | fat | 15.2 | 43.7 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `penalty_kick_left_footed_left` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `penalty_kick_left_footed_left` | medium | 59.9 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 56.7 |
| `penalty_kick_left_footed_left` | fat | 15.3 | 43.8 | > 60 | > 60 | > 60 | > 60 | > 60 | 53.6 | 44.6 |
| `penalty_kick_left_footed_center` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `penalty_kick_left_footed_center` | medium | 59.9 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 55.1 | 49.5 |
| `penalty_kick_left_footed_center` | fat | 15.3 | 43.8 | > 60 | > 60 | > 60 | > 60 | > 60 | 46.1 | 39.4 |
| `penalty_kick_left_footed_right` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 31.7 | 34.9 |
| `penalty_kick_left_footed_right` | medium | 59.9 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 27.9 | 23.7 |
| `penalty_kick_left_footed_right` | fat | 15.3 | 43.8 | > 60 | > 60 | > 60 | > 60 | > 60 | 23.3 | 15.4 |
| `kicker_watch_left_footed` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `kicker_watch_left_footed` | medium | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `kicker_watch_left_footed` | fat | 15.2 | 43.7 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |

**Kicker: feet and ball (mm)**

| Clip | Build | toes drift | heel drifts | sole, lowest | standing, highest | boot to ball | farthest boot to ball | one frame before | standing boot to ball |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `penalty_kick_left` | lean | 0.8 | 0.7 | 0.3 | 1.0 | 4.6 | 7.3 | > 60 | > 60 |
| `penalty_kick_left` | medium | 0.6 | 0.3 | 0.5 | 1.0 | 4.7 | 7.4 | > 60 | > 60 |
| `penalty_kick_left` | fat | 0.7 | 1.3 | 0.4 | 1.0 | 4.6 | 7.5 | > 60 | > 60 |
| `penalty_kick_center` | lean | 0.9 | 0.7 | 0.2 | 1.0 | 0.6 | 2.4 | > 60 | > 60 |
| `penalty_kick_center` | medium | 0.6 | 0.3 | 0.5 | 1.0 | 0.6 | 2.6 | > 60 | > 60 |
| `penalty_kick_center` | fat | 0.7 | 0.9 | 0.5 | 1.0 | 0.6 | 2.8 | > 60 | > 60 |
| `penalty_kick_right` | lean | 0.8 | 0.4 | 0.2 | 1.0 | 2.9 | 5.9 | > 60 | > 60 |
| `penalty_kick_right` | medium | 0.5 | 0.3 | 0.5 | 1.0 | 4.8 | 7.8 | > 60 | > 60 |
| `penalty_kick_right` | fat | 0.7 | 0.5 | 0.4 | 1.0 | 4.6 | 7.9 | > 60 | > 60 |
| `kicker_watch` | lean | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |
| `kicker_watch` | medium | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |
| `kicker_watch` | fat | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |
| `kicker_idle_left_footed` | lean | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |
| `kicker_idle_left_footed` | medium | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |
| `kicker_idle_left_footed` | fat | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |
| `penalty_kick_left_footed_left` | lean | 0.8 | 0.4 | 0.2 | 1.0 | 2.9 | 5.9 | > 60 | > 60 |
| `penalty_kick_left_footed_left` | medium | 0.5 | 0.3 | 0.5 | 1.0 | 4.8 | 7.8 | > 60 | > 60 |
| `penalty_kick_left_footed_left` | fat | 0.7 | 0.5 | 0.4 | 1.0 | 4.6 | 7.9 | > 60 | > 60 |
| `penalty_kick_left_footed_center` | lean | 0.9 | 0.7 | 0.2 | 1.0 | 0.6 | 2.4 | > 60 | > 60 |
| `penalty_kick_left_footed_center` | medium | 0.6 | 0.3 | 0.5 | 1.0 | 0.6 | 2.6 | > 60 | > 60 |
| `penalty_kick_left_footed_center` | fat | 0.7 | 0.9 | 0.5 | 1.0 | 0.6 | 2.8 | > 60 | > 60 |
| `penalty_kick_left_footed_right` | lean | 0.8 | 0.7 | 0.3 | 1.0 | 4.6 | 7.3 | > 60 | > 60 |
| `penalty_kick_left_footed_right` | medium | 0.6 | 0.3 | 0.5 | 1.0 | 4.7 | 7.4 | > 60 | > 60 |
| `penalty_kick_left_footed_right` | fat | 0.7 | 1.3 | 0.4 | 1.0 | 4.6 | 7.5 | > 60 | > 60 |
| `kicker_watch_left_footed` | lean | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |
| `kicker_watch_left_footed` | medium | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |
| `kicker_watch_left_footed` | fat | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |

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
| `kicker_idle_left_footed` | lean | 0 | 15.1 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `kicker_idle_left_footed` | medium | 0.7 (13.5) | 14.9 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `kicker_idle_left_footed` | fat | 23.0 (22.9) | 14.7 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_left_footed_left` | lean | 0 | 19.0 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_left_footed_left` | medium | 0.7 (13.5) | 18.9 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_left_footed_left` | fat | 23.0 (22.9) | 18.7 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_left_footed_center` | lean | 0 | 19.1 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_left_footed_center` | medium | 0.7 (13.5) | 19.0 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_left_footed_center` | fat | 23.0 (22.9) | 18.8 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_left_footed_right` | lean | 0 | 19.3 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_left_footed_right` | medium | 0.7 (13.5) | 19.2 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `penalty_kick_left_footed_right` | fat | 23.0 (22.9) | 19.0 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `kicker_watch_left_footed` | lean | 0 | 15.1 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `kicker_watch_left_footed` | medium | 0.7 (13.5) | 14.9 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `kicker_watch_left_footed` | fat | 23.0 (22.9) | 14.7 (16.3) | 0 | 0 | 0 | 0 | 0 |

**Kicker: how far he jumps from clip to clip, and how far he is from where he has to be (mm)**

| Clip | Build | hips, after idle | feet, after idle | hips off the start | hips, before watching | feet, before watching | hips off `endPlace` | off the mirrored kick |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `penalty_kick_left` | lean | 7.9 | 8.5 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `penalty_kick_left` | medium | 7.9 | 1.6 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `penalty_kick_left` | fat | 7.9 | 13.2 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `penalty_kick_center` | lean | 7.9 | 8.5 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `penalty_kick_center` | medium | 7.9 | 1.6 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `penalty_kick_center` | fat | 7.9 | 13.2 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `penalty_kick_right` | lean | 7.9 | 8.5 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `penalty_kick_right` | medium | 7.9 | 1.6 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `penalty_kick_right` | fat | 7.9 | 13.2 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `penalty_kick_left_footed_left` | lean | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `penalty_kick_left_footed_left` | medium | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `penalty_kick_left_footed_left` | fat | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `penalty_kick_left_footed_center` | lean | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `penalty_kick_left_footed_center` | medium | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `penalty_kick_left_footed_center` | fat | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `penalty_kick_left_footed_right` | lean | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `penalty_kick_left_footed_right` | medium | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `penalty_kick_left_footed_right` | fat | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |

**Goalkeeper: smallest clearances (mm)**

| Clip | arm to shirt | to shorts | to legs | to head | to other arm | boot to other boot | to other leg | to shorts | upper sleeve to shirt |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `keeper_dive_left` | 55.1 | 13.3 | 59.4 | 7.8 | > 60 | 50.5 | > 60 | > 60 | -5.1 |
| `keeper_dive_right` | 55.7 | 13.3 | 59.9 | 8.2 | > 60 | 50.5 | > 60 | > 60 | -4.8 |
| `keeper_jump_center` | > 60 | > 60 | > 60 | > 60 | 15.2 | > 60 | > 60 | > 60 | 19.0 |
| `keeper_wait` | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 41.3 |
| `keeper_save_pose` | > 60 | > 60 | > 60 | > 60 | 41.9 | > 60 | > 60 | > 60 | 32.2 |
| `keeper_save_pose_left` | 59.9 | > 60 | > 60 | 45.9 | > 60 | 49.5 | > 60 | > 60 | -21.4 |
| `keeper_save_pose_right` | 59.7 | > 60 | > 60 | 45.8 | > 60 | 49.5 | > 60 | > 60 | -21.5 |
| `keeper_beaten` | 35.0 | 32.0 | 56.0 | > 60 | > 60 | > 60 | > 60 | > 60 | -10.3 |
| `keeper_beaten_left` | > 60 | > 60 | > 60 | 30.2 | 12.6 | 50.5 | > 60 | > 60 | -1.1 |
| `keeper_beaten_right` | > 60 | > 60 | > 60 | 30.0 | 12.5 | 50.5 | > 60 | > 60 | -1.1 |

**Goalkeeper: feet, and height over the grass (mm)**

| Clip | toes drift | heel drifts | sole, lowest | standing, highest | boot, lowest | shirt | shorts | arms | head | arms longer, % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `keeper_dive_left` | 0.5 | 0.1 | 0.4 | 2.4 | 0.4 | 34.7 | -4.8 | 20.2 | > 60 | 28.0 |
| `keeper_dive_right` | 0.6 | 0.1 | 0.4 | 2.3 | 0.4 | 34.5 | -6.1 | 20.2 | > 60 | 28.0 |
| `keeper_jump_center` | 0.8 | 0.1 | 0.4 | 2.7 | 0.4 | > 60 | > 60 | > 60 | > 60 | 0.0 |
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

**Goalkeeper: on the grass**

| Clip | body lands (s) | gloves reach x (m) | inner side of the post (m) | arms longer at the start, % | at the end, % |
| --- | --- | --- | --- | --- | --- |
| `keeper_dive_left` | 0.93 | 3.34 | 3.66 | 0.0 | 22.4 |
| `keeper_dive_right` | 0.93 | 3.34 | 3.66 | 0.0 | 22.4 |
| `keeper_save_pose_left` | - | 3.34 | 3.66 | 22.4 | 4.5 |
| `keeper_save_pose_right` | - | 3.34 | 3.66 | 22.4 | 4.5 |
| `keeper_beaten_left` | - | 3.34 | 3.66 | 22.4 | 9.0 |
| `keeper_beaten_right` | - | 3.34 | 3.66 | 22.4 | 9.0 |

**The right-footed kicks of the medium build played by the others (mm): why they have their own**

| Build | toes drift | heel drifts | sole, lowest | standing, highest | boot to ball | farthest boot to ball |
| --- | --- | --- | --- | --- | --- | --- |
| lean | 23.1 | 21.0 | 0.7 | 28.0 | -24.6 | -4.9 |
| fat | 27.6 | 24.1 | -33.8 | -0.5 | 17.7 | 36.7 |

**Known issues: the worst value of today and the limit it has instead of the general one**

| Clip | What | Value | Second | Limit |
| --- | --- | --- | --- | --- |
| `keeper_dive_left` | sleeve, shirt | -5.1 | 0.13 | -6 |
| `keeper_dive_right` | sleeve, shirt | -4.8 | 0.13 | -6 |
| `keeper_save_pose_left` | sleeve, shirt | -21.4 | 0.57 | -22 |
| `keeper_save_pose_right` | sleeve, shirt | -21.5 | 0.57 | -22 |
| `keeper_beaten` | sleeve, shirt | -10.3 | 0.73 | -11 |
| `keeper_beaten_left` | sleeve, shirt | -1.1 | 0.77 | -2 |
| `keeper_beaten_right` | sleeve, shirt | -1.1 | 0.77 | -2 |
| `keeper_dive_left` | shorts, grass | -4.8 | 0.95 | -7 |
| `keeper_save_pose_left` | shorts, grass | -5.7 | 0.70 | -7 |
| `keeper_dive_right` | shorts, grass | -6.1 | 0.95 | -7 |
| `keeper_save_pose_right` | shorts, grass | -6.5 | 0.70 | -7 |
| `keeper_save_pose_left` | arm, grass | -5.3 | 0.20 | -6 |
| `keeper_save_pose_right` | arm, grass | -5.3 | 0.20 | -6 |
| `keeper_dive_left` | arm stretch | 28.0 | 0.93 | 28.1 |
| `keeper_dive_right` | arm stretch | 28.0 | 0.85 | 28.1 |
| `keeper_save_pose_left` | arm stretch | 22.4 | 0.00 | 22.5 |
| `keeper_beaten_left` | arm stretch | 22.4 | 0.00 | 22.5 |
| `keeper_save_pose_right` | arm stretch | 22.4 | 0.00 | 22.5 |
| `keeper_beaten_right` | arm stretch | 22.4 | 0.00 | 22.5 |
