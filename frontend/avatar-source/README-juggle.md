# Juggling animation (embaixadinhas)

`public/avatar/juggle-animations.glb` (105 kB): the skeleton of the avatar, the ball of the penalty (node `juggle_ball`) and three clips. It has no player: that one is `avatar.glb`, which was not changed. It is a separate file, like the clips of the penalty, so only who shows the juggling downloads it.

```
/Applications/Blender.app/Contents/MacOS/Blender -b frontend/avatar-source/avatar.blend --python-exit-code 1 --python frontend/avatar-source/build_juggle_animation.py
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 --python frontend/avatar-source/check_juggle_animation.py
```

The first one writes only the GLB (a minute and a half). The second one measures it on `avatar.glb` and fails when a foot slides, or when the ball misses the boot or goes through something (about three minutes). Run both after a change of the skeleton, of the builds in `Avatar3dModel.tsx` or of `build_penalty_animations.py`.

## Clips

| Clip | Build | Seconds |
| --- | --- | --- |
| `juggle` | medium | 3.6, loop |
| `juggle_lean` | lean | 3.6, loop |
| `juggle_fat` | fat | 3.6, loop |

Each build needs its own clip: the legs are other ones, and so are the heights at which the ball meets them. 60 keys per second; the last pose is the first one.

The touches are at the same moments in the three. They are in the `extras` of each clip (`touchSeconds`, `touchParts`), for sounds or a counter:

| Second | 0 | 0.6 | 1.2 | 1.95 | 2.4167 | 3.0 |
| --- | --- | --- | --- | --- | --- | --- |
| Touches with | right foot | left foot | right foot (higher) | left thigh | right thigh | left foot |

## The ball

It is in the clip: two tracks move and turn the node `juggle_ball`, in the space of the group of the player. Nothing has to be computed, but the mixer has to find the node. Put it next to the avatar and make the group of both the root of the mixer:

```ts
const file = useGLTF("/avatar/juggle-animations.glb", USES_DRACO);
// <group ref={groupRef}><Avatar3dModel animation={null} ... /></group>
groupRef.current.add(file.scene.getObjectByName("juggle_ball").clone());
const mixer = new THREE.AnimationMixer(groupRef.current);
mixer.clipAction(file.animations.find((clip) => clip.name === clipName)).play();
```

- `animation={null}`: otherwise `idle` moves the same bones.
- `frustumCulled = false` on the meshes of the player, as in the penalty.
- For a video, `mixer.setTime(frame / framesPerSecond)` gives exactly the same picture every time. At 30 or 60 pictures per second a loop is 108 or 216 of them.
- The player does not leave his place. The ball goes up to 0.77 m in front of him and 1.56 m high (its far side), so the framing of `idle` fits. The arms reach farther to the sides than in `idle`.
- A shadow for the ball follows its `x` and `z` on the grass, as in `Ball.tsx` of the penalty.
- Seen from the front the ball covers his mouth for a moment (at 1.6 s). From 25 to 35 degrees to his right it does not hide the face.
