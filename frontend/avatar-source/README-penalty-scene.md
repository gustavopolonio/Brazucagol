# Penalty scene assets

`public/penalty/penalty-scene.glb`: goal with a moving net, ball, pitch, stadium and goalkeeper. It is separate from `avatar.glb`.

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python frontend/avatar-source/build_penalty_scene.py
```

The script rebuilds everything and writes only `penalty-scene.blend` and the GLB. It reads `avatar.blend` (the goalkeeper is made from the avatar) and never saves it. After a change of the avatar's body, run it again. Do not edit `penalty-scene.blend` by hand: the next run replaces it.

### Before committing a .blend

This repository is public, and Blender writes folders of the computer into every `.blend`: the ones in use, and also the ends of old ones that stay in the file behind a shorter text. `clean_blend_paths.py` takes them out of the saved bytes.

1. `penalty-scene.blend`: build it with the script above. It cleans the file as its last step before the export and stops with an error when something is left. The pictures are packed inside the file.
2. `avatar.blend`: it is saved by hand, so clean it by hand after every save (close it in Blender first):

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 --python frontend/avatar-source/clean_blend_paths.py -- frontend/avatar-source/avatar.blend
```

3. Before the commit, check both. This changes nothing and exits with 1 when it finds something:

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 --python frontend/avatar-source/clean_blend_paths.py -- --check frontend/avatar-source/avatar.blend frontend/avatar-source/penalty-scene.blend
```

It finds anything behind the end of a text, texts that are an absolute path, and pieces of paths anywhere in the file (system folders, temporary folders, the user name and the folder names of the computer it runs on). It replaces them with zeros of the same length. It cannot know a personal name that is not part of a path, such as a name typed into an object.

Saving a file again in Blender, even without changes, brings the paths back.

## Loading

- Meshopt compression (`EXT_meshopt_compression`): drei's `useGLTF` decodes it.
- Units and axes are the ones of `components/penalty/penaltyField.ts`: ball spot at the origin, goal towards -Z, +X is the kicker's right.
- Every mesh has vertex colors (shading) that multiply the material color. A replaced material needs `vertexColors: true`.
- There are no shadows on the grass in the file: the frontend draws them.

## Parts

| Node | Origin | Meshes (material) |
| --- | --- | --- |
| `goal` | middle of the goal line (0, 0, -11) | `GoalFrame` (`goal_frame`), `GoalBackFrame` (`goal_back_frame`), `GoalNet` (`goal_net`) |
| `ball` | center of the ball (0, 0.13, 0): move and turn this node | `Ball` (`ball`) |
| `pitch` | ball spot | `PitchGrass` (`grass`), `PitchLines` (`pitch_line`) |
| `stadium` | foot of the boards (0, 0, -15.5) | `AdBoards` (`ad_board`), `Stand` (`stand`), `Crowd` (`crowd`) |
| `goalkeeper` | between his feet (0, 0, -10.6): move this node | `GoalkeeperArmature` with his meshes |

Sizes: goal 7.32 x 2.44 inside the posts, posts 0.12 thick. The net is 1.5 deep at the top and 1.8 at the grass.

## What the frontend must set

**Unlit materials.** `goal_net`, `grass`, `pitch_line`, `ad_board`, `stand` and `crowd` arrive as `MeshBasicMaterial` with their final colors. Set `toneMapped = false` on them, and `depthWrite = false` on `goal_net`.

**Kit of the goalkeeper** (`material.color`; the file has a yellow default):

| Material | Part | Default |
| --- | --- | --- |
| `gk_shirt` | shirt and long sleeves | `#f2b705` |
| `gk_shorts` | shorts | `#1d1f26` |
| `gk_sock` | socks | `#f2b705` |
| `gk_glove` | gloves (the strap and the palm are darker by vertex color) | `#f4f6f8` |
| `gk_trim` | collar, trim of the shorts, bands of the socks | `#1d1f26` |
| `number` | number on chest, back and shorts | `#1d1f26` |

`number` has a white "1" as its picture; `createShirtNumberTexture` can replace it. The other materials (`skin`, `hair`, `hair_fade`, `brow`, `iris`, `eye_white`, `pupil`, `mouth`, `boot`, `boot_accent`, `boot_lace`, `boot_sole`) have the avatar's names and a neutral default.

**Slots.** His meshes have the avatar's `slot` and `option` custom properties, with one option each: `body:base`, `shirt:untucked`, `socks:knee`, `boots:boot_01`, `eyes:eye_01`, `eyebrows:eyebrow_01`, `nose:nose_01`, `ears:ear_01`, `mouth:mouth_01`, `hair:hair_buzz`. To load him through `Avatar3dModel`, use those ids in the config and add the `gk_*` names to its color map (unknown names become white). Use the low quality: his hair has no texture coordinates for the strands.

**Net.** `GoalNet` has three morph targets, 0 = resting and 1 = the deepest point (0.55 back): `net_hit_left`, `net_hit_center`, `net_hit_right`. Left and right are the kicker's. They are centered where the balls of `penaltyKickTypes.ts` reach the net: (-2.88, 1.08), (0, 1.20), (2.88, 1.08). Suggested influence, with `t` in seconds since the ball touched the net: `(1 - exp(-22 * t)) * exp(-3.2 * t)`. If those targets move, change `NET_HITS` in the script.

## What #106 needs

- The skeleton of the goalkeeper has the 39 bones of `avatar.glb`, with the same names, parents and resting pose. Clips made for the avatar play on him without retargeting: give the clip to a mixer whose root is `goalkeeper`.
- The file has no clips. He rests in the A-pose of the avatar, so he needs at least `idle` until `keeper_wait` exists.
- The gloves follow the hand and finger bones. They are about 1.4 times the size of the hand: leave room for them in poses where the hands touch.
- He has no morph targets (no builds, cheeks or `celebrating`).
