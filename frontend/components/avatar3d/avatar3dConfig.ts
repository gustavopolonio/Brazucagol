import type { ClubKit } from "../../lib/club-kit.ts";

export type Avatar3dBuild = "lean" | "medium" | "fat";

export type Avatar3dFoot = "right" | "left";

export type Avatar3dAnimation = "idle" | "run" | "celebrate";

// The club's kit. Players do not choose it: it comes from the club they belong to.
export type Avatar3dKit = ClubKit & {
  // The crest on the shirt. null = a shirt without a crest; undefined = the generic crest of the model.
  crestUrl?: string | null;
};

// Only what the player chooses. The kit and the captain armband come from the club.
export type Avatar3dConfig = {
  build: Avatar3dBuild;
  // The foot that kicks. It changes the animations, not the look.
  dominantFoot: Avatar3dFoot;
  skinColor: string;
  hairColor: string;
  // Beard and eyebrows have their own color, so bleached hair keeps dark brows.
  beardColor: string;
  eyeColor: string;
  bootColor: string;
  bootAccentColor: string;
  // Only the short socks show the shin guards.
  guardColor: string;
  // Option ids match the "slot:<slot>:<optionId>" collections in avatar-source/build_avatar.py
  // "hair_bald" has no collection: no hair is shown and the head itself is the look.
  hairId:
    | "hair_bald"
    | "hair_cascao"
    | "hair_curly"
    | "hair_spiky"
    | "hair_round"
    | "hair_afro"
    | "hair_mohawk"
    | "hair_buzz"
    | "hair_waves"
    | "hair_quiff"
    | "hair_braids"
    | "hair_dreads"
    | "hair_long";
  eyesId: "eye_01" | "eye_02" | "eye_03";
  eyebrowId: "eyebrow_01" | "eyebrow_02";
  noseId: "nose_01" | "nose_02";
  earsId: "ear_01" | "ear_02" | "ear_03";
  // Morph targets of the head (avatar-source/build_rig.py); "cheeks_normal" is the head as it was sculpted.
  cheeksId: "cheeks_thin" | "cheeks_normal" | "cheeks_full";
  mouthId: "mouth_01" | "mouth_02";
  beardId: "none" | "beard_stubble" | "beard_mustache" | "beard_goatee" | "beard_full";
  shirtId: "untucked" | "tucked";
  sockLengthId: "ankle" | "shin" | "knee";
  bootId: "boot_01" | "boot_02" | "boot_03";
  // 0 to 99, printed on the back and on the shorts.
  shirtNumber: number;
  // The picture behind the player. It is chosen in "Editar fundo", not with the other options.
  backgroundId: "campo" | "vestiario";
};

export const MAX_SHIRT_NUMBER = 99;

export const DEFAULT_AVATAR_3D_CONFIG: Avatar3dConfig = {
  build: "medium",
  dominantFoot: "right",
  skinColor: "#b9784f",
  hairColor: "#e8b878",
  beardColor: "#2b1b12",
  eyeColor: "#a8682f",
  bootColor: "#1f4fc4",
  bootAccentColor: "#d4223a",
  guardColor: "#f4f4f4",
  hairId: "hair_curly",
  eyesId: "eye_01",
  eyebrowId: "eyebrow_01",
  noseId: "nose_01",
  earsId: "ear_01",
  cheeksId: "cheeks_normal",
  mouthId: "mouth_01",
  beardId: "none",
  shirtId: "untucked",
  sockLengthId: "shin",
  bootId: "boot_01",
  shirtNumber: 7,
  backgroundId: "campo",
};

// For a club without a kit and for a player without a club.
export const DEFAULT_CLUB_KIT: Avatar3dKit = {
  shirt: {
    pattern: {
      type: "verticalStripes",
      stripes: [
        { color: "#1c3fae", width: 1 },
        { color: "#b3122b", width: 1 },
      ],
      repeats: 6,
    },
    backColor: null,
    sleeveColor: "#1c3fae",
    cuffColor: "#b3122b",
    collarColor: "#b3122b",
    side: null,
    numberColor: "#f2c21a",
    numberOutlineColor: null,
    crestPosition: "leftChest",
    crestColor: null,
  },
  shorts: {
    pattern: {
      type: "verticalStripes",
      stripes: [
        { color: "#1c3fae", width: 1 },
        { color: "#b3122b", width: 1 },
      ],
      repeats: 6,
    },
    hemColor: "#f4f4f4",
    sideColor: "#f4f4f4",
    numberColor: "#f2c21a",
  },
  socks: { color: "#1c3fae", bandColor: "#b3122b" },
};
