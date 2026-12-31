export type SeasonAdministrationErrorCode =
  | "invalid_season_name"
  | "invalid_clubs"
  | "invalid_cup_rules"
  | "start_in_past"
  | "season_not_found"
  | "competition_not_found"
  | "season_name_taken"
  | "season_would_block_rollover"
  | "season_already_scheduled"
  | "season_already_has_league"
  | "season_already_has_cup"
  | "season_without_single_league"
  | "season_rounds_already_started"
  | "season_not_scheduled"
  | "season_has_payouts"
  | "season_created_by_rollover"
  | "season_already_rolled_over"
  | "cup_already_started"
  | "cup_prizes_already_paid"
  | "season_dates_overlap"
  | "unexpected_clubs_count";

const HTTP_STATUS_BY_CODE: Record<SeasonAdministrationErrorCode, number> = {
  invalid_season_name: 400,
  invalid_clubs: 400,
  invalid_cup_rules: 400,
  start_in_past: 400,
  season_not_found: 404,
  competition_not_found: 404,
  season_name_taken: 409,
  season_would_block_rollover: 409,
  season_already_scheduled: 409,
  season_already_has_league: 409,
  season_already_has_cup: 409,
  season_without_single_league: 409,
  season_rounds_already_started: 409,
  season_not_scheduled: 409,
  season_has_payouts: 409,
  season_created_by_rollover: 409,
  season_already_rolled_over: 409,
  cup_already_started: 409,
  cup_prizes_already_paid: 409,
  season_dates_overlap: 409,
  unexpected_clubs_count: 409,
};

// An expected refusal. Its message is safe to show to the admin, unlike database errors.
export class SeasonAdministrationError extends Error {
  readonly code: SeasonAdministrationErrorCode;
  readonly statusCode: number;

  constructor(code: SeasonAdministrationErrorCode, message: string) {
    super(message);
    this.name = "SeasonAdministrationError";
    this.code = code;
    this.statusCode = HTTP_STATUS_BY_CODE[code];
  }
}
