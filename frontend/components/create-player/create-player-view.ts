import type { Avatar3dConfig, Avatar3dKit } from "@/components/avatar3d/avatar3dConfig";
import type { JoinableClub } from "@/lib/create-player-api";

import { ApiError, NO_RESPONSE_STATUS } from "../../lib/api-client.ts";
import { getAvatarErrorFeedback } from "../../lib/avatar-messages.ts";
import { getImageUrl } from "../../lib/image-url.ts";
import { toAvatar3dKit } from "../avatar3d/avatar3dKit.ts";
import {
  AVATAR_3D_BEARD_OPTIONS,
  AVATAR_3D_BOOT_OPTIONS,
  AVATAR_3D_BUILD_OPTIONS,
  AVATAR_3D_CHEEK_OPTIONS,
  AVATAR_3D_EAR_OPTIONS,
  AVATAR_3D_EYEBROW_OPTIONS,
  AVATAR_3D_EYE_OPTIONS,
  AVATAR_3D_FOOT_OPTIONS,
  AVATAR_3D_HAIR_OPTIONS,
  AVATAR_3D_MOUTH_OPTIONS,
  AVATAR_3D_NOSE_OPTIONS,
  AVATAR_3D_SHIRT_OPTIONS,
  AVATAR_3D_SOCK_OPTIONS,
  completeAvatar3dConfig,
} from "../avatar3d/avatar3dOptions.ts";

/** `created` is when the player exists, until the session is loaded again and the game opens. */
export type CreatePlayerStep = "nickname" | "club" | "avatar" | "review" | "created";

/** The steps that the player fills in, in order. */
export const CREATE_PLAYER_STEPS = ["nickname", "club", "avatar", "review"] as const satisfies CreatePlayerStep[];

export type ClubChoice = {
  /** Only in the real data: the avatar has the default kit with the mock data. */
  avatar3dKit?: Avatar3dKit;
  /** Only #RRGGBB values. */
  colors: string[];
  divisionName: string | null;
  id: string;
  imageUrl?: string;
  name: string;
  region: string | null;
  /** Only in the mock data: the clubs of the API have no short name. */
  shortName?: string;
  stadium: string | null;
};

/** Where the player goes after the answer of the server, and what the screen says there. */
export type CreatePlayerAnswer = {
  step: CreatePlayerStep;
  text: string;
};

/** The same limits as `POST /players`, which also ignores the spaces around the name. */
const NICKNAME_MIN_LENGTH = 3;
const NICKNAME_MAX_LENGTH = 100;

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

const PAID_AVATAR_OPTION_IDS = new Set<unknown>(
  [
    ...AVATAR_3D_BEARD_OPTIONS,
    ...AVATAR_3D_BOOT_OPTIONS,
    ...AVATAR_3D_BUILD_OPTIONS,
    ...AVATAR_3D_CHEEK_OPTIONS,
    ...AVATAR_3D_EAR_OPTIONS,
    ...AVATAR_3D_EYEBROW_OPTIONS,
    ...AVATAR_3D_EYE_OPTIONS,
    ...AVATAR_3D_FOOT_OPTIONS,
    ...AVATAR_3D_HAIR_OPTIONS,
    ...AVATAR_3D_MOUTH_OPTIONS,
    ...AVATAR_3D_NOSE_OPTIONS,
    ...AVATAR_3D_SHIRT_OPTIONS,
    ...AVATAR_3D_SOCK_OPTIONS,
  ]
    .filter(({ priceCoins }) => priceCoins > 0)
    .map(({ id }) => id),
);

const NICKNAME_REFUSED_TEXT = "O servidor não aceitou este apelido. Escolha outro.";
const CLUB_NOT_FOUND_TEXT = "Este clube não existe mais. Escolha outro.";

/** The refusals that the player can understand. The keys are the messages of the server. */
const KNOWN_REFUSALS = new Map<string, CreatePlayerAnswer>([
  ["Player name already taken.", { step: "nickname", text: "Este apelido já está em uso. Escolha outro." }],
  ["Club not found.", { step: "club", text: CLUB_NOT_FOUND_TEXT }],
  // For example in another tab. The player is there, so only the session of this one is old.
  ["Player already created for this account.", { step: "created", text: "Esta conta já tem um jogador. Abrindo o jogo..." }],
]);

/** `null` is when the server did not say if it gave the pass. */
export function getPlayerCreatedAnswer(isFreeTransferPassGranted: boolean | null): CreatePlayerAnswer {
  switch (isFreeTransferPassGranted) {
  case true:
    return {
      step: "created",
      text: "Jogador criado! Você ganhou 1 Passe de Transferência grátis, que já está no seu inventário.",
    };

  case false:
    return {
      step: "created",
      text: "Jogador criado! O Passe de Transferência grátis não está disponível agora, então você começa sem ele.",
    };

  case null:
    return {
      step: "created",
      text: "Jogador criado! Veja no inventário se você recebeu o Passe de Transferência grátis.",
    };
  }
}

export function toClubChoice({
  division,
  id,
  kit,
  logoUrl,
  name,
  primaryColor,
  region,
  secondaryColor,
  stadium,
}: JoinableClub): ClubChoice {
  return {
    avatar3dKit: toAvatar3dKit({ kit, logoUrl }),
    colors: [primaryColor, secondaryColor].filter((color) => HEX_COLOR_PATTERN.test(color)),
    divisionName: division?.name ?? null,
    id,
    imageUrl: getImageUrl(logoUrl),
    name,
    region,
    stadium,
  };
}

/** A new player has no coins: an option with a price, for example from an old draft, gets its default. `null` is no choice. */
export function toNewPlayerAvatar(chosenConfig: Avatar3dConfig | null): Avatar3dConfig {
  const freeChoices = Object.entries(chosenConfig ?? {}).filter(([, choice]) => !PAID_AVATAR_OPTION_IDS.has(choice));

  return completeAvatar3dConfig(Object.fromEntries(freeChoices));
}

/** Why the server would refuse the nickname, or `null`. */
export function getNicknameError(nickname: string): string | null {
  const { length } = nickname.trim();

  if (length === 0) {
    return "Digite um apelido.";
  }

  if (length < NICKNAME_MIN_LENGTH) {
    return `O apelido precisa ter pelo menos ${NICKNAME_MIN_LENGTH} caracteres.`;
  }

  return length > NICKNAME_MAX_LENGTH ? `O apelido pode ter até ${NICKNAME_MAX_LENGTH} caracteres.` : null;
}

function toSearchText(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

/** Ignores accents and upper case. An empty `region` is every state. */
export function filterClubs(clubs: ClubChoice[], { region, search }: { region: string; search: string }): ClubChoice[] {
  const searchText = toSearchText(search);

  return clubs.filter(
    (club) => (!region || club.region === region) && toSearchText(club.name).includes(searchText),
  );
}

export function getClubRegions(clubs: ClubChoice[]): string[] {
  const regions = clubs.map(({ region }) => region).filter((region) => region !== null);

  return [...new Set(regions)].sort((firstRegion, secondRegion) => firstRegion.localeCompare(secondRegion, "pt-BR"));
}

/** After the review was reached once, a step that is changed goes straight back to it. */
export function getNextStep(currentStep: CreatePlayerStep, hasReachedReview: boolean): CreatePlayerStep {
  switch (currentStep) {
  case "nickname":
    return hasReachedReview ? "review" : "club";

  case "club":
    return hasReachedReview ? "review" : "avatar";

  case "avatar":
  case "review":
    return "review";

  case "created":
    return "created";
  }
}

/** The names of the fields that the server refused with a `ValidationError`. */
function getInvalidFields(error: ApiError): unknown[] {
  const { issues } = (error.responseBody ?? {}) as { issues?: unknown };

  return Array.isArray(issues) ? issues.map((issue: { path?: unknown } | null) => issue?.path) : [];
}

/**
 * Never has the text of the server. When it is not known if the player was created, trying again is safe: the
 * server refuses a second player for the same account.
 */
export function getCreatePlayerRefusal(error: unknown): CreatePlayerAnswer {
  if (!(error instanceof ApiError)) {
    return { step: "review", text: "Não foi possível criar o jogador. Tente novamente." };
  }

  switch (error.status) {
  case 401:
    return { step: "review", text: "Sua sessão terminou. Entre novamente." };

  case 403:
    return { step: "review", text: "Esta conta não pode criar um jogador." };

  case NO_RESPONSE_STATUS:
    return { step: "review", text: "Não foi possível falar com o servidor. Tente novamente." };
  }

  const knownRefusal = KNOWN_REFUSALS.get(error.serverMessage ?? "");

  if (knownRefusal) {
    return knownRefusal;
  }

  const invalidFields = getInvalidFields(error);

  if (invalidFields.includes("playerName")) {
    return { step: "nickname", text: NICKNAME_REFUSED_TEXT };
  }

  if (invalidFields.includes("clubId")) {
    return { step: "club", text: CLUB_NOT_FOUND_TEXT };
  }

  // Such as "avatar.hairId"
  if (invalidFields.some((field) => typeof field === "string" && field.split(".")[0] === "avatar")) {
    return { step: "avatar", text: getAvatarErrorFeedback("save", error).text };
  }

  return { step: "review", text: "Não foi possível confirmar a criação do jogador. Tente novamente." };
}
