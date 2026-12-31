import * as THREE from "three";

import type { Avatar3dQuality } from "@/stores/avatar3dQualityStore";

import type { Avatar3dKit } from "./avatar3dConfig";
import { FRONT_U, getDiagonalCoordinate } from "./avatar3dTextures";

type SurfaceDetail = "fabric" | "knit" | "skin" | "hairLock" | "shavedHair" | "eyebrow" | "beard" | "stubble";

type Avatar3dSurface = {
  roughness: number;
  // How strong the shine is (1 = like plastic or varnish).
  specularIntensity?: number;
  // Thin glossy layer on top (wet eyes, varnished boots).
  clearcoat?: number;
  clearcoatRoughness?: number;
  // Soft glow at grazing angles (cloth fuzz, light bleeding through skin).
  sheen?: number;
  sheenColor?: string;
  sheenRoughness?: number;
  detail?: SurfaceDetail;
};

const DEFAULT_SURFACE: Avatar3dSurface = { roughness: 0.7 };
const FABRIC_SURFACE: Avatar3dSurface = { roughness: 0.62, sheen: 0.35, sheenColor: "#ffffff", sheenRoughness: 0.45, detail: "fabric" };
const SOCK_SURFACE: Avatar3dSurface = { roughness: 0.95, sheen: 0.25, sheenColor: "#ffffff", sheenRoughness: 0.6, detail: "knit" };

// Keys are the material names of the model (avatar-source/build_avatar.py).
const AVATAR_3D_SURFACES: Record<string, Avatar3dSurface> = {
  skin: { roughness: 0.54, clearcoat: 0.06, clearcoatRoughness: 0.4, sheen: 0.4, sheenColor: "#ff8f6b", sheenRoughness: 0.5, detail: "skin" },
  eye_white: { roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.15 },
  // The catchlights are drawn by the model, so the lamps only leave a soft glow here.
  iris: { roughness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.4 },
  pupil: { roughness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.4 },
  mouth: { roughness: 0.35 },
  hair: { roughness: 0.58, specularIntensity: 0.55, detail: "hairLock" },
  brow: { roughness: 0.75, detail: "eyebrow" },
  beard: { roughness: 0.68, specularIntensity: 0.5, detail: "beard" },
  hair_fade: { roughness: 1, specularIntensity: 0.3, detail: "shavedHair" },
  beard_fade: { roughness: 1, specularIntensity: 0.3, detail: "stubble" },
  boot: { roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.18 },
  boot_accent: { roughness: 0.36, clearcoat: 0.4, clearcoatRoughness: 0.2 },
  boot_sole: { roughness: 0.45 },
  boot_lace: { roughness: 0.8 },
  guard: { roughness: 0.4 },
  crest: { roughness: 0.4 },
  crest_detail: { roughness: 0.4 },
  number: { roughness: 0.5 },
  armband: { roughness: 0.55, detail: "fabric" },
  shirt: FABRIC_SURFACE,
  shirt_trim: FABRIC_SURFACE,
  shorts: FABRIC_SURFACE,
  shorts_trim: FABRIC_SURFACE,
  sock: SOCK_SURFACE,
  sock_band: SOCK_SURFACE,
};

// Shaved hair and stubble: the vertex color alpha fades them into the skin.
const FADED_MATERIALS = new Set(["hair_fade", "beard_fade"]);

type DetailCode = {
  // GLSL that sets "detailPattern" (-1 to 1) from the resting position or the hair coordinates.
  pattern: string;
  // Relief in meters.
  depth: number;
  // Steepest slope of the relief. Folds squeeze the pattern (armpits, elbows) and would turn it into bright and dark dots.
  steepestSlope: number;
  // How much the grooves are darkened (0 to 1).
  shade: number;
  // The grooves show the skin underneath instead of getting darker.
  isSeeThrough?: boolean;
  // The film disappears where it is seen from its edge: past the outline of the face there is no skin behind it, only a gray haze.
  isClearAtOutline?: boolean;
};

// The beard is combed sideways above this height (MOUSTACHE_LOW in avatar-source/build_avatar.py, on the lowered head).
const UPPER_LIP_HEIGHT = 1.561;

// The resting position is used, so the pattern sticks to the body while it moves. preview_look.py draws the same patterns.
const DETAIL_CODES: Record<SurfaceDetail, DetailCode> = {
  fabric: {
    pattern: `
      // Fine threads for close views and a wider weave that is still visible at the size of the profile.
      vec3 threads = vRestPosition * 1500.0;
      vec3 weave = vRestPosition * 570.0;
      detailPattern = 0.35 * visibleDetail(threads) * sin(threads.y) * (sin(threads.x) + sin(threads.z)) * 0.5
        + 0.65 * visibleDetail(weave) * sin(weave.y) * (sin(weave.x) + sin(weave.z)) * 0.5;`,
    depth: 0.00022,
    steepestSlope: 0.22,
    shade: 0.13,
  },
  knit: {
    pattern: `
      vec3 phase = vec3(atan(vRestPosition.x, vRestPosition.z) * 30.0, 0.0, 0.0);
      detailPattern = visibleDetail(phase) * sin(phase.x);`,
    depth: 0.0006,
    steepestSlope: 1.5,
    shade: 0.24,
  },
  skin: {
    pattern: `
      vec3 phase = vRestPosition * 1700.0;
      detailPattern = visibleDetail(phase) * sin(phase.x + 2.1 * sin(phase.y * 0.61)) * sin(phase.y + 1.7 * sin(phase.x * 0.73)) * sin(phase.z + phase.x * 0.4);`,
    depth: 0.00002,
    steepestSlope: 0.1,
    shade: 0.02,
  },
  hairLock: {
    pattern: `
      // Thick and thin strands of different widths that cross each other a little: even lines would look like corduroy.
      vec3 thick = vec3(vUv.x * 23.0 + 1.3 * sin(vUv.y * 7.0 + vUv.x * 5.0), 0.0, 0.0);
      vec3 thin = vec3(vUv.x * 53.0 - 1.7 * sin(vUv.y * 5.0 + 1.0), 0.0, 0.0);
      detailPattern = 0.6 * visibleDetail(thick) * sin(thick.x) + 0.4 * visibleDetail(thin) * sin(thin.x);`,
    depth: 0.0005,
    steepestSlope: 1.0,
    shade: 0.36,
  },
  shavedHair: {
    pattern: `
      // Tiny dots without order.
      vec3 grain = vRestPosition * 520.0;
      vec3 seed = fract(floor(grain) * vec3(0.1031, 0.1030, 0.0973));
      seed += dot(seed, seed.yxz + 33.33);
      detailPattern = visibleDetail(grain * 2.5) * (2.0 * fract((seed.x + seed.y) * seed.z) - 1.0);`,
    depth: 0,
    steepestSlope: 1,
    shade: 0.7,
    isSeeThrough: true,
  },
  eyebrow: {
    pattern: `
      vec3 phase = vec3(vUv.x * 62.8 + 1.2 * sin(vUv.y * 9.0), 0.0, 0.0);
      detailPattern = visibleDetail(phase) * sin(phase.x);`,
    depth: 0.00025,
    steepestSlope: 1.5,
    shade: 0.38,
  },
  beard: {
    pattern: `
      // Thick and thin hairs that fall along the face and lie sideways on the upper lip. x: across the hairs, y: along them.
      vec2 strand = vec2(atan(vRestPosition.x, vRestPosition.z + 0.012) * 0.145, vRestPosition.y);
      if (vRestPosition.y > UPPER_LIP_HEIGHT && abs(vRestPosition.x) < 0.072 && vRestPosition.z > 0.1) {
        strand = vec2(vRestPosition.y + 0.45 * abs(vRestPosition.x), vRestPosition.x);
      }
      vec3 thick = vec3(strand.x * 2600.0 + 1.5 * sin(strand.y * 150.0 + strand.x * 90.0), 0.0, 0.0);
      vec3 thin = vec3(strand.x * 5300.0 - 1.9 * sin(strand.y * 270.0 - strand.x * 140.0 + 1.0), 0.0, 0.0);
      detailPattern = 0.6 * visibleDetail(thick) * sin(thick.x) + 0.4 * visibleDetail(thin) * sin(thin.x);`.replace("UPPER_LIP_HEIGHT", UPPER_LIP_HEIGHT.toFixed(4)),
    depth: 0.0005,
    steepestSlope: 1.0,
    shade: 0.45,
  },
  stubble: {
    pattern: `
      // Tiny hairs without order, a little longer than wide: the size of the dots of the shaved hair.
      vec3 hairs = vec3(atan(vRestPosition.x, vRestPosition.z + 0.012) * 100.0, vRestPosition.y * 370.0, 0.0);
      float visibleHairs = visibleDetail(hairs * 2.5);
      hairs.x += 0.6 * sin(hairs.y * 0.37);
      hairs.y += 9.0 * randomValue(vec2(floor(hairs.x), 7.0));
      vec2 fromMiddle = abs(fract(hairs.xy) - 0.5);
      float hair = smoothstep(0.5, 0.2, fromMiddle.x) * smoothstep(0.5, 0.3, fromMiddle.y);
      detailPattern = visibleHairs * hair * (2.0 * randomValue(floor(hairs.xy)) - 1.0);`,
    depth: 0,
    steepestSlope: 1,
    shade: 0.7,
    isSeeThrough: true,
    isClearAtOutline: true,
  },
};

// The ribs of the socks go around the leg. The long sock bends with the knee, so it is stored in the space of the whole
// body: there the middle of each leg is this far from the middle of the body (LEG_X in avatar-source/build_avatar.py).
const LEG_DISTANCE = 0.098;
const REST_POSITION_CODE: Partial<Record<SurfaceDetail, string>> = {
  knit: `
    #ifdef USE_SKINNING
      vRestPosition.x -= sign(vRestPosition.x) * ${LEG_DISTANCE.toFixed(4)};
    #endif`,
};

const DETAILS_WITH_COORDINATES = new Set<SurfaceDetail>(["hairLock", "eyebrow"]);

// Fades a pattern out before it becomes smaller than a pixel (it would flicker). "phase" is in radians.
const VISIBLE_DETAIL_CODE = `
  float visibleDetail(vec3 phase) {
    vec3 phaseStep = fwidth(phase);
    return 1.0 - smoothstep(1.2, 2.7, max(phaseStep.x, max(phaseStep.y, phaseStep.z)));
  }
  float randomValue(vec2 cell) {
    vec3 seed = fract(vec3(cell.xyx) * 0.1031);
    seed += dot(seed, seed.yzx + 33.33);
    return fract((seed.x + seed.y) * seed.z);
  }`;

/** Hair lines, ribs and weave computed in the shader: always sharp and no texture to download. */
function addSurfaceDetail(material: THREE.MeshPhysicalMaterial, detail: SurfaceDetail) {
  const { pattern, depth, steepestSlope, shade, isSeeThrough, isClearAtOutline } = DETAIL_CODES[detail];
  if (DETAILS_WITH_COORDINATES.has(detail)) material.defines = { ...material.defines, USE_UV: "" };
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRestPosition;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvRestPosition = position;${REST_POSITION_CODE[detail] ?? ""}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vRestPosition;${VISIBLE_DETAIL_CODE}`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float detailPattern;
        {
          ${pattern}
        }
        ${isSeeThrough
    ? `diffuseColor.a *= 1.0 - ${shade.toFixed(3)} * (0.5 - 0.5 * detailPattern) * min(1.0, 4.0 - 4.0 * diffuseColor.a);`
    : `diffuseColor.rgb *= 1.0 - ${shade.toFixed(3)} * (0.5 - 0.5 * detailPattern);`}
        ${isClearAtOutline ? "diffuseColor.a *= smoothstep(0.03, 0.17, abs(dot(normalize(vNormal), normalize(vViewPosition))));" : ""}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        {
          float detailHeight = detailPattern * ${depth.toFixed(6)};
          vec3 surfaceX = dFdx(-vViewPosition);
          vec3 surfaceY = dFdy(-vViewPosition);
          vec3 tangentX = cross(surfaceY, normal);
          vec3 tangentY = cross(normal, surfaceX);
          float determinant = dot(surfaceX, tangentX) * faceDirection;
          vec3 gradient = sign(determinant) * (dFdx(detailHeight) * tangentX + dFdy(detailHeight) * tangentY);
          vec3 slope = gradient / max(abs(determinant), 1e-12);
          normal = normalize(normal - slope * min(1.0, ${steepestSlope.toFixed(2)} / max(length(slope), 1e-6)));
          // Cloth crushed in a fold can end up with a normal that looks away from the camera: a black or shining spot.
          vec3 viewDirection = normalize(vViewPosition);
          normal = normalize(normal + viewDirection * max(0.0, 0.08 - dot(normal, viewDirection)));
        }`,
      )
      .replace(
        "#include <lights_physical_fragment>",
        `#include <lights_physical_fragment>
        #ifdef USE_SHEEN
        {
          // Cloth crushed in a fold (under the sleeve) has no fuzz to glow: there it would shine like white dots.
          float squeeze = length(fwidth(vRestPosition)) / max(length(fwidth(vViewPosition)), 1e-9);
          material.sheenColor *= 1.0 - smoothstep(1.3, 2.0, squeeze);
          // The baked soft shadow marks the hollows (armpits, under the collar): no fuzz glow there either.
          #ifdef USE_COLOR
            material.sheenColor *= smoothstep(0.55, 0.9, max(vColor.r, max(vColor.g, vColor.b)));
          #endif
        }
        #endif`,
      );
  };
  material.customProgramCacheKey = () => `avatar-detail-${detail}`;
}

// The lips are the skin color times a baked tint, which disappears on dark skin. There a rosy light is added on top.
const LIP_ROSE = new THREE.Color("#c4625a");
const STRONGEST_LIP_GLOW = 0.3;
// The dark inside of the hair, between the locks: a shine there looks like plastic.
const HAIR_INSIDE_PREFIX = "HairCap";
// Tiny hairs that are lit like the scalp under them: a strong shine would turn them into gray specks.
const SHORT_HAIR_PREFIX = "HairCascao";
const SHORT_HAIR_SPECULAR = 0.12;
const LIP_MESH_PREFIX = "MouthLips";

/** Has to run after the color of the skin changes. */
export function updateLipColor(material: Avatar3dMaterial) {
  const lipGlow = material.userData.lipGlow as THREE.Color | undefined;
  if (!lipGlow) return;
  const { r: red, g: green, b: blue } = material.color;
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  lipGlow.copy(LIP_ROSE).multiplyScalar(STRONGEST_LIP_GLOW * (1 - THREE.MathUtils.smoothstep(luminance, 0.03, 0.3)));
}

function addLipGlow(material: Avatar3dMaterial) {
  const lipGlow = new THREE.Color(0, 0, 0);
  material.userData.lipGlow = lipGlow;
  const compileSurface = material.onBeforeCompile.bind(material);
  const surfaceKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compileSurface(shader, renderer);
    shader.uniforms.lipGlow = { value: lipGlow };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 lipGlow;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        // The baked tint is redder than the skin around the mouth: that is where the lips are.
        diffuseColor.rgb += lipGlow * vColor.r * smoothstep(0.10, 0.28, vColor.r - vColor.g);`,
      );
  };
  material.customProgramCacheKey = () => `${surfaceKey}-lips`;
}

// Hands in front of the face would leave the eyes in the dark, and brown ones would look black.
const EYE_MATERIALS = new Set(["eye_white", "iris", "pupil"]);
const SHADOW_OF_THE_KEY_LIGHT = /getShadow\( directionalShadowMap\[ i \][^;]*\)(?= : 1\.0;)/;

// Behind the hands the eyes keep their color, but nothing of the lamp shines on them: a grey veil over a dark iris.
const HIDE_THE_LAMP = `#include <lights_fragment_end>
  reflectedLight.directSpecular *= 1.0 - shadowRelief;
  clearcoatSpecularDirect *= 1.0 - shadowRelief;`;

/** material.userData.shadowRelief.value: 0 = light and shadow fall on it as usual, 1 = it is lit without shadow and without glare. */
function addShadowRelief(material: Avatar3dMaterial) {
  const shadowRelief = { value: 0 };
  material.userData.shadowRelief = shadowRelief;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.shadowRelief = shadowRelief;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float shadowRelief;")
      .replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin.replace(SHADOW_OF_THE_KEY_LIGHT, "mix($&, 1.0, shadowRelief)"))
      .replace("#include <lights_fragment_end>", HIDE_THE_LAMP);
  };
  material.customProgramCacheKey = () => "avatar-shadow-relief";
}

// The front and the back of the shirt with the shoulders, without the loose sleeves.
const SHIRT_BODY_PREFIX = "Torso";
// Resting position in meters: middle of the crest, and the size of the square it fits in.
const CREST_PLACES: Record<Avatar3dKit["shirt"]["crestPosition"], { center: THREE.Vector2; size: number }> = {
  leftChest: { center: new THREE.Vector2(0.07, 1.322), size: 0.072 },
  center: { center: new THREE.Vector2(0, 1.222), size: 0.13 },
};
// V where the line under the arms starts.
const SIDE_LINE_TOP = 0.29;
// V where the diagonal stripes begin to disappear, and where nothing is left of them.
const FADE_START = 0.5;
const FADE_END = 0.8;

type ShirtPrintUniforms = {
  crestMap: { value: THREE.Texture | null };
  crestCenter: { value: THREE.Vector2 };
  crestSize: { value: THREE.Vector2 };
  sleeveColor: { value: THREE.Color };
  backColor: { value: THREE.Color };
  sideColor: { value: THREE.Color };
  fadeColor: { value: THREE.Color };
  // getDiagonalCoordinate
  diagonalCoordinate: { value: THREE.Vector3 };
  crestColor: { value: THREE.Color };
  // Half of the width of the lines under the arms, as a part of the turn around the body
  sideHalfWidth: { value: number };
  // 1 = drawn, 0 = not
  crestAmount: { value: number };
  backAmount: { value: number };
  sideAmount: { value: number };
  fadeAmount: { value: number };
  diagonalAmount: { value: number };
  // 1 = the whole crest in crestColor
  crestColorAmount: { value: number };
};

/**
 * What the texture of the cloth cannot do alone: the diagonal patterns, the shoulders in the color of the sleeves, a plain back, the lines under the
 * arms and the crest. It follows the folds, the builds and the animations.
 */
function addShirtPrint(material: Avatar3dMaterial) {
  const uniforms: ShirtPrintUniforms = {
    crestMap: { value: null },
    crestCenter: { value: new THREE.Vector2() },
    crestSize: { value: new THREE.Vector2(1, 1) },
    sleeveColor: { value: new THREE.Color() },
    backColor: { value: new THREE.Color() },
    sideColor: { value: new THREE.Color() },
    fadeColor: { value: new THREE.Color() },
    diagonalCoordinate: { value: new THREE.Vector3() },
    crestColor: { value: new THREE.Color() },
    sideHalfWidth: { value: 0 },
    crestAmount: { value: 0 },
    backAmount: { value: 0 },
    sideAmount: { value: 0 },
    fadeAmount: { value: 0 },
    diagonalAmount: { value: 0 },
    crestColorAmount: { value: 0 },
  };
  material.userData.shirtPrint = uniforms;
  material.defines = { ...material.defines, USE_UV: "" };
  const compileSurface = material.onBeforeCompile.bind(material);
  const surfaceKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compileSurface(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPrintPosition;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPrintPosition = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vPrintPosition;
        uniform sampler2D crestMap;
        uniform vec2 crestCenter;
        uniform vec2 crestSize;
        uniform vec3 sleeveColor;
        uniform vec3 backColor;
        uniform vec3 sideColor;
        uniform vec3 fadeColor;
        uniform vec3 diagonalCoordinate;
        uniform vec3 crestColor;
        uniform float sideHalfWidth;
        uniform float crestAmount;
        uniform float backAmount;
        uniform float sideAmount;
        uniform float fadeAmount;
        uniform float diagonalAmount;
        uniform float crestColorAmount;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        {
          // 0 in the middle of the chest, 0.25 under the arms, 0.5 in the middle of the back.
          float turn = abs(fract(vUv.x - ${FRONT_U.toFixed(6)} + 0.5) - 0.5);
          float softness = max(fwidth(turn), 1e-5);
          float backSide = smoothstep(0.25 - softness, 0.25 + softness, turn);
          #ifdef USE_MAP
            if (diagonalAmount > 0.0) {
              // The back looks like the front to who is behind the player.
              float fromFront = dot(vec3(vPrintPosition.xy, 1.0), diagonalCoordinate);
              float fromBack = dot(vec3(-vPrintPosition.x, vPrintPosition.y, 1.0), diagonalCoordinate);
              diffuseColor.rgb = mix(texture2D(map, vec2(0.5, fromFront)).rgb, texture2D(map, vec2(0.5, fromBack)).rgb, backSide);
            }
          #endif
          diffuseColor.rgb = mix(diffuseColor.rgb, fadeColor, fadeAmount * smoothstep(${FADE_START.toFixed(2)}, ${FADE_END.toFixed(2)}, vUv.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, backColor, backAmount * backSide);
          float sideLine = 1.0 - smoothstep(sideHalfWidth - softness, sideHalfWidth + softness, abs(turn - 0.25));
          diffuseColor.rgb = mix(diffuseColor.rgb, sideColor, sideAmount * sideLine * step(${SIDE_LINE_TOP.toFixed(2)}, vUv.y));
          // The sleeves are one whole texture below the body (separateSleeves).
          diffuseColor.rgb = mix(diffuseColor.rgb, sleeveColor, step(1.01, vUv.y));
          vec2 crestUv = (vPrintPosition.xy - crestCenter) / crestSize + 0.5;
          // The colors of the crest are already multiplied by its opacity.
          vec4 crestPrint = texture2D(crestMap, crestUv);
          crestPrint.rgb = mix(crestPrint.rgb, crestColor * crestPrint.a, crestColorAmount);
          bool isOnCrest = vPrintPosition.z > 0.0 && all(greaterThan(crestUv, vec2(0.0))) && all(lessThan(crestUv, vec2(1.0)));
          if (isOnCrest && crestAmount > 0.0) diffuseColor.rgb = diffuseColor.rgb * (1.0 - crestPrint.a) + crestPrint.rgb;
        }`,
      );
  };
  material.customProgramCacheKey = () => `${surfaceKey}-shirt-print`;
}

/** Does nothing to the materials of the other parts. Without a `crestTexture` there is no crest. */
export function updateShirtPrint(material: Avatar3dMaterial, shirt: Avatar3dKit["shirt"], crestTexture: THREE.Texture | null) {
  const uniforms = material.userData.shirtPrint as ShirtPrintUniforms | undefined;
  if (!uniforms) return;
  uniforms.sleeveColor.value.set(shirt.sleeveColor);
  uniforms.backAmount.value = shirt.backColor ? 1 : 0;
  if (shirt.backColor) uniforms.backColor.value.set(shirt.backColor);
  uniforms.sideAmount.value = shirt.side ? 1 : 0;
  if (shirt.side) {
    uniforms.sideColor.value.set(shirt.side.color);
    uniforms.sideHalfWidth.value = shirt.side.width / 2;
  }
  uniforms.crestColorAmount.value = shirt.crestColor ? 1 : 0;
  if (shirt.crestColor) uniforms.crestColor.value.set(shirt.crestColor);
  const diagonalCoordinate = getDiagonalCoordinate(shirt.pattern);
  uniforms.diagonalAmount.value = diagonalCoordinate ? 1 : 0;
  if (diagonalCoordinate) uniforms.diagonalCoordinate.value.copy(diagonalCoordinate);
  const fadeColor = shirt.pattern.type === "diagonalStripes" ? shirt.pattern.fadeColor : null;
  uniforms.fadeAmount.value = fadeColor ? 1 : 0;
  if (fadeColor) uniforms.fadeColor.value.set(fadeColor);
  uniforms.crestMap.value = crestTexture;
  uniforms.crestAmount.value = crestTexture ? 1 : 0;
  if (!crestTexture) return;
  const { width, height } = crestTexture.image as { width: number; height: number };
  const { center, size } = CREST_PLACES[shirt.crestPosition];
  uniforms.crestCenter.value.copy(center);
  uniforms.crestSize.value.set(width, height).multiplyScalar(size / Math.max(width, height));
}

export type Avatar3dMaterial = THREE.MeshPhysicalMaterial | THREE.MeshLambertMaterial;

export function isAvatar3dMaterial(material: unknown): material is Avatar3dMaterial {
  return material instanceof THREE.MeshPhysicalMaterial || material instanceof THREE.MeshLambertMaterial;
}

function getSpecularIntensity(meshName: string, surface: Avatar3dSurface): number {
  if (meshName.startsWith(HAIR_INSIDE_PREFIX)) return 0;
  if (meshName.startsWith(SHORT_HAIR_PREFIX)) return SHORT_HAIR_SPECULAR;
  return surface.specularIntensity ?? 1;
}

/** The game's version of an exported material. */
export function createAvatar3dMaterial(materialName: string, meshName: string, hasVertexColors: boolean, quality: Avatar3dQuality): Avatar3dMaterial {
  const surface = AVATAR_3D_SURFACES[materialName] ?? DEFAULT_SURFACE;
  const isFaded = FADED_MATERIALS.has(materialName);
  const isNumber = materialName === "number";
  const sharedSettings = {
    name: materialName,
    // Baked soft shadows, blush, lips and darker hair roots. Without the attribute three.js would paint it black.
    vertexColors: hasVertexColors,
    transparent: isFaded || isNumber,
    depthWrite: !isFaded && !isNumber,
    polygonOffset: isNumber,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    // Catchlights of the eyes: always pure white, whatever the light.
    emissive: meshName.startsWith("EyeShine") ? "#ffffff" : "#000000",
  };
  const hasLipGlow = hasVertexColors && meshName.startsWith(LIP_MESH_PREFIX);
  const isShirtBody = materialName === "shirt" && meshName.startsWith(SHIRT_BODY_PREFIX);
  if (quality === "low") {
    const simpleMaterial = new THREE.MeshLambertMaterial(sharedSettings);
    if (hasLipGlow) addLipGlow(simpleMaterial);
    if (isShirtBody) addShirtPrint(simpleMaterial);
    return simpleMaterial;
  }
  const material = new THREE.MeshPhysicalMaterial({
    ...sharedSettings,
    metalness: 0,
    specularIntensity: getSpecularIntensity(meshName, surface),
    roughness: surface.roughness,
    clearcoat: surface.clearcoat ?? 0,
    clearcoatRoughness: surface.clearcoatRoughness ?? 0,
    sheen: surface.sheen ?? 0,
    sheenColor: surface.sheenColor ?? "#000000",
    sheenRoughness: surface.sheenRoughness ?? 1,
  });
  if (surface.detail) addSurfaceDetail(material, surface.detail);
  if (hasLipGlow) addLipGlow(material);
  if (isShirtBody) addShirtPrint(material);
  if (EYE_MATERIALS.has(materialName)) addShadowRelief(material);
  return material;
}
