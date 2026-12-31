import { DEFAULT_AVATAR_3D_CONFIG, MAX_SHIRT_NUMBER, type Avatar3dBuild, type Avatar3dConfig, type Avatar3dFoot } from "./avatar3dConfig.ts";

export type Avatar3dOption<TId extends string> = {
  id: TId;
  label: string;
  // Features are purchasable in the game. 0 means free (owned by default).
  priceCoins: number;
};

export const AVATAR_3D_HAIR_OPTIONS: Array<Avatar3dOption<Avatar3dConfig["hairId"]>> = [
  { id: "hair_bald", label: "Careca", priceCoins: 0 },
  { id: "hair_curly", label: "Cacheado", priceCoins: 0 },
  { id: "hair_spiky", label: "Espetado", priceCoins: 0 },
  { id: "hair_round", label: "Volumoso", priceCoins: 0 },
  { id: "hair_buzz", label: "Máquina", priceCoins: 0 },
  { id: "hair_cascao", label: "Cascão", priceCoins: 0 },
  { id: "hair_waves", label: "Waves", priceCoins: 150 },
  { id: "hair_quiff", label: "Topete", priceCoins: 150 },
  { id: "hair_afro", label: "Black power", priceCoins: 200 },
  { id: "hair_mohawk", label: "Moicano", priceCoins: 200 },
  { id: "hair_braids", label: "Trança nagô", priceCoins: 250 },
  { id: "hair_dreads", label: "Dreads", priceCoins: 250 },
  { id: "hair_long", label: "Comprido", priceCoins: 250 },
];

export const AVATAR_3D_EYE_OPTIONS: Array<Avatar3dOption<Avatar3dConfig["eyesId"]>> = [
  { id: "eye_01", label: "Grandes", priceCoins: 0 },
  { id: "eye_02", label: "Redondos", priceCoins: 0 },
  { id: "eye_03", label: "Sério", priceCoins: 100 },
];

export const AVATAR_3D_EYEBROW_OPTIONS: Array<Avatar3dOption<Avatar3dConfig["eyebrowId"]>> = [
  { id: "eyebrow_01", label: "Retas", priceCoins: 0 },
  { id: "eyebrow_02", label: "Bravas", priceCoins: 0 },
];

export const AVATAR_3D_NOSE_OPTIONS: Array<Avatar3dOption<Avatar3dConfig["noseId"]>> = [
  { id: "nose_01", label: "Pequeno", priceCoins: 0 },
  { id: "nose_02", label: "Grande", priceCoins: 0 },
];

export const AVATAR_3D_EAR_OPTIONS: Array<Avatar3dOption<Avatar3dConfig["earsId"]>> = [
  { id: "ear_01", label: "Normais", priceCoins: 0 },
  { id: "ear_02", label: "Pequenas", priceCoins: 0 },
  { id: "ear_03", label: "De abano", priceCoins: 0 },
];

export const AVATAR_3D_CHEEK_OPTIONS: Array<Avatar3dOption<Avatar3dConfig["cheeksId"]>> = [
  { id: "cheeks_thin", label: "Fina", priceCoins: 0 },
  { id: "cheeks_normal", label: "Normal", priceCoins: 0 },
  { id: "cheeks_full", label: "Cheia", priceCoins: 0 },
];

export const AVATAR_3D_MOUTH_OPTIONS: Array<Avatar3dOption<Avatar3dConfig["mouthId"]>> = [
  { id: "mouth_01", label: "Neutra", priceCoins: 0 },
  { id: "mouth_02", label: "Aberta", priceCoins: 0 },
];

export const AVATAR_3D_BEARD_OPTIONS: Array<Avatar3dOption<Avatar3dConfig["beardId"]>> = [
  { id: "none", label: "Sem barba", priceCoins: 0 },
  { id: "beard_stubble", label: "Por fazer", priceCoins: 0 },
  { id: "beard_mustache", label: "Bigode", priceCoins: 100 },
  { id: "beard_goatee", label: "Cavanhaque", priceCoins: 150 },
  { id: "beard_full", label: "Barba cheia", priceCoins: 300 },
];

export const AVATAR_3D_BUILD_OPTIONS: Array<Avatar3dOption<Avatar3dBuild>> = [
  { id: "lean", label: "Magro", priceCoins: 0 },
  { id: "medium", label: "Médio", priceCoins: 0 },
  { id: "fat", label: "Gordo", priceCoins: 0 },
];

export const AVATAR_3D_FOOT_OPTIONS: Array<Avatar3dOption<Avatar3dFoot>> = [
  { id: "right", label: "Destro", priceCoins: 0 },
  { id: "left", label: "Canhoto", priceCoins: 0 },
];

export const AVATAR_3D_SHIRT_OPTIONS: Array<Avatar3dOption<Avatar3dConfig["shirtId"]>> = [
  { id: "untucked", label: "Para fora", priceCoins: 0 },
  { id: "tucked", label: "Para dentro", priceCoins: 100 },
];

export const AVATAR_3D_SOCK_OPTIONS: Array<Avatar3dOption<Avatar3dConfig["sockLengthId"]>> = [
  { id: "ankle", label: "Curta", priceCoins: 0 },
  { id: "shin", label: "Canela", priceCoins: 0 },
  { id: "knee", label: "Joelho", priceCoins: 100 },
];

export const AVATAR_3D_BOOT_OPTIONS: Array<Avatar3dOption<Avatar3dConfig["bootId"]>> = [
  { id: "boot_01", label: "Clássica", priceCoins: 0 },
  { id: "boot_02", label: "Velocidade", priceCoins: 250 },
  { id: "boot_03", label: "Cano alto", priceCoins: 300 },
];

export const AVATAR_3D_BACKGROUND_OPTIONS: Array<Avatar3dOption<Avatar3dConfig["backgroundId"]> & { imageUrl: string }> = [
  { id: "campo", imageUrl: "/images/profile/campo.png", label: "Campo", priceCoins: 0 },
  { id: "vestiario", imageUrl: "/images/profile/vestiario.png", label: "Vestiário", priceCoins: 0 },
];

export const AVATAR_3D_SKIN_TONES = ["#f6c9a2", "#efb985", "#d99a68", "#b9784f", "#8b5638", "#6f3f2b", "#4b2a1d"];
// The model darkens the hair roots, so these are the colors of the tips.
export const AVATAR_3D_HAIR_COLORS = ["#2b2523", "#6b4226", "#a86a35", "#e8b878", "#f3d489", "#e4e4e4", "#c8372a", "#3f7fe0", "#e667b0"];
export const AVATAR_3D_BEARD_COLORS = ["#17110f", "#2b1b12", "#54331d", "#8a5a2e", "#a8a8a8"];
export const AVATAR_3D_EYE_COLORS = ["#6b4021", "#a8682f", "#5a9bd5", "#3f8f4a", "#7d8590", "#8a56c9"];
export const AVATAR_3D_BOOT_COLORS = ["#17171c", "#f4f4f4", "#e8352e", "#1f4fc4", "#f2c21a", "#2fb34a", "#f24db3", "#f47b20"];
export const AVATAR_3D_BOOT_ACCENT_COLORS = ["#d4223a", "#f24db3", "#f2c21a", "#35d0e8", "#ffffff", "#17171c", "#2fb34a"];
export const AVATAR_3D_GUARD_COLORS = ["#f4f4f4", "#17171c", "#e8352e", "#1f4fc4", "#f2c21a", "#2fb34a", "#f47b20", "#f24db3"];

// Every choice of the player except the shirt number, with all its valid values.
const VALID_CHOICES: { [Key in Exclude<keyof Avatar3dConfig, "shirtNumber">]: ReadonlyArray<Avatar3dConfig[Key]> } = {
  build: AVATAR_3D_BUILD_OPTIONS.map((option) => option.id),
  dominantFoot: AVATAR_3D_FOOT_OPTIONS.map((option) => option.id),
  hairId: AVATAR_3D_HAIR_OPTIONS.map((option) => option.id),
  eyesId: AVATAR_3D_EYE_OPTIONS.map((option) => option.id),
  eyebrowId: AVATAR_3D_EYEBROW_OPTIONS.map((option) => option.id),
  noseId: AVATAR_3D_NOSE_OPTIONS.map((option) => option.id),
  earsId: AVATAR_3D_EAR_OPTIONS.map((option) => option.id),
  cheeksId: AVATAR_3D_CHEEK_OPTIONS.map((option) => option.id),
  mouthId: AVATAR_3D_MOUTH_OPTIONS.map((option) => option.id),
  beardId: AVATAR_3D_BEARD_OPTIONS.map((option) => option.id),
  shirtId: AVATAR_3D_SHIRT_OPTIONS.map((option) => option.id),
  sockLengthId: AVATAR_3D_SOCK_OPTIONS.map((option) => option.id),
  bootId: AVATAR_3D_BOOT_OPTIONS.map((option) => option.id),
  skinColor: AVATAR_3D_SKIN_TONES,
  hairColor: AVATAR_3D_HAIR_COLORS,
  beardColor: AVATAR_3D_BEARD_COLORS,
  eyeColor: AVATAR_3D_EYE_COLORS,
  bootColor: AVATAR_3D_BOOT_COLORS,
  bootAccentColor: AVATAR_3D_BOOT_ACCENT_COLORS,
  guardColor: AVATAR_3D_GUARD_COLORS,
  backgroundId: AVATAR_3D_BACKGROUND_OPTIONS.map((option) => option.id),
};

function isValidShirtNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_SHIRT_NUMBER;
}

/** A saved look can be older than an option, or damaged: whatever is missing or unknown gets its default, so no part is left empty. */
export function completeAvatar3dConfig(savedConfig: Partial<Record<keyof Avatar3dConfig, unknown>> | null | undefined): Avatar3dConfig {
  const savedChoices = savedConfig ?? {};
  const pickValid = <Key extends keyof typeof VALID_CHOICES>(key: Key): Avatar3dConfig[Key] =>
    VALID_CHOICES[key].find((validChoice) => validChoice === savedChoices[key]) ?? DEFAULT_AVATAR_3D_CONFIG[key];
  return {
    build: pickValid("build"),
    dominantFoot: pickValid("dominantFoot"),
    hairId: pickValid("hairId"),
    eyesId: pickValid("eyesId"),
    eyebrowId: pickValid("eyebrowId"),
    noseId: pickValid("noseId"),
    earsId: pickValid("earsId"),
    cheeksId: pickValid("cheeksId"),
    mouthId: pickValid("mouthId"),
    beardId: pickValid("beardId"),
    shirtId: pickValid("shirtId"),
    sockLengthId: pickValid("sockLengthId"),
    bootId: pickValid("bootId"),
    skinColor: pickValid("skinColor"),
    hairColor: pickValid("hairColor"),
    beardColor: pickValid("beardColor"),
    eyeColor: pickValid("eyeColor"),
    bootColor: pickValid("bootColor"),
    bootAccentColor: pickValid("bootAccentColor"),
    guardColor: pickValid("guardColor"),
    shirtNumber: isValidShirtNumber(savedChoices.shirtNumber) ? savedChoices.shirtNumber : DEFAULT_AVATAR_3D_CONFIG.shirtNumber,
    backgroundId: pickValid("backgroundId"),
  };
}

export function getAvatar3dBackgroundImageUrl({ backgroundId }: Avatar3dConfig): string {
  return (AVATAR_3D_BACKGROUND_OPTIONS.find((option) => option.id === backgroundId) ?? AVATAR_3D_BACKGROUND_OPTIONS[0]).imageUrl;
}

export function isSameAvatar3dConfig(firstConfig: Avatar3dConfig, secondConfig: Avatar3dConfig): boolean {
  return (Object.keys(DEFAULT_AVATAR_3D_CONFIG) as Array<keyof Avatar3dConfig>).every((key) => firstConfig[key] === secondConfig[key]);
}

// Mock until the purchases API exists (#42): the free options plus anything bought.
export function isAvatar3dOptionOwned(option: Avatar3dOption<string>, ownedOptionIds: ReadonlySet<string>) {
  return option.priceCoins === 0 || ownedOptionIds.has(option.id);
}
