import type {
  AdminSeason,
  CupPreview,
  CupPrize,
  CupRules,
  NewCup,
  SeasonCompetition,
  SeasonRound,
} from "@/lib/admin-seasons-api";

import {
  brasiliaTimeLabel,
  createBrasiliaDate,
  formatBrasiliaLongDate,
  formatBrasiliaTime,
  getBrasiliaDateParts,
  ROUND_START_HOUR,
} from "../../../lib/brasiliaTime.ts";
import { getCupPhaseLabels } from "../../rounds/rounds-view.ts";

/** The same limits as `backend/src/routes/adminSeasons.ts` and `backend/src/services/cup/rounds.ts`. */
export const MAX_CUP_NAME_LENGTH = 100;
export const MAX_PRIZE_COINS = 1_000_000;
export const MAX_PRIZE_VIPS = 1_000;
export const MIN_CUP_CLUBS = 2;
export const MAX_CUP_CLUBS = 128;

/** A smaller cup has no third-place match. */
const MIN_CLUBS_WITH_THIRD_PLACE = 4;

export const PLACEMENT_LABELS = ["Campeão", "Vice-campeão", "3º lugar"] as const;

/** The server gives these ones their prizes and squad rule: `STANDARD_CUP_RULES` in the backend. */
export const STANDARD_CUP_NAMES = ["Copa do Brasil", "Copa Brazuca"] as const;

export const OTHER_CUP = "other";

const SEASON_NAME_PATTERN = /^(\d{4})\/(\d{4})$/;
const DATE_INPUT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const WHOLE_NUMBER_PATTERN = /^\d+$/;

const numberFormatter = new Intl.NumberFormat("pt-BR");

export type CupKind = (typeof STANDARD_CUP_NAMES)[number] | typeof OTHER_CUP;

/** What is written in the inputs. An empty one is zero. */
export type PrizeFormValues = { coins: string; vipQuantity: string };

export type CupRulesFormValues = {
  /** One for each of `PLACEMENT_LABELS`. */
  prizes: PrizeFormValues[];
  repeatInNextSeason: boolean;
  usesSquads: boolean;
};

export type NewCupFormValues = CupRulesFormValues & {
  /** Only used when `isChoosingClubs`. */
  clubIds: string[];
  isChoosingClubs: boolean;
  kind: CupKind;
  /** Only used in a cup that is not a standard one. */
  name: string;
};

export type NewCupFormErrors = Partial<Record<"clubIds" | "name" | "prizes", string>>;

export type ClubNames = ReadonlyMap<string, string>;

export function formatCount(count: number, singularLabel: string, pluralLabel: string): string {
  return `${numberFormatter.format(count)} ${count === 1 ? singularLabel : pluralLabel}`;
}

export function formatRoundDate(date: string): string {
  return `${formatBrasiliaLongDate(new Date(date))}, ${formatBrasiliaTime(new Date(date))} ${brasiliaTimeLabel}`;
}

export function getStatusText(status: AdminSeason["status"]): string {
  switch (status) {
  case "draft":
    return "Rascunho";

  case "scheduled":
    return "Marcada";

  case "in_progress":
    return "Em andamento";

  case "finished":
    return "Terminada";
  }
}

export function getSeasonDatesText({ endsAt, startsAt }: AdminSeason): string {
  return startsAt && endsAt
    ? `De ${formatRoundDate(startsAt)} até ${formatRoundDate(endsAt)}`
    : "Sem datas: o início ainda não foi marcado.";
}

/** What the server would accept now, as far as the screen knows. The server has the last word. */
export function getSeasonAbilities({ competitions, nextSeasonId, status }: AdminSeason) {
  const isDraft = status === "draft";
  const hasLeague = competitions.some(({ type }) => type === "league");
  // A season is in progress from its date on, but can still change until the workers start the first round.
  const isWaitingFirstRound =
    !isDraft && competitions.every((competition) => ["draft", "scheduled"].includes(competition.status));

  return {
    canCancelStart: isWaitingFirstRound,
    canCreateCup: isDraft,
    canCreateLeague: isDraft && !hasLeague,
    canDelete: isDraft,
    canEditCups: nextSeasonId === null,
    canRollOver: !isDraft && !isWaitingFirstRound && nextSeasonId === null,
    canStart: (isDraft && hasLeague) || isWaitingFirstRound,
  };
}

/** The squad rule counted the goals of a cup that started, so it cannot change anymore. */
export function canChangeSquadRule({ status }: SeasonCompetition): boolean {
  return status === "draft" || status === "scheduled";
}

/** What the server would refuse in the name of a season, or `undefined`. */
export function getSeasonNameError(name: string): string | undefined {
  const years = SEASON_NAME_PATTERN.exec(name.trim());

  return years && Number(years[2]) === Number(years[1]) + 1
    ? undefined
    : "Escreva dois anos seguidos, como 2026/2027.";
}

/** The first round on that day, or `null` when the input is not filled in. */
export function parseStartDateInput(value: string): Date | null {
  const dateParts = DATE_INPUT_PATTERN.exec(value)?.slice(1).map(Number);

  if (!dateParts) {
    return null;
  }

  const [year, month, day] = dateParts;

  return createBrasiliaDate({ day, hour: ROUND_START_HOUR, month, year });
}

/** The value of a `date` input for the day of the date in Brasília. */
export function toDateInput(date: Date): string {
  const { day, month, year } = getBrasiliaDateParts(date);

  return [String(year).padStart(4, "0"), String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
}

export function getPrizeText({ coins, vipQuantity }: CupPrize): string {
  return [
    vipQuantity > 0 ? formatCount(vipQuantity, "VIP de 24 h", "VIPs de 24 h") : null,
    coins > 0 ? formatCount(coins, "moeda", "moedas") : null,
  ]
    .filter((text) => text !== null)
    .join(" e ");
}

/** One text for each rule of the cup. */
export function getCupRulesTexts({ prizes, repeatInNextSeason, usesSquads }: CupRules): string[] {
  return [
    ...(prizes.length > 0
      ? prizes.map((prize, prizeIndex) => `${PLACEMENT_LABELS[prizeIndex] ?? `${prizeIndex + 1}º lugar`}: ${getPrizeText(prize)}`)
      : ["Sem prêmios"]),
    usesSquads
      ? "Com escalação: só os gols de quem o clube escalar somam ao placar"
      : "Sem escalação: os gols de todos os jogadores do clube somam ao placar",
    repeatInNextSeason ? "Repete na próxima temporada" : "Não repete na próxima temporada",
  ];
}

export function toCupRulesFormValues({ prizes, repeatInNextSeason, usesSquads }: CupRules): CupRulesFormValues {
  return {
    prizes: PLACEMENT_LABELS.map((_, prizeIndex) => {
      const { coins = 0, vipQuantity = 0 } = prizes[prizeIndex] ?? {};

      return { coins: coins > 0 ? String(coins) : "", vipQuantity: vipQuantity > 0 ? String(vipQuantity) : "" };
    }),
    repeatInNextSeason,
    usesSquads,
  };
}

/** Without the standard cups that the season already has. */
export function getCupKinds(competitions: SeasonCompetition[]): CupKind[] {
  return [
    ...STANDARD_CUP_NAMES.filter((standardName) => !competitions.some(({ name }) => isSameCupName(name, standardName))),
    OTHER_CUP,
  ];
}

/** The server repeats only the standard cups, until the admin changes it. */
export function isRepeatedByDefault(kind: CupKind): boolean {
  return kind !== OTHER_CUP;
}

export function toNewCupFormValues(kind: CupKind): NewCupFormValues {
  return {
    ...toCupRulesFormValues({ prizes: [], repeatInNextSeason: isRepeatedByDefault(kind), usesSquads: false }),
    clubIds: [],
    isChoosingClubs: false,
    kind,
    name: "",
  };
}

function isSameCupName(name: string, otherName: string): boolean {
  return name.trim().toLowerCase() === otherName.trim().toLowerCase();
}

function parseWholeNumber(text: string): number | null {
  const trimmedText = text.trim();

  if (!trimmedText) {
    return 0;
  }

  return WHOLE_NUMBER_PATTERN.test(trimmedText) ? Number(trimmedText) : null;
}

function toPrize({ coins, vipQuantity }: PrizeFormValues): CupPrize {
  return { coins: parseWholeNumber(coins) ?? 0, vipQuantity: parseWholeNumber(vipQuantity) ?? 0 };
}

function hasPrize({ coins, vipQuantity }: CupPrize): boolean {
  return coins > 0 || vipQuantity > 0;
}

/** What the server would refuse in the prizes, or `undefined`. */
export function getPrizesError(prizes: PrizeFormValues[]): string | undefined {
  for (const [prizeIndex, { coins, vipQuantity }] of prizes.entries()) {
    const label = PLACEMENT_LABELS[prizeIndex];
    const coinsCount = parseWholeNumber(coins);
    const vipsCount = parseWholeNumber(vipQuantity);

    if (coinsCount === null || vipsCount === null) {
      return `${label}: use só números inteiros, sem ponto nem vírgula.`;
    }

    if (coinsCount > MAX_PRIZE_COINS) {
      return `${label}: use até ${numberFormatter.format(MAX_PRIZE_COINS)} moedas.`;
    }

    if (vipsCount > MAX_PRIZE_VIPS) {
      return `${label}: use até ${numberFormatter.format(MAX_PRIZE_VIPS)} VIPs.`;
    }
  }

  const prizedPlacements = prizes.map((prize) => hasPrize(toPrize(prize)));
  const firstEmptyIndex = prizedPlacements.indexOf(false);

  // The server knows the placement of a prize only by its position in the list.
  return firstEmptyIndex !== -1 && prizedPlacements.includes(true, firstEmptyIndex)
    ? `Falta o prêmio de ${PLACEMENT_LABELS[firstEmptyIndex]}: só as últimas colocações podem ficar sem prêmio.`
    : undefined;
}

/** Only for prizes without errors. */
function toPrizes(prizes: PrizeFormValues[]): CupPrize[] {
  return prizes.map(toPrize).filter(hasPrize);
}

function getNewCupNameError(name: string, competitions: SeasonCompetition[]): string | undefined {
  if (!name.trim()) {
    return "Escreva o nome da copa.";
  }

  if (STANDARD_CUP_NAMES.some((standardName) => isSameCupName(name, standardName))) {
    return "Este é o nome de uma copa padrão. Escolha outro nome.";
  }

  return competitions.some((competition) => competition.type === "cup" && isSameCupName(competition.name, name))
    ? "Esta temporada já tem uma copa com este nome."
    : undefined;
}

/** What the server would refuse, so that the admin knows which field to correct. */
export function getNewCupFormErrors(
  { clubIds, isChoosingClubs, kind, name, prizes }: NewCupFormValues,
  competitions: SeasonCompetition[],
): NewCupFormErrors {
  const errors: NewCupFormErrors = {};

  if (kind === OTHER_CUP) {
    errors.name = getNewCupNameError(name, competitions);
    errors.prizes = getPrizesError(prizes);
  }

  if (isChoosingClubs && (clubIds.length < MIN_CUP_CLUBS || clubIds.length > MAX_CUP_CLUBS)) {
    errors.clubIds = `Escolha de ${MIN_CUP_CLUBS} a ${MAX_CUP_CLUBS} clubes.`;
  }

  return Object.fromEntries(Object.entries(errors).filter(([, error]) => error !== undefined));
}

/** The same items in a random order. */
export function shuffle<Item>(items: Item[], getRandomNumber: () => number = Math.random): Item[] {
  const shuffledItems = [...items];

  for (let index = shuffledItems.length - 1; index > 0; index -= 1) {
    const otherIndex = Math.floor(getRandomNumber() * (index + 1));
    [shuffledItems[index], shuffledItems[otherIndex]] = [shuffledItems[otherIndex], shuffledItems[index]];
  }

  return shuffledItems;
}

/**
 * Only for a form without errors. The chosen clubs are drawn here, because the server uses the order that it receives;
 * when every club plays, the server draws them.
 */
export function toNewCup({ clubIds, isChoosingClubs, kind, name, prizes, usesSquads }: NewCupFormValues): NewCup {
  return {
    ...(kind === OTHER_CUP ? { name: name.trim(), prizes: toPrizes(prizes), usesSquads } : { name: kind }),
    ...(isChoosingClubs ? { clubIds: shuffle(clubIds) } : {}),
  };
}

/** Only for a form without errors. Only what changed, so that what another admin changed is kept. */
export function getChangedCupRules(cupRules: CupRules, values: CupRulesFormValues): Partial<CupRules> {
  const prizes = toPrizes(values.prizes);
  const isSamePrizes =
    prizes.length === cupRules.prizes.length &&
    prizes.every(({ coins, vipQuantity }, prizeIndex) => {
      const currentPrize = cupRules.prizes[prizeIndex];

      return coins === currentPrize.coins && vipQuantity === currentPrize.vipQuantity;
    });

  return {
    ...(isSamePrizes ? {} : { prizes }),
    ...(values.repeatInNextSeason === cupRules.repeatInNextSeason
      ? {}
      : { repeatInNextSeason: values.repeatInNextSeason }),
    ...(values.usesSquads === cupRules.usesSquads ? {} : { usesSquads: values.usesSquads }),
  };
}

export function hasUnpaidThirdPrize({ clubIds, prizes }: Pick<CupPreview, "clubIds" | "prizes">): boolean {
  return clubIds.length < MIN_CLUBS_WITH_THIRD_PLACE && prizes.length === PLACEMENT_LABELS.length;
}

export function getClubName(clubNames: ClubNames, clubId: string): string {
  return clubNames.get(clubId) ?? "Clube sem nome";
}

/** The phases of the cup, with who plays each match. */
export function getCupPhases(
  rounds: CupPreview["rounds"],
  clubNames: ClubNames,
): { label: string; matchTexts: string[] }[] {
  const phaseLabels = getCupPhaseLabels(rounds);

  return rounds.map(({ matches, slug }) => ({
    label: phaseLabels.get(slug) ?? slug,
    matchTexts: matches.map(({ awayClubId, awayFromMatchIndex, homeClubId, homeFromMatchIndex }) =>
      [
        { clubId: homeClubId, fromMatchIndex: homeFromMatchIndex },
        { clubId: awayClubId, fromMatchIndex: awayFromMatchIndex },
      ]
        .map(({ clubId, fromMatchIndex }) => {
          if (clubId !== null) {
            return getClubName(clubNames, clubId);
          }

          return fromMatchIndex === null ? "A definir" : `Vencedor do jogo ${fromMatchIndex + 1}`;
        })
        .join(" x "),
    ),
  }));
}

function groupByCompetition(rounds: SeasonRound[]): Map<string, SeasonRound[]> {
  const roundsByCompetition = new Map<string, SeasonRound[]>();

  for (const round of rounds) {
    const competitionRounds = roundsByCompetition.get(round.competition.id) ?? [];
    roundsByCompetition.set(round.competition.id, [...competitionRounds, round]);
  }

  return roundsByCompetition;
}

/** How many rounds each competition has, and when, in the order of their first rounds. */
export function getCalendarSummary(rounds: SeasonRound[]): { id: string; text: string }[] {
  return Array.from(groupByCompetition(rounds), ([id, competitionRounds]) => {
    const firstDate = formatBrasiliaLongDate(new Date(competitionRounds[0].date));
    const lastDate = formatBrasiliaLongDate(new Date(competitionRounds[competitionRounds.length - 1].date));

    return {
      id,
      text: `${competitionRounds[0].competition.name}: ${formatCount(competitionRounds.length, "rodada", "rodadas")}, de ${firstDate} a ${lastDate}`,
    };
  });
}

/** One text for each day with a round. */
export function getCalendarTexts(rounds: SeasonRound[]): string[] {
  const phaseLabelsByCompetition = new Map(
    Array.from(groupByCompetition(rounds), ([id, competitionRounds]) => [
      id,
      getCupPhaseLabels(competitionRounds.flatMap(({ cupRound }) => cupRound ?? [])),
    ]),
  );

  return rounds.map(({ competition, cupRound, date, leagueRound }) => {
    const phaseText = cupRound
      ? phaseLabelsByCompetition.get(competition.id)?.get(cupRound.slug)
      : leagueRound === null
        ? null
        : `rodada ${leagueRound}`;

    return `${formatBrasiliaLongDate(new Date(date))}: ${[competition.name, phaseText].filter(Boolean).join(", ")}`;
  });
}
