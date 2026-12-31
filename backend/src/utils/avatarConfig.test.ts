import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AVATAR_CONFIG_VERSION,
  avatarConfigSchema,
  DEFAULT_AVATAR_CONFIG,
  readStoredAvatarConfig,
  type PlayerAvatarConfig,
} from "@/utils/avatarConfig";

const FRONTEND_AVATAR_URL = "../../../frontend/components/avatar3d/";

const LEGACY_AVATAR = {
  backgroundId: "campo",
  bodyId: "avatar_01",
  eyebrowColor: "#1b120d",
  eyebrowId: "eyebrow_02",
  eyeColor: "#48d6bf",
  eyeId: "eye_01",
  hairId: "hair_01",
  mouthId: "mouth_02",
  noseId: "nose_02",
  skinToneId: "skin_01",
  sockLengthId: "short",
};

const CUSTOM_AVATAR: PlayerAvatarConfig = {
  ...DEFAULT_AVATAR_CONFIG,
  build: "fat",
  dominantFoot: "left",
  hairId: "hair_mohawk",
  hairColor: "#e667b0",
  shirtNumber: 0,
  backgroundId: "vestiario",
};

function isValid(avatar: unknown): boolean {
  return avatarConfigSchema.safeParse(avatar).success;
}

test("accepts a complete 3D avatar and keeps it as it is", () => {
  assert.deepEqual(avatarConfigSchema.parse(CUSTOM_AVATAR), CUSTOM_AVATAR);
  assert.ok(isValid({ ...CUSTOM_AVATAR, shirtNumber: 99 }));
});

test("refuses a missing or unknown value in each field", () => {
  for (const key of Object.keys(CUSTOM_AVATAR)) {
    assert.equal(isValid({ ...CUSTOM_AVATAR, [key]: undefined }), false, `${key} missing`);
    assert.equal(isValid({ ...CUSTOM_AVATAR, [key]: null }), false, `${key} null`);
    assert.equal(isValid({ ...CUSTOM_AVATAR, [key]: "unknown" }), false, `${key} unknown`);
  }

  for (const shirtNumber of [-1, 100, 7.5, "7"]) {
    assert.equal(isValid({ ...CUSTOM_AVATAR, shirtNumber }), false, `shirt number ${shirtNumber}`);
  }
});

test("refuses unknown fields, a kit color, another version and a 2D avatar", () => {
  assert.equal(isValid({ ...CUSTOM_AVATAR, extra: "value" }), false);
  assert.equal(isValid({ ...CUSTOM_AVATAR, shirtColor: "#1c3fae" }), false);
  assert.equal(isValid({ ...CUSTOM_AVATAR, version: AVATAR_CONFIG_VERSION + 1 }), false);
  assert.equal(isValid(LEGACY_AVATAR), false);
});

test("reads a stored 3D avatar as it is", () => {
  assert.deepEqual(readStoredAvatarConfig(CUSTOM_AVATAR), CUSTOM_AVATAR);
});

test("reads a stored 2D avatar as the default one, without the ids that both have", () => {
  assert.deepEqual(readStoredAvatarConfig(LEGACY_AVATAR), DEFAULT_AVATAR_CONFIG);
});

test("a 3D avatar stored before the background existed gets the default one, the others stay", () => {
  const { backgroundId, ...storedAvatar } = CUSTOM_AVATAR;

  assert.notEqual(backgroundId, DEFAULT_AVATAR_CONFIG.backgroundId);
  assert.deepEqual(readStoredAvatarConfig(storedAvatar as PlayerAvatarConfig), {
    ...CUSTOM_AVATAR,
    backgroundId: "campo",
  });
});

test("a stored choice that does not exist anymore gets its default, the others stay", () => {
  const storedAvatar = { ...CUSTOM_AVATAR, hairId: "hair_removed", oldField: "value" };

  assert.deepEqual(readStoredAvatarConfig(storedAvatar as unknown as PlayerAvatarConfig), {
    ...CUSTOM_AVATAR,
    hairId: DEFAULT_AVATAR_CONFIG.hairId,
  });
});

test("has the same choices, colors and default as the 3D editor of the frontend", async () => {
  // Built at runtime, so that the build of the backend does not include the files of the frontend
  const importFrontend = (fileName: string) =>
    import(new URL(`${FRONTEND_AVATAR_URL}${fileName}`, import.meta.url).href);
  const { DEFAULT_AVATAR_3D_CONFIG, MAX_SHIRT_NUMBER } = await importFrontend("avatar3dConfig.ts");
  const options = await importFrontend("avatar3dOptions.ts");
  const getIds = (list: { id: string }[]) => list.map((option) => option.id);

  assert.deepEqual(DEFAULT_AVATAR_CONFIG, {
    version: AVATAR_CONFIG_VERSION,
    ...DEFAULT_AVATAR_3D_CONFIG,
  });

  const { version, shirtNumber, ...choiceSchemas } = avatarConfigSchema.shape;
  assert.equal(version.value, AVATAR_CONFIG_VERSION);
  assert.equal(shirtNumber.minValue, 0);
  assert.equal(shirtNumber.maxValue, MAX_SHIRT_NUMBER);

  const backendChoices = Object.fromEntries(
    Object.entries(choiceSchemas).map(([key, choiceSchema]) => [
      key,
      [...choiceSchema.options].sort(),
    ])
  );
  const frontendChoices: Record<string, string[]> = {
    build: getIds(options.AVATAR_3D_BUILD_OPTIONS),
    dominantFoot: getIds(options.AVATAR_3D_FOOT_OPTIONS),
    hairId: getIds(options.AVATAR_3D_HAIR_OPTIONS),
    eyesId: getIds(options.AVATAR_3D_EYE_OPTIONS),
    eyebrowId: getIds(options.AVATAR_3D_EYEBROW_OPTIONS),
    noseId: getIds(options.AVATAR_3D_NOSE_OPTIONS),
    earsId: getIds(options.AVATAR_3D_EAR_OPTIONS),
    cheeksId: getIds(options.AVATAR_3D_CHEEK_OPTIONS),
    mouthId: getIds(options.AVATAR_3D_MOUTH_OPTIONS),
    beardId: getIds(options.AVATAR_3D_BEARD_OPTIONS),
    shirtId: getIds(options.AVATAR_3D_SHIRT_OPTIONS),
    sockLengthId: getIds(options.AVATAR_3D_SOCK_OPTIONS),
    bootId: getIds(options.AVATAR_3D_BOOT_OPTIONS),
    skinColor: options.AVATAR_3D_SKIN_TONES,
    hairColor: options.AVATAR_3D_HAIR_COLORS,
    beardColor: options.AVATAR_3D_BEARD_COLORS,
    eyeColor: options.AVATAR_3D_EYE_COLORS,
    bootColor: options.AVATAR_3D_BOOT_COLORS,
    bootAccentColor: options.AVATAR_3D_BOOT_ACCENT_COLORS,
    guardColor: options.AVATAR_3D_GUARD_COLORS,
    backgroundId: getIds(options.AVATAR_3D_BACKGROUND_OPTIONS),
  };
  assert.deepEqual(
    backendChoices,
    Object.fromEntries(
      Object.entries(frontendChoices).map(([key, choices]) => [key, [...choices].sort()])
    )
  );
});
