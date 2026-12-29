# Free kick assets

The free kick happens in the scene of the penalty: same pitch, goal, net, stadium, ball and goalkeeper. Two new files add what it does not have. Nothing was changed in the files of the penalty or in `avatar.glb`.

| File of `public/penalty/` | What it has |
| --- | --- |
| `freekick-scene.glb` | more grass behind the ball, the places of everybody and the cameras |
| `freekick-animations.glb` | the skeleton of the avatar and 36 clips: 30 for the kicker (5 for each foot and build), 1 for the goalkeeper and 5 for the wall |

Their sizes are in the table "Download" of the [results](#results): 456 kB together. Only the free kick needs them. It also needs `penalty-scene.glb`, `penalty-animations.glb` (the dives) and `avatar.glb`, which a player who took a penalty already has.

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 --python frontend/avatar-source/build_freekick_scene.py
/Applications/Blender.app/Contents/MacOS/Blender -b frontend/avatar-source/avatar.blend --python-exit-code 1 --python frontend/avatar-source/build_freekick_animations.py
```

Each script writes only its GLB, always with the same bytes, and saves no `.blend`. The second one takes about two minutes: it builds the avatar, its rig and the clips of the penalty in memory first, because the legs, the arms, the builds, the mirror and the export are the same functions. All places, cameras and flights are in `freekick_layout.py`. After a change of any of these scripts, of `build_penalty_animations.py`, of the avatar or of the goalkeeper, build again and run the [check](#check).

Read `README-penalty-animations.md` first. What it says about loading, builds, `left` and `right` (always the kicker's), groups that stay still and `userData` is also true here, and is not repeated.

## Places

Axes of `components/penalty/penaltyField.ts`: meters, the origin is the **penalty spot**, the goal is towards -Z and +X is the kicker's right. They are nodes of `freekick-scene.glb`, children of `freekick_places`.

| Node | Place | |
| --- | --- | --- |
| `freekick_ball` | (0, 0.13, 7) | 18 m from the goal line |
| `freekick_kicker` | (-1.15, 0, 9.95) | the group of the kicker, turned PI around Y (the node in `freekick-scene.glb` has no rotation: the frontend applies it), **with either foot** |
| `freekick_goalkeeper` | (0, 0, -10.6) | as in the penalty |
| `freekick_wall_1` to `freekick_wall_4` | (-0.93, 0, -2.15), (-0.31, 0, -2.15), (0.31, 0, -2.15), (0.93, 0, -2.15) | from the kicker's left to his right, not turned |

Why there:

- **Ball at 18 m, in the middle.** It is outside of the penalty area (its line is at 16.5 m) and inside of its arc, so both lines are in the picture and it is clearly not a penalty. Farther away the goal and the goalkeeper get too small on a phone. In the middle, a left-footed kicker is the exact mirror of a right-footed one.
- **Wall at 9.15 m**, as in the rules. The four stand 0.62 m from each other: close, and nobody touches his neighbour.
- **Four players.** They are 2.2 m wide, so on both sides there is a way around them, and the goalkeeper is seen over their heads. A fifth one would hide more of him and costs 32 thousand triangles.

`BALL_SPOT` of `penaltyField.ts` is the spot of the penalty: use `freekick_ball` here.

### Another place for each kick

The file has one place, but the game takes every free kick from another one. `pickFreeKickPlace` (`frontend/components/penalty/freeKickPlace.ts`) picks an angle and a distance when the scene opens, and `moveKickStage` (`kickStage.ts`) moves the ball, the wall and the cameras as one rigid group: along the line to the middle of the goal, and then around it. The kicker follows the ball, and the goal, the goalkeeper and the stadium stay. The place is only for the eyes: the server does not know it.

| | Limits | Why |
| --- | --- | --- |
| angle | 25 degrees to each side of the center line | farther to the side the goal gets narrow. On very wide screens (a phone on its side, 21:9) the end of the stand is already in a corner of the picture |
| nearest ball | 17 m from the goal **line**: 17 m from the middle of the goal in front of it, 18.8 m at 25 degrees | the line of the penalty area is at 16.5 m, and inside of it this would be a penalty. At 16 m the wall would also hide more than half of the goalkeeper |
| farthest ball | 24 m from the middle of the goal | farther away the goal and the ball get too small on a phone |

- **Left foot**: the angle is for a right-footed kicker, like the cameras. A left-footed one gets the mirror of the whole picture, so with him a negative angle (left) is on the right of the pitch.
- **Ball**: it gets to the points of [the clips](#the-ball) in the same time. The curve of the clip is for 18 m, so it is changed until the ball passes the wall at the same place and height as there. In the goal it goes on as from the place of the file, because the net only moves in three places.
- **Check a place**: with mock data and while developing, `?freeKickPlace=left`, `center` or `right` forces the angle, and `?freeKickOutcome=goal`, `saved` or `missed` the result. The distance stays random. The other options are in `penaltyDevelopmentOptions.ts`.

The tables of the results below are for the place of the file. `freeKick.test.ts` checks the ball, the wall, the goalkeeper and the cameras at the limits.

### More grass

`pitch` of the penalty ends at z = 11, and these cameras stand behind it: without more grass there is a hole at the bottom of the screen. Draw `freekick_pitch_near` (material `grass`) together with `pitch`. It continues its stripes until z = 33, and like that one it needs `toneMapped = false`.

## Cameras

In `userData` of `freekick_places`, for a right-footed kicker:

| | `position` | `target` | `fieldOfView` |
| --- | --- | --- | --- |
| `portraitCamera` | (-0.2, 5.2, 22) | (-0.05, 0, 3.2) | 33 |
| `landscapeCamera` | (1.4, 5.4, 24) | (0, 0, 3) | 25 |

They are presets for the rule of `getPenaltyFraming` (`frontend/components/penalty/penaltyFraming.ts`), which takes the preset table and uses the one of the penalty when it gets none. The rule: mix them by `aspect` (0.6 to 1.5), change the sign of every `x` for a left-footed kicker, and open the view when the goal does not fit in the width. They are higher and farther away than the ones of the penalty, with a longer lens, so the goalkeeper is seen over the wall and the goal does not get tiny behind it. `near: 0.5` of `PenaltyCanvas` is still right; `far` is 80 here, because from the side the end of the stand is 75 m away.

The table "Cameras" of the results says where everything is on five screens. The lowest fifth of the screen only has grass: the buttons fit there.

## Clips

| Clip | Seconds | Starts from | What happens |
| --- | --- | --- | --- |
| `freekick_idle` | 3.5, loop | | legs apart, a deep breath, looks at the ball and at the goal |
| `freekick_kick_left` `freekick_kick_center` `freekick_kick_right` | 2.4 | `freekick_idle` | five steps in a curve, kick, follow-through, stands still |
| `freekick_watch` | 3.5, loop | any kick | he stands where the kick left him and breathes |
| `freekick_idle_left_footed`, `freekick_kick_left_footed_left` `..._center` `..._right`, `freekick_watch_left_footed` | as above | as above | the same with the left foot |
| `..._lean` `..._fat` | | | the ten clips above for these builds; medium has nothing at the end |
| `freekick_keeper_wait` | 3.2, loop | | he looks past the wall, first on one side and then on the other |
| `wall_stand` | 2.8, loop | | hands in front, small movements |
| `wall_jump` | 1.4 | `wall_stand` | crouches, jumps, lands |
| `wall_flinch` | 1.4 | `wall_stand` | stays on the grass, turns away and hides his face behind a hand |
| `wall_look_back_left` `wall_look_back_right` | 0.8, stays at the end | `wall_jump` or `wall_flinch` | looks back at the goal, over the shoulder of that side |

```ts
const footName = isLeftFooted ? "_left_footed" : "";
const buildName = { lean: "_lean", medium: "", fat: "_fat" }[build];
const clipBeforeKick = `freekick_idle${footName}${buildName}`;
const kickClip = `freekick_kick${footName}_${direction}${buildName}`; // left, center or right: where the ball goes
const clipAfterKick = `freekick_watch${footName}${buildName}`;
```

He does not wait with `idle` of the avatar, not even with the right foot: his legs are apart and he already looks to where he will run. A left-footed kicker starts at the other side of the ball (`startPlace`), so his own `freekick_idle_left_footed` is needed there.

The goalkeeper and the wall have only one body, so their clips have no versions.

## Moments

Seconds from the start of each clip; places are in the group of the character, as in the penalty. The ball is in no clip.

| Clip | `userData` | Value |
| --- | --- | --- |
| kicks | `ballContactSeconds` | **1.4**: the boot meets the ball |
| | `flightSeconds` | 0.9: how long the ball flies to the goal line or to the gloves |
| | `ballPlace` | (-1.15, 0.13, 2.95) = the ball |
| | `endPlace` | right-footed (-1.05, 0, 3.37) = (-0.1, 0, 6.58) of the field, left-footed (-1.25, 0, 3.37) = (0.1, 0, 6.58) |
| | `ballCurve`, `goalPoint`, `missedPoint` | see [The ball](#the-ball) |
| left-footed kicks | `startPlace` | (-2.3, 0, 0) = (1.15, 0, 9.95) of the field |
| `wall_jump`, `wall_flinch` | `kickSeconds` | **0.2**: the ball is kicked at this moment of the clip |
| `wall_jump` | `topSeconds` | 0.68: he is at the top, 0.48 s after the kick, when the ball passes |

For sounds or dust: when the feet of the kicker land is in the results. The players of the wall land at 0.88 of `wall_jump`.

## The ball

It flies by the rule of `getFlightPoint` in `ballMotion.ts`, with numbers of the kick clip:

```ts
const curveAmount = 4 * progress * (1 - progress); // progress: 0 to 1 in flightSeconds
x = mix(start.x, end.x, progress) + ballCurve[0] * curveAmount;
y = mix(start.y, end.y, progress) + ballCurve[1] * curveAmount;
z = mix(start.z, end.z, progress);
```

`start` is `freekick_ball`. `end` is:

- **goal**: `goalPoint` (x, height) on the goal line. From there it goes straight on until the net, to the middle of one of the three moving parts (`net_hit_*`);
- **missed**: `missedPoint` (x, height) on that line, past the post or over the bar. It touches nothing;
- **saved**: `ballTouchPlace` of the clip of the goalkeeper, plus the place of his group.

| Right-footed, the ball goes to the | Left-footed, the ball goes to the | |
| --- | --- | --- |
| left | right | over the wall, with a curl |
| center | center | over the wall |
| right | left | around the wall |

It never comes closer to a player of the wall than the table "Ball at the wall" says, in all directions and results and with both feet. **If a flight changes, change it in `freekick_layout.py` and run the check**: a lower or faster ball would go through a head.

## The wall

Only the clips and the places of the wall are new. Its players are **four copies of the node `goalkeeper` of `penalty-scene.glb`** (`SkeletonUtils.clone`, as in `Goalkeeper.tsx`) in the kit of the rival. He has 32 thousand triangles and is already loaded; the avatar has about 150 thousand. What to set for each copy:

- **Kit**: `gk_shirt`, `gk_shorts`, `gk_sock` and `gk_trim` are the colors of the rival's outfield players, not the ones of the goalkeeper.
- **Hands**: `gk_glove` gets the color of the **skin**. Then the gloves look like hands.
- **Person**: other colors for `skin`, `hair`, `hair_fade`, `brow` and `boot` in each one, so they are not four times the same man.
- **Number**: a texture of `createShirtNumberTexture` for the material `number`, with another number for each one.
- `frustumCulled = false`, a mixer of his own and a shadow that follows his `hips`.

All of them wear long sleeves and have the same short hair: that is how the goalkeeper is made.

Each node `freekick_wall_*` says in `userData` what he does:

| Node | `clip` | `delaySeconds` | Then |
| --- | --- | --- | --- |
| `freekick_wall_1` | `wall_jump` | 0.05 | `wall_look_back_left` |
| `freekick_wall_2` | `wall_jump` | 0 | `wall_look_back_left` |
| `freekick_wall_3` | `wall_flinch` | 0 | `wall_look_back_right` |
| `freekick_wall_4` | `wall_jump` | 0.1 | `wall_look_back_right` |

- Until then he plays `wall_stand`. Start it 0.7 s later in each one, so they do not breathe together.
- **His clip starts at `ballContactSeconds - kickSeconds + delaySeconds`** of the kick: 1.2 s, plus the delay. He crouches while the kicker swings his leg and leaves the grass after the kick.
- The check only knows these clips and delays at these places. With others two neighbours could touch each other, so run it again after a change.

## The goalkeeper

`freekick_keeper_wait` is the only new clip. The rest are the ones of `penalty-animations.glb`, and he stands at the same place:

| Moment | Clip |
| --- | --- |
| until the kick starts | `freekick_keeper_wait` |
| during the run-up | `keeper_wait`: the ready pose, where every dive starts |
| saved | `keeper_dive_left`, `keeper_jump_center` or `keeper_dive_right`: the one of the side of the ball, then `keeper_save_pose_left`, `keeper_save_pose` or `keeper_save_pose_right` |
| goal on a side | the dive to the side of the ball 0.2 s later than a save, then `keeper_beaten_left` or `keeper_beaten_right` |
| goal in the middle | the first 0.28 s of a dive to a random side, slower, and the same backwards: a step to the side and back. Then `keeper_beaten` |
| missed | the dive to the side of the ball, then `keeper_beaten_*` |

The times are in `penaltyKickTypes.ts`. While he waits, and during the step to the side, his group is turned to the ball (`getGoalkeeperTurnAngle` of `penaltyClips.ts`). In the first 0.3 s of a dive or of the jump it turns back to 0, because the clips meet the ball there.

The table "which clip of the penalty saves each kick" has the start and the place of each save.

## Suggested sequence

About 5 seconds, with the phases of the penalty:

| Seconds | |
| --- | --- |
| 0 | the kick starts. The goalkeeper goes to `keeper_wait` from 0.5 on |
| 1.2 | the wall starts its clips (plus the delays) |
| **1.4** | contact: the ball leaves |
| 1.7 | the goalkeeper dives or jumps (`ballContactSeconds + flightSeconds - ballTouchSeconds`); when it is a goal, at 1.9 on a side and at 1.65 in the middle |
| 1.88 | the ball passes the wall, which is at the top |
| **2.3** | the ball is in the gloves, in the goal or out |
| 2.4 | `freekick_watch` |
| 2.6 | the wall looks back (plus the delays) |
| 2.9 (jump: 3.1) | save pose or beaten |
| 3.4 | result: 1.1 s after the ball arrives, as `reaction` in the penalty |
| 5.0 | the end, with `result` 1.25 and `closing` 0.35. With the 1.6 of the penalty it ends at 5.35 |

## Crossfades

| From | To | Seconds |
| --- | --- | --- |
| `freekick_idle` | a right-footed kick | 0.2 |
| `freekick_idle_left_footed` | a left-footed kick | 0.2 |
| a kick | `freekick_watch` or `freekick_watch_left_footed` | 0.2 |
| `freekick_keeper_wait` | `keeper_wait` | 0.4: his feet are at the same places, only the body moves |
| `keeper_wait` | dive, jump, `keeper_beaten` | 0.12 |
| `wall_stand` | `wall_jump`, `wall_flinch` | 0.12 |
| `wall_jump`, `wall_flinch` | `wall_look_back_*` | 0: the first pose is the last one of the clip before |

## What the frontend has to do

1. Load the two new files only when a free kick opens, with the three it already uses. `fillClipUserData` is also needed for `freekick-animations.glb`; `userData` of the nodes of `freekick-scene.glb` arrives by itself.
2. Draw `freekick_pitch_near`.
3. Take the ball, the kicker and the cameras from `freekick_places`.
4. Add the four players of the wall.
5. Choose the clips by foot, build and direction, and start those of the wall and of the goalkeeper at the moments above.
6. Move the ball with `ballCurve` and the point of the result.

## Pictures

![Moments of the clips](freekick-animations.jpg)

Taken in the browser with `Avatar3dModel` and the files of the game. The red moments are the ones in which the ball is kicked. The left-footed kicker is seen from his left.

## Check

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 --python frontend/avatar-source/check_freekick.py
```

It loads the files that the game loads and measures every pose (60 per second) with the functions **and the limits** of `check_penalty_animations.py`, which are explained in `README-penalty-animations.md`. No limit is wider here, and this run applies no exceptions (it empties the list of known issues that `check_penalty_animations.py` keeps for the goalkeeper dives). The dives and the jump that the free kick reuses (`keeper_dive_*`, `keeper_jump_center`) are covered only by the penalty check. It prints the tables below and ends with an error when a value is out of its limits. It takes about ten minutes, nearly all of them for the kicker; with `-- goalkeeper wall` at the end of the command it leaves him out and takes 15 seconds.

What the penalty does not have, with limits of its own:

| Value | Limits | Why |
| --- | --- | --- |
| two neighbours of the wall | at least 0 mm | they never touch, waiting at any two moments of `wall_stand` or moving with their delays |
| ball to the wall | at least 50 mm | it never seems to touch a head |
| ball to the posts and the bar | at least 100 mm | a goal is a goal and a miss is a miss |
| ball at the net, from the middle of a moving part | at most 200 mm | the net moves where the ball is |
| wall, from one clip to the next | 15 mm | like the pose before a kick |
| goalkeeper seen over the waiting wall | at least 50 % of his height | |
| everything important on the screen | inside of it, and over 82 % of its height | the buttons are below |
| both files together | 600 kB | |

These are inside of the limits, but good to know:

- **Long hair**: it is up to 20.2 mm in the shirt when he looks up after the kick, and 16.6 mm in `idle`.
- **Sleeves of the kicker**: in the fat build they are 23.0 mm in the shirt, as in `idle_fat` (22.9 mm).
- **Players 3 and 4 of the wall**: they are 3.1 mm from each other for a moment, when number 3 lifts his hand.

### Results

**Skeletons**

| File | Root | Bones | Largest difference of the resting pose |
| --- | --- | --- | --- |
| avatar.glb | AvatarArmature | 39 | 0.000000 |
| penalty-scene.glb | GoalkeeperArmature | 39 | 0.000002 |
| penalty-animations.glb | AvatarArmature | 39 | 0.000000 |
| freekick-animations.glb | AvatarArmature | 39 | 0.000000 |

**Download (kB)**

| `freekick-scene.glb` | `freekick-animations.glb` | together | limit |
| --- | --- | --- | --- |
| 33 | 423 | 456 | 600 |

**Clips (36 in 0.42 MB)**

| Clip | Seconds | Tracks | Moments and places |
| --- | --- | --- | --- |
| `freekick_idle` | 3.5 | 19 | - |
| `freekick_idle_fat` | 3.5 | 23 | - |
| `freekick_idle_lean` | 3.5 | 23 | - |
| `freekick_idle_left_footed` | 3.5 | 19 | - |
| `freekick_idle_left_footed_fat` | 3.5 | 23 | - |
| `freekick_idle_left_footed_lean` | 3.5 | 23 | - |
| `freekick_keeper_wait` | 3.2 | 16 | - |
| `freekick_kick_center` | 2.4 | 16 | `ballContactSeconds` 1.4, `ballCurve` (0.15, 1.9), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.05, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (0.05, 1.7), `missedPoint` (0.3, 3.4) |
| `freekick_kick_center_fat` | 2.4 | 20 | `ballContactSeconds` 1.4, `ballCurve` (0.15, 1.9), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.05, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (0.05, 1.7), `missedPoint` (0.3, 3.4) |
| `freekick_kick_center_lean` | 2.4 | 20 | `ballContactSeconds` 1.4, `ballCurve` (0.15, 1.9), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.05, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (0.05, 1.7), `missedPoint` (0.3, 3.4) |
| `freekick_kick_left` | 2.4 | 16 | `ballContactSeconds` 1.4, `ballCurve` (0.55, 1.85), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.05, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (-2.5, 1.62), `missedPoint` (-4.6, 2.1) |
| `freekick_kick_left_fat` | 2.4 | 20 | `ballContactSeconds` 1.4, `ballCurve` (0.55, 1.85), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.05, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (-2.5, 1.62), `missedPoint` (-4.6, 2.1) |
| `freekick_kick_left_footed_center` | 2.4 | 16 | `ballContactSeconds` 1.4, `ballCurve` (-0.15, 1.9), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.25, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (-0.05, 1.7), `missedPoint` (-0.3, 3.4), `startPlace` (-2.3, 0, 0) |
| `freekick_kick_left_footed_center_fat` | 2.4 | 20 | `ballContactSeconds` 1.4, `ballCurve` (-0.15, 1.9), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.25, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (-0.05, 1.7), `missedPoint` (-0.3, 3.4), `startPlace` (-2.3, 0, 0) |
| `freekick_kick_left_footed_center_lean` | 2.4 | 20 | `ballContactSeconds` 1.4, `ballCurve` (-0.15, 1.9), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.25, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (-0.05, 1.7), `missedPoint` (-0.3, 3.4), `startPlace` (-2.3, 0, 0) |
| `freekick_kick_left_footed_left` | 2.4 | 16 | `ballContactSeconds` 1.4, `ballCurve` (-0.5, 0.9), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.25, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (-2.8, 1.35), `missedPoint` (-4.5, 1.7), `startPlace` (-2.3, 0, 0) |
| `freekick_kick_left_footed_left_fat` | 2.4 | 20 | `ballContactSeconds` 1.4, `ballCurve` (-0.5, 0.9), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.25, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (-2.8, 1.35), `missedPoint` (-4.5, 1.7), `startPlace` (-2.3, 0, 0) |
| `freekick_kick_left_footed_left_lean` | 2.4 | 20 | `ballContactSeconds` 1.4, `ballCurve` (-0.5, 0.9), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.25, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (-2.8, 1.35), `missedPoint` (-4.5, 1.7), `startPlace` (-2.3, 0, 0) |
| `freekick_kick_left_footed_right` | 2.4 | 16 | `ballContactSeconds` 1.4, `ballCurve` (-0.55, 1.85), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.25, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (2.5, 1.62), `missedPoint` (4.6, 2.1), `startPlace` (-2.3, 0, 0) |
| `freekick_kick_left_footed_right_fat` | 2.4 | 20 | `ballContactSeconds` 1.4, `ballCurve` (-0.55, 1.85), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.25, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (2.5, 1.62), `missedPoint` (4.6, 2.1), `startPlace` (-2.3, 0, 0) |
| `freekick_kick_left_footed_right_lean` | 2.4 | 20 | `ballContactSeconds` 1.4, `ballCurve` (-0.55, 1.85), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.25, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (2.5, 1.62), `missedPoint` (4.6, 2.1), `startPlace` (-2.3, 0, 0) |
| `freekick_kick_left_lean` | 2.4 | 20 | `ballContactSeconds` 1.4, `ballCurve` (0.55, 1.85), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.05, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (-2.5, 1.62), `missedPoint` (-4.6, 2.1) |
| `freekick_kick_right` | 2.4 | 16 | `ballContactSeconds` 1.4, `ballCurve` (0.5, 0.9), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.05, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (2.8, 1.35), `missedPoint` (4.5, 1.7) |
| `freekick_kick_right_fat` | 2.4 | 20 | `ballContactSeconds` 1.4, `ballCurve` (0.5, 0.9), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.05, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (2.8, 1.35), `missedPoint` (4.5, 1.7) |
| `freekick_kick_right_lean` | 2.4 | 20 | `ballContactSeconds` 1.4, `ballCurve` (0.5, 0.9), `ballPlace` (-1.15, 0.13, 2.95), `endPlace` (-1.05, 0, 3.37), `flightSeconds` 0.9, `goalPoint` (2.8, 1.35), `missedPoint` (4.5, 1.7) |
| `freekick_watch` | 3.5 | 18 | - |
| `freekick_watch_fat` | 3.5 | 22 | - |
| `freekick_watch_lean` | 3.5 | 22 | - |
| `freekick_watch_left_footed` | 3.5 | 18 | - |
| `freekick_watch_left_footed_fat` | 3.5 | 22 | - |
| `freekick_watch_left_footed_lean` | 3.5 | 22 | - |
| `wall_flinch` | 1.4 | 16 | `kickSeconds` 0.2 |
| `wall_jump` | 1.4 | 16 | `kickSeconds` 0.2, `topSeconds` 0.68 |
| `wall_look_back_left` | 0.8 | 16 | - |
| `wall_look_back_right` | 0.8 | 16 | - |
| `wall_stand` | 2.8 | 16 | - |

**Ball at the goal**

| Kick | Then | Crosses the line at (x, height) | Gap to the posts and the bar (mm) | Reaches the net at | From the middle of its moving part (mm) |
| --- | --- | --- | --- | --- | --- |
| `freekick_kick_left` | goal | (-2.5, 1.62) | 648 | (-2.90, 1.12) | 42 |
| `freekick_kick_left` | missed | (-4.6, 2.1) | 634 | - | - |
| `freekick_kick_center` | goal | (0.05, 1.7) | 570 | (0.00, 1.19) | 11 |
| `freekick_kick_center` | missed | (0.3, 3.4) | 686 | - | - |
| `freekick_kick_right` | goal | (2.8, 1.35) | 729 | (2.87, 1.15) | 69 |
| `freekick_kick_right` | missed | (4.5, 1.7) | 583 | - | - |
| `freekick_kick_left_footed_left` | goal | (-2.8, 1.35) | 729 | (-2.87, 1.15) | 69 |
| `freekick_kick_left_footed_left` | missed | (-4.5, 1.7) | 583 | - | - |
| `freekick_kick_left_footed_center` | goal | (-0.05, 1.7) | 570 | (0.00, 1.19) | 11 |
| `freekick_kick_left_footed_center` | missed | (-0.3, 3.4) | 686 | - | - |
| `freekick_kick_left_footed_right` | goal | (2.5, 1.62) | 648 | (2.90, 1.12) | 42 |
| `freekick_kick_left_footed_right` | missed | (4.6, 2.1) | 634 | - | - |

**Goalkeeper: which clip of the penalty saves each kick**

| Kick | Clip | Starts (s) | Catches the ball at | at (s) |
| --- | --- | --- | --- | --- |
| `freekick_kick_left` | `keeper_dive_left` | 1.70 | (-2.75, 1.15, -10.18) | 2.30 |
| `freekick_kick_center` | `keeper_jump_center` | 1.70 | (0, 1.3, -10.08) | 2.30 |
| `freekick_kick_right` | `keeper_dive_right` | 1.70 | (2.75, 1.15, -10.18) | 2.30 |
| `freekick_kick_left_footed_left` | `keeper_dive_left` | 1.70 | (-2.75, 1.15, -10.18) | 2.30 |
| `freekick_kick_left_footed_center` | `keeper_jump_center` | 1.70 | (0, 1.3, -10.08) | 2.30 |
| `freekick_kick_left_footed_right` | `keeper_dive_right` | 1.70 | (2.75, 1.15, -10.18) | 2.30 |

**Cameras: where things are on the screen (% of its height from the top)**

| Screen | Field of view | Kicker at the start | Ball | Wall, jumping | Goal | Height of the kicker (%) | of the goalkeeper (%) | Seen of the goalkeeper over the wall (%) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| phone, 390 x 844 | 33.0 | 48 to 73 | 58 to 61 | 25 to 40 | 18 to 31 | 24 | 9 | 57 |
| small phone, 360 x 640 | 33.0 | 48 to 73 | 58 to 61 | 25 to 40 | 18 to 31 | 24 | 9 | 57 |
| tablet, 768 x 1024 | 32.4 | 48 to 73 | 58 to 61 | 25 to 40 | 17 to 31 | 25 | 9 | 57 |
| computer, 1280 x 720 | 25.0 | 46 to 76 | 59 to 63 | 21 to 39 | 11 to 28 | 28 | 11 | 56 |
| phone on its side, 844 x 390 | 25.0 | 46 to 76 | 59 to 63 | 21 to 39 | 11 to 28 | 28 | 11 | 56 |

**Wall: places (in the axes of the frontend) and clips**

| Player | Place | From the ball (m) | Clip | Delay (s) | Then | Highest point (m) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | (-0.93, 0, -2.15) | 9.20 | `wall_jump` | 0.05 | `wall_look_back_left` | 2.15 |
| 2 | (-0.31, 0, -2.15) | 9.16 | `wall_jump` | 0 | `wall_look_back_left` | 2.15 |
| 3 | (0.31, 0, -2.15) | 9.16 | `wall_flinch` | 0 | `wall_look_back_right` | 1.90 |
| 4 | (0.93, 0, -2.15) | 9.20 | `wall_jump` | 0.1 | `wall_look_back_right` | 2.15 |

**Wall: smallest gap between two neighbours (mm)**

| Players | waiting, any two moments of `wall_stand` | from the kick on | seconds after the kick |
| --- | --- | --- | --- |
| 1 and 2 | 40.8 | 34.6 | 0.85 |
| 2 and 3 | 40.8 | > 60 | -0.20 |
| 3 and 4 | 40.8 | 3.1 | -0.03 |

**Wall: how far a bone jumps from clip to clip (mm)**

| From | To | Farthest bone |
| --- | --- | --- |
| `wall_stand` | `wall_jump` | 8.8 |
| `wall_stand` | `wall_flinch` | 8.8 |
| `wall_jump` | `wall_look_back_left` | 0.0 |
| `wall_jump` | `wall_look_back_right` | 0.0 |
| `wall_flinch` | `wall_look_back_left` | 0.0 |
| `wall_flinch` | `wall_look_back_right` | 0.0 |

**Ball at the wall**

| Kick | Then | Seconds after the kick | x (m) | Height (m) | Smallest gap (mm) | to player |
| --- | --- | --- | --- | --- | --- | --- |
| `freekick_kick_left` | goal | 0.46 | -0.72 | 2.74 | 513 | 1 |
| `freekick_kick_left` | saved | 0.48 | -0.92 | 2.52 | 252 | 1 |
| `freekick_kick_left` | missed | 0.46 | -1.79 | 2.98 | 1033 | 1 |
| `freekick_kick_center` | goal | 0.46 | 0.18 | 2.83 | 682 | 2 |
| `freekick_kick_center` | saved | 0.48 | 0.15 | 2.65 | 513 | 2 |
| `freekick_kick_center` | missed | 0.46 | 0.30 | 3.69 | 1514 | 2 |
| `freekick_kick_right` | goal | 0.46 | 1.93 | 1.65 | 623 | 4 |
| `freekick_kick_right` | saved | 0.48 | 1.96 | 1.57 | 629 | 4 |
| `freekick_kick_right` | missed | 0.46 | 2.79 | 1.83 | 1435 | 4 |
| `freekick_kick_left_footed_left` | goal | 0.46 | -1.93 | 1.65 | 609 | 1 |
| `freekick_kick_left_footed_left` | saved | 0.48 | -1.96 | 1.57 | 619 | 1 |
| `freekick_kick_left_footed_left` | missed | 0.46 | -2.79 | 1.83 | 1432 | 1 |
| `freekick_kick_left_footed_center` | goal | 0.46 | -0.18 | 2.83 | 565 | 2 |
| `freekick_kick_left_footed_center` | saved | 0.48 | -0.15 | 2.65 | 391 | 2 |
| `freekick_kick_left_footed_center` | missed | 0.46 | -0.30 | 3.69 | 1410 | 2 |
| `freekick_kick_left_footed_right` | goal | 0.46 | 0.72 | 2.74 | 564 | 4 |
| `freekick_kick_left_footed_right` | saved | 0.48 | 0.92 | 2.52 | 296 | 4 |
| `freekick_kick_left_footed_right` | missed | 0.46 | 1.79 | 2.98 | 1071 | 4 |

**Goalkeeper: from `freekick_keeper_wait` to `keeper_wait` (mm)**

| Feet |
| --- |
| 0.0 |

**Goalkeeper and wall: smallest clearances (mm)**

| Clip | arm to shirt | to shorts | to legs | to head | to other arm | boot to other boot | to other leg | to shorts | upper sleeve to shirt |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `freekick_keeper_wait` | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 35.8 |
| `wall_stand` | > 60 | > 60 | > 60 | > 60 | 13.6 | > 60 | > 60 | > 60 | 7.7 |
| `wall_jump` | > 60 | 4.9 | 8.3 | > 60 | 13.6 | > 60 | > 60 | > 60 | 7.7 |
| `wall_flinch` | > 60 | > 60 | > 60 | > 60 | 13.6 | > 60 | > 60 | > 60 | 7.4 |
| `wall_look_back_left` | > 60 | > 60 | > 60 | > 60 | 13.6 | > 60 | > 60 | > 60 | 7.7 |
| `wall_look_back_right` | > 60 | > 60 | > 60 | > 60 | 13.6 | > 60 | > 60 | > 60 | 7.7 |

**Goalkeeper and wall: feet, and height over the grass (mm)**

| Clip | toes drift | heel drifts | sole, lowest | standing, highest | boot, lowest | shirt | shorts | arms | head | arms longer, % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `freekick_keeper_wait` | 0.0 | 0.1 | 0.3 | 0.7 | 0.3 | > 60 | > 60 | > 60 | > 60 | 0.0 |
| `wall_stand` | 0.0 | 0.1 | 0.4 | 0.7 | 0.4 | > 60 | > 60 | > 60 | > 60 | 0.0 |
| `wall_jump` | 0.8 | 0.1 | 0.4 | 2.7 | 0.4 | > 60 | > 60 | > 60 | > 60 | 0.0 |
| `wall_flinch` | 0.0 | 0.1 | 0.4 | 0.7 | 0.4 | > 60 | > 60 | > 60 | > 60 | 0.0 |
| `wall_look_back_left` | 0.0 | 0.1 | 0.4 | 0.7 | 0.4 | > 60 | > 60 | > 60 | > 60 | 0.0 |
| `wall_look_back_right` | 0.0 | 0.1 | 0.4 | 0.7 | 0.4 | > 60 | > 60 | > 60 | > 60 | 0.0 |

**Kicker: smallest clearances (mm)**

| Clip | Build | arm to shirt | to shorts | to legs | to head | to sleeve | to other arm | boot to other boot | to other leg | to shorts |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `freekick_kick_left` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 53.6 | 56.4 |
| `freekick_kick_left` | medium | 59.9 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 47.8 | 48.6 |
| `freekick_kick_left` | fat | 15.0 | 38.8 | > 60 | > 60 | > 60 | > 60 | > 60 | 44.2 | 40.2 |
| `freekick_kick_center` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_kick_center` | medium | 59.9 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 59.3 | 55.4 |
| `freekick_kick_center` | fat | 15.0 | 38.8 | > 60 | > 60 | > 60 | > 60 | > 60 | 52.4 | 44.9 |
| `freekick_kick_right` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_kick_right` | medium | 59.9 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_kick_right` | fat | 15.0 | 38.8 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_idle` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_idle` | medium | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_idle` | fat | 14.8 | 38.1 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_watch` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_watch` | medium | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_watch` | fat | 14.8 | 43.7 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_kick_left_footed_left` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_kick_left_footed_left` | medium | 59.9 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_kick_left_footed_left` | fat | 15.3 | 37.6 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_kick_left_footed_center` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_kick_left_footed_center` | medium | 59.9 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 59.3 | > 60 |
| `freekick_kick_left_footed_center` | fat | 15.3 | 37.6 | > 60 | > 60 | > 60 | > 60 | > 60 | 52.4 | 50.1 |
| `freekick_kick_left_footed_right` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 53.6 | 57.5 |
| `freekick_kick_left_footed_right` | medium | 59.9 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | 47.8 | 50.8 |
| `freekick_kick_left_footed_right` | fat | 15.3 | 37.6 | > 60 | > 60 | > 60 | > 60 | > 60 | 44.2 | 44.6 |
| `freekick_idle_left_footed` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_idle_left_footed` | medium | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_idle_left_footed` | fat | 15.2 | 37.0 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_watch_left_footed` | lean | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_watch_left_footed` | medium | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |
| `freekick_watch_left_footed` | fat | 15.2 | 43.7 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 | > 60 |

**Kicker: feet and ball (mm)**

| Clip | Build | toes drift | heel drifts | sole, lowest | standing, highest | boot to ball | farthest boot to ball | one frame before | standing boot to ball |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `freekick_kick_left` | lean | 0.9 | 0.8 | 0.2 | 1.0 | 4.7 | 7.4 | > 60 | > 60 |
| `freekick_kick_left` | medium | 0.6 | 0.3 | 0.5 | 1.0 | 4.7 | 7.4 | > 60 | > 60 |
| `freekick_kick_left` | fat | 0.9 | 1.3 | 0.5 | 1.0 | 4.7 | 7.5 | > 60 | > 60 |
| `freekick_kick_center` | lean | 0.8 | 0.6 | 0.1 | 1.0 | 0.6 | 2.4 | > 60 | > 60 |
| `freekick_kick_center` | medium | 0.6 | 0.3 | 0.5 | 1.0 | 0.7 | 2.7 | > 60 | > 60 |
| `freekick_kick_center` | fat | 0.9 | 1.1 | 0.5 | 1.0 | 0.7 | 2.8 | > 60 | > 60 |
| `freekick_kick_right` | lean | 0.8 | 0.5 | 0.1 | 1.0 | 3.3 | 6.3 | > 60 | > 60 |
| `freekick_kick_right` | medium | 0.6 | 0.3 | 0.5 | 1.0 | 5.4 | 8.4 | > 60 | > 60 |
| `freekick_kick_right` | fat | 0.8 | 0.7 | 0.5 | 1.0 | 5.4 | 8.7 | > 60 | > 60 |
| `freekick_idle` | lean | 0.0 | 0.2 | 0.7 | 1.1 | - | - | - | - |
| `freekick_idle` | medium | 0.0 | 0.1 | 0.7 | 1.1 | - | - | - | - |
| `freekick_idle` | fat | 0.0 | 0.2 | 0.7 | 1.1 | - | - | - | - |
| `freekick_watch` | lean | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |
| `freekick_watch` | medium | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |
| `freekick_watch` | fat | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |
| `freekick_kick_left_footed_left` | lean | 0.8 | 0.5 | 0.1 | 1.0 | 3.3 | 6.3 | > 60 | > 60 |
| `freekick_kick_left_footed_left` | medium | 0.6 | 0.3 | 0.5 | 1.0 | 5.4 | 8.4 | > 60 | > 60 |
| `freekick_kick_left_footed_left` | fat | 0.8 | 0.7 | 0.5 | 1.0 | 5.4 | 8.7 | > 60 | > 60 |
| `freekick_kick_left_footed_center` | lean | 0.8 | 0.6 | 0.1 | 1.0 | 0.6 | 2.4 | > 60 | > 60 |
| `freekick_kick_left_footed_center` | medium | 0.6 | 0.3 | 0.5 | 1.0 | 0.7 | 2.7 | > 60 | > 60 |
| `freekick_kick_left_footed_center` | fat | 0.9 | 1.1 | 0.5 | 1.0 | 0.7 | 2.8 | > 60 | > 60 |
| `freekick_kick_left_footed_right` | lean | 0.9 | 0.8 | 0.2 | 1.0 | 4.7 | 7.4 | > 60 | > 60 |
| `freekick_kick_left_footed_right` | medium | 0.6 | 0.3 | 0.5 | 1.0 | 4.7 | 7.4 | > 60 | > 60 |
| `freekick_kick_left_footed_right` | fat | 0.9 | 1.3 | 0.5 | 1.0 | 4.7 | 7.5 | > 60 | > 60 |
| `freekick_idle_left_footed` | lean | 0.0 | 0.2 | 0.7 | 1.1 | - | - | - | - |
| `freekick_idle_left_footed` | medium | 0.0 | 0.1 | 0.7 | 1.1 | - | - | - | - |
| `freekick_idle_left_footed` | fat | 0.0 | 0.2 | 0.7 | 1.1 | - | - | - | - |
| `freekick_watch_left_footed` | lean | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |
| `freekick_watch_left_footed` | medium | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |
| `freekick_watch_left_footed` | fat | 0.0 | 0.1 | 0.5 | 1.3 | - | - | - | - |

**Kicker: how deep it is in the shirt, and in brackets the same in idle (mm)**

| Clip | Build | sleeve | long hair | dreads | braids | full beard | goatee | other hair |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `freekick_kick_left` | lean | 0 | 20.0 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_left` | medium | 0.8 (13.5) | 19.9 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_left` | fat | 23.0 (22.9) | 19.8 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_center` | lean | 0 | 20.0 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_center` | medium | 0.8 (13.5) | 19.9 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_center` | fat | 23.0 (22.9) | 19.7 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_right` | lean | 0 | 19.9 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_right` | medium | 0.8 (13.5) | 19.7 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_right` | fat | 23.0 (22.9) | 19.6 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `freekick_idle` | lean | 0 | 14.6 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `freekick_idle` | medium | 0.7 (13.5) | 14.4 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `freekick_idle` | fat | 23.0 (22.9) | 14.3 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `freekick_watch` | lean | 0 | 15.0 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `freekick_watch` | medium | 0.7 (13.5) | 14.8 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `freekick_watch` | fat | 23.0 (22.9) | 14.6 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_left_footed_left` | lean | 0 | 20.2 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_left_footed_left` | medium | 0.7 (13.5) | 20.1 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_left_footed_left` | fat | 23.0 (22.9) | 20.0 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_left_footed_center` | lean | 0 | 19.8 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_left_footed_center` | medium | 0.7 (13.5) | 19.7 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_left_footed_center` | fat | 23.0 (22.9) | 19.5 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_left_footed_right` | lean | 0 | 19.6 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_left_footed_right` | medium | 0.7 (13.5) | 19.4 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `freekick_kick_left_footed_right` | fat | 23.0 (22.9) | 19.3 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `freekick_idle_left_footed` | lean | 0 | 15.3 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `freekick_idle_left_footed` | medium | 0.7 (13.5) | 15.2 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `freekick_idle_left_footed` | fat | 23.0 (22.9) | 15.0 (16.3) | 0 | 0 | 0 | 0 | 0 |
| `freekick_watch_left_footed` | lean | 0 | 15.1 (16.6) | 0 | 0 | 0 | 0 | 0 |
| `freekick_watch_left_footed` | medium | 0.7 (13.5) | 14.9 (16.5) | 0 | 0 | 0 | 0 | 0 |
| `freekick_watch_left_footed` | fat | 23.0 (22.9) | 14.7 (16.3) | 0 | 0 | 0 | 0 | 0 |

**Kicker: how far he jumps from clip to clip, and how far he is from where he has to be (mm)**

| Clip | Build | hips, after `freekick_idle` | feet, after `freekick_idle` | hips off the start | hips, before watching | feet, before watching | hips off `endPlace` | off the mirrored kick |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `freekick_kick_left` | lean | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `freekick_kick_left` | medium | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `freekick_kick_left` | fat | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `freekick_kick_center` | lean | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `freekick_kick_center` | medium | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `freekick_kick_center` | fat | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `freekick_kick_right` | lean | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `freekick_kick_right` | medium | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `freekick_kick_right` | fat | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | - |
| `freekick_kick_left_footed_left` | lean | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `freekick_kick_left_footed_left` | medium | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `freekick_kick_left_footed_left` | fat | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `freekick_kick_left_footed_center` | lean | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `freekick_kick_left_footed_center` | medium | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `freekick_kick_left_footed_center` | fat | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `freekick_kick_left_footed_right` | lean | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `freekick_kick_left_footed_right` | medium | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| `freekick_kick_left_footed_right` | fat | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |

**When the feet land (seconds)**

| Clip | left foot | right foot |
| --- | --- | --- |
| `freekick_kick_left` | 0.32, 0.77, 1.25, 2.20 | 0.55, 1.00, 1.88 |
| `freekick_kick_center` | 0.32, 0.77, 1.25, 2.20 | 0.55, 1.00, 1.88 |
| `freekick_kick_right` | 0.32, 0.77, 1.25, 2.20 | 0.55, 1.00, 1.90 |
| `freekick_kick_left_footed_left` | 0.55, 1.00, 1.90 | 0.32, 0.77, 1.25, 2.20 |
| `freekick_kick_left_footed_center` | 0.55, 1.00, 1.88 | 0.32, 0.77, 1.25, 2.20 |
| `freekick_kick_left_footed_right` | 0.55, 1.00, 1.88 | 0.32, 0.77, 1.25, 2.20 |
| `wall_jump` | 0.88 | 0.88 |
