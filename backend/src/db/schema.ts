import {
  pgEnum,
  pgTable,
  timestamp,
  uuid,
  varchar,
  integer,
  text,
  uniqueIndex,
  check,
  boolean,
  index,
  foreignKey,
  jsonb,
} from "drizzle-orm/pg-core";
import { and, isNull, sql } from "drizzle-orm";
import { type StoredCupRules } from "@/config/cupRules";
import { type StoredAvatarConfig } from "@/utils/avatarConfig";
import { type ClubKit } from "@/utils/clubKit";

export const matchTypeEnum = pgEnum("match_type", ["league", "cup", "friendly"]);
export const matchStatusEnum = pgEnum("match_status", ["pending", "in_progress", "finished"]);
export const clubRoleEnum = pgEnum("club_role", [
  "president",
  "vice_president",
  "director",
  "captain",
  "player",
]);
export const competitionTypeEnum = pgEnum("competition_type", ["league", "cup"]);
export const userRoleEnum = pgEnum("user_role", ["user", "admin"]);
export const seasonRecordTypeEnum = pgEnum("season_record_type", ["hour_goals", "round_goals"]);
export const rewardPayoutTypeEnum = pgEnum("reward_payout_type", [
  "hour",
  "round",
  "season_leaderboard",
  "season_record",
  "league_prize",
  "cup_prize",
  "league_match_bonus",
]);
export const shareNetworkEnum = pgEnum("share_network", ["instagram"]);
export const shareClaimStatusEnum = pgEnum("share_claim_status", [
  "pending",
  "approved",
  "rejected",
]);
export const divisionMovementTypeEnum = pgEnum("division_movement_type", ["promoted", "relegated"]);
export const itemTypeEnum = pgEnum("item_type", ["vip", "transfer_pass", "avatar_item"]);
export const itemPricingTypeEnum = pgEnum("item_pricing_type", [
  "coins_only",
  "real_money_only",
  "coins_and_real_money",
]);
export const paymentMethodEnum = pgEnum("payment_method", ["coins", "real_money"]);
export const paymentProviderEnum = pgEnum("payment_provider", ["infinitepay"]);
export const paymentOrderStatusEnum = pgEnum("payment_order_status", [
  "pending",
  "checkout_created",
  "paid",
  "failed",
  "cancelled",
  "expired",
  "refunded",
]);
export const paymentTransactionStatusEnum = pgEnum("payment_transaction_status", [
  "received",
  "credited",
  "needs_review",
  "resolved",
]);
export const paymentReviewReasonEnum = pgEnum("payment_review_reason", [
  "amount_mismatch",
  "paid_below_order_amount",
  "duplicate_payment",
  "used_by_another_order",
  "order_not_open",
  "not_confirmed",
]);
export const captureMethodEnum = pgEnum("capture_method", ["credit_card", "pix"]);
export const clubTransferProposalStatusEnum = pgEnum("club_transfer_proposal_status", [
  "pending",
  "accepted",
  "denied",
  "expired",
  "cancelled",
]);
export const notificationTypeEnum = pgEnum("notification_type", [
  "vip_received",
  "transfer_pass_received",
  "transfer_proposal_received",
  "transfer_proposal_accepted",
  "transfer_proposal_denied",
  "system",
  "achievement_unlocked",
]);

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    emailVerified: boolean("email_verified").default(false).notNull(),

    role: userRoleEnum("role").default("user").notNull(),

    image: text("image"),
    hasPlayer: boolean("has_player").default(false).notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email)]
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("session_token_unique").on(table.token),
    index("session_user_id_idx").on(table.userId),
  ]
);

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("account_user_id_idx").on(table.userId),
    uniqueIndex("account_provider_unique").on(table.providerId, table.accountId),
  ]
);

export const verifications = pgTable(
  "verifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)]
);

export const players = pgTable(
  "players",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    level: integer("level").default(1).notNull(),
    coins: integer("coins").default(0).notNull(),
    vipExpiresAt: timestamp("vip_expires_at", { withTimezone: true }),
    avatar: jsonb("avatar").$type<StoredAvatarConfig>(),
    chatMutedUntil: timestamp("chat_muted_until", { withTimezone: true }),
    // Only for admins: never sent to players. Both are of the last mute, and null after an unmute.
    // The API requires a reason to mute, but older mutes may not have one.
    chatMuteReason: varchar("chat_mute_reason", { length: 300 }),
    // The admin's user: admins have no player.
    chatMutedBy: uuid("chat_muted_by").references(() => users.id, { onDelete: "set null" }),
    // Null until the player opens the invite screen for the first time. See `utils/inviteCode.ts`.
    inviteCode: varchar("invite_code", { length: 12 }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("players_user_id_unique").on(table.userId),
    // "Gol" and "gol" are the same name
    uniqueIndex("players_name_lower_unique")
      .on(sql`lower(${table.name})`)
      .where(isNull(table.deletedAt)),
    uniqueIndex("players_invite_code_unique").on(table.inviteCode),
  ]
);

// One row for each e-mail that created a player with the invite code of another one.
export const playerInvites = pgTable(
  "player_invites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    inviterPlayerId: uuid("inviter_player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    // The row stays when the invited player is erased, because it counts for the limit of rewards.
    invitedPlayerId: uuid("invited_player_id").references(() => players.id, {
      onDelete: "set null",
    }),
    // Of the invited account: an e-mail is invited only once, by anybody, also after its account is deleted
    // and created again. The e-mail itself is never here. See `utils/emailFingerprint.ts`.
    invitedEmailFingerprint: varchar("invited_email_fingerprint", { length: 64 }),
    // Null when the invite gave nothing, usually because the inviter already had every reward.
    rewardedAt: timestamp("rewarded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("player_invites_inviter_player_id_idx").on(table.inviterPlayerId),
    uniqueIndex("player_invites_invited_player_id_unique").on(table.invitedPlayerId),
    uniqueIndex("player_invites_invited_email_fingerprint_unique").on(
      table.invitedEmailFingerprint
    ),
  ]
);

// What a player says that was posted in a social network. An admin checks it, and an approved one gives a reward.
// The unique indexes are what keeps a player, or an Instagram account, from being rewarded twice.
export const playerShareClaims = pgTable(
  "player_share_claims",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    network: shareNetworkEnum("network").default("instagram").notNull(),
    // Without the "@", as the player wrote it
    instagramHandle: varchar("instagram_handle", { length: 30 }).notNull(),
    status: shareClaimStatusEnum("status").default("pending").notNull(),
    // The admin's user: admins have no player.
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    // Shown to the player. Only a rejected claim has it.
    rejectReason: varchar("reject_reason", { length: 300 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("player_share_claims_player_id_idx").on(table.playerId),
    index("player_share_claims_status_created_at_idx").on(table.status, table.createdAt),
    uniqueIndex("player_share_claims_pending_player_unique")
      .on(table.playerId)
      .where(sql`${table.status} = 'pending'`),
    uniqueIndex("player_share_claims_approved_player_unique")
      .on(table.playerId)
      .where(sql`${table.status} = 'approved'`),
    // "Craque" and "craque" are the same account
    uniqueIndex("player_share_claims_instagram_handle_unique")
      .on(sql`lower(${table.instagramHandle})`)
      .where(sql`${table.status} in ('pending', 'approved')`),
  ]
);

export const playerSavedAvatars = pgTable(
  "player_saved_avatars",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 40 }).notNull(),
    config: jsonb("config").$type<StoredAvatarConfig>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("player_saved_avatars_player_id_name_unique").on(table.playerId, table.name),
  ]
);

export const levels = pgTable("levels", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  title: text("title").notNull(),
  iconUrl: text("icon_url").notNull(),
  requiredTotalGoals: integer("required_total_goals").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const seasons = pgTable(
  "seasons",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 50 }).notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    // Set only on seasons created by the season rollover. Unique, so a season is rolled over once.
    previousSeasonId: uuid("previous_season_id"),
    // Extra whole days without rounds before the next season, on top of its earliest possible start.
    nextSeasonDelayDays: integer("next_season_delay_days").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.previousSeasonId],
      foreignColumns: [table.id],
    }).onDelete("set null"),
    uniqueIndex("seasons_previous_season_unique").on(table.previousSeasonId),
    check("seasons_next_season_delay_days_check", sql`${table.nextSeasonDelayDays} >= 0`),
  ]
);

export const seasonPauses = pgTable(
  "season_pauses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    seasonId: uuid("season_id")
      .references(() => seasons.id, { onDelete: "cascade" })
      .notNull(),
    date: timestamp("date", { withTimezone: true }).notNull(),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("season_pauses_season_starts_at_unique").on(table.seasonId, table.date)]
);

export const seasonRecords = pgTable(
  "season_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    seasonId: uuid("season_id")
      .references(() => seasons.id, { onDelete: "cascade" })
      .notNull(),
    type: seasonRecordTypeEnum("type").notNull(),
    recordValue: integer("record_value").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [uniqueIndex("season_records_season_type_unique").on(table.seasonId, table.type)]
);

export const seasonRecordHolders = pgTable(
  "season_record_holders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    seasonRecordId: uuid("season_record_id")
      .references(() => seasonRecords.id, { onDelete: "cascade" })
      .notNull(),
    playerId: uuid("player_id")
      .references(() => players.id, { onDelete: "cascade" })
      .notNull(),
  },
  (table) => [
    uniqueIndex("season_record_holders_record_player_unique").on(
      table.seasonRecordId,
      table.playerId
    ),
  ]
);

// One row per paid reward batch, inserted in the same transaction as the coins/VIP grants.
export const rewardPayouts = pgTable(
  "reward_payouts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    type: rewardPayoutTypeEnum("type").notNull(),
    // hour -> hour key
    // round -> competition id + league round (or cup round id)
    // season_leaderboard -> season id
    // season_record -> season id + record type
    // league_prize -> competition id + division number + placement
    // cup_prize -> competition id + placement
    // league_match_bonus -> match id + club id
    periodKey: varchar("period_key", { length: 255 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("reward_payouts_type_period_unique").on(table.type, table.periodKey)]
);

export const competitions = pgTable("competitions", {
  id: uuid("id").defaultRandom().primaryKey(),
  seasonId: uuid("season_id")
    .references(() => seasons.id, { onDelete: "cascade" })
    .notNull(),
  type: competitionTypeEnum("type").notNull(),
  name: varchar("name", { length: 100 }).notNull(),
  // Cup only. Null in cups created before this column, until backfill-cup-rules runs (see getCupRules)
  cupRules: jsonb("cup_rules").$type<StoredCupRules>(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const leagueDivisions = pgTable(
  "league_divisions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    competitionId: uuid("competition_id")
      .notNull()
      .references(() => competitions.id, { onDelete: "cascade" }),
    divisionNumber: integer("division_number").notNull(),
    name: varchar("name", { length: 50 }).notNull(),
  },
  (table) => [
    check("league_divisions_division_number_check", sql`${table.divisionNumber} BETWEEN 1 AND 4`),
    uniqueIndex("league_divisions_competition_division_unique").on(
      table.competitionId,
      table.divisionNumber
    ),
  ]
);

export const leagueStandings = pgTable(
  "league_standings",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    competitionId: uuid("competition_id")
      .notNull()
      .references(() => competitions.id, { onDelete: "cascade" }),

    divisionId: uuid("division_id")
      .notNull()
      .references(() => leagueDivisions.id, { onDelete: "cascade" }),

    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),

    matchesPlayed: integer("matches_played").notNull().default(0),
    wins: integer("wins").notNull().default(0),
    draws: integer("draws").notNull().default(0),
    defeats: integer("defeats").notNull().default(0),

    goalsFor: integer("goals_for").notNull().default(0),
    goalsAgainst: integer("goals_against").notNull().default(0),

    points: integer("points").notNull().default(0),
  },
  (table) => [
    uniqueIndex("league_standings_unique").on(table.competitionId, table.divisionId, table.clubId),
  ]
);

export const cupRounds = pgTable(
  "cup_rounds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 100 }).notNull(),
    slug: varchar("slug", { length: 50 }).notNull(),
    totalClubs: integer("total_clubs").notNull(),

    // 0 -> Final; 1 -> Semi final ...
    stage: integer("stage").notNull(),
  },
  (table) => [
    uniqueIndex("cup_rounds_stage_unique").on(table.stage),
    uniqueIndex("cup_rounds_total_clubs_unique").on(table.totalClubs),
    uniqueIndex("cup_rounds_slug_unique").on(table.slug),
  ]
);

export const clubs = pgTable(
  "clubs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 100 }).notNull(),
    stadium: varchar("stadium", { length: 100 }),
    city: varchar("city", { length: 100 }),
    region: varchar("region", { length: 100 }),
    logoUrl: varchar("logo_url", { length: 255 }),
    coins: integer("coins").default(0).notNull(),
    primaryColor: text("primary_color").notNull(),
    secondaryColor: text("secondary_color").notNull(),
    // Null: the avatars of the club wear the default kit of the app
    kit: jsonb("kit").$type<ClubKit>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("clubs_name_unique").on(table.name)]
);

export const storeItems = pgTable(
  "store_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    isAvailableInStore: boolean("is_available_in_store").default(false).notNull(),
    type: itemTypeEnum("type").notNull(),
    durationSeconds: integer("duration_seconds"), // only for Vip
    pricingType: itemPricingTypeEnum("pricing_type").notNull(),
    coinPriceCents: integer("coin_price_cents"),
    realMoneyPriceCents: integer("real_money_price_cents"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "store_items_pricing_type_check",
      sql`(
        (${table.pricingType} = 'coins_only' AND ${table.coinPriceCents} IS NOT NULL AND ${table.realMoneyPriceCents} IS NULL)
        OR (${table.pricingType} = 'real_money_only' AND ${table.coinPriceCents} IS NULL AND ${table.realMoneyPriceCents} IS NOT NULL)
        OR (${table.pricingType} = 'coins_and_real_money' AND ${table.coinPriceCents} IS NOT NULL AND ${table.realMoneyPriceCents} IS NOT NULL)
      )`
    ),
  ]
);

// Each row of player_items and club_items is a lot: items of one kind that expire together. A lot
// expires at `expiresAt`, or at the end of the season after `expiresAfterSeasonId` (that date is not
// stored because it is only known when the next season is scheduled, and can still change), or never
// when both are null. Only VIPs given as prizes expire.
export const playerItems = pgTable(
  "player_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => storeItems.id, { onDelete: "cascade" }),
    quantity: integer("quantity").default(1).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    expiresAfterSeasonId: uuid("expires_after_season_id").references(() => seasons.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    // One index for each way to expire. Two null dates are never the same for a unique index.
    uniqueIndex("player_items_never_expires_unique")
      .on(table.playerId, table.itemId)
      .where(and(isNull(table.expiresAt), isNull(table.expiresAfterSeasonId))),
    uniqueIndex("player_items_expires_at_unique").on(table.playerId, table.itemId, table.expiresAt),
    uniqueIndex("player_items_expires_after_season_unique").on(
      table.playerId,
      table.itemId,
      table.expiresAfterSeasonId
    ),
    check(
      "player_items_single_expiry_check",
      sql`${table.expiresAt} IS NULL OR ${table.expiresAfterSeasonId} IS NULL`
    ),
  ]
);

export const clubItems = pgTable(
  "club_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => storeItems.id, { onDelete: "cascade" }),
    quantity: integer("quantity").default(1).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    expiresAfterSeasonId: uuid("expires_after_season_id").references(() => seasons.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    // One index for each way to expire. Two null dates are never the same for a unique index.
    uniqueIndex("club_items_never_expires_unique")
      .on(table.clubId, table.itemId)
      .where(and(isNull(table.expiresAt), isNull(table.expiresAfterSeasonId))),
    uniqueIndex("club_items_expires_at_unique").on(table.clubId, table.itemId, table.expiresAt),
    uniqueIndex("club_items_expires_after_season_unique").on(
      table.clubId,
      table.itemId,
      table.expiresAfterSeasonId
    ),
    check(
      "club_items_single_expiry_check",
      sql`${table.expiresAt} IS NULL OR ${table.expiresAfterSeasonId} IS NULL`
    ),
  ]
);

export const itemPurchaseLogs = pgTable(
  "item_purchase_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => storeItems.id, { onDelete: "cascade" }),
    playerId: uuid("player_id").references(() => players.id, { onDelete: "cascade" }),
    clubId: uuid("club_id").references(() => clubs.id, { onDelete: "cascade" }),
    // Only for real money. Unique, so the database refuses to credit an item of an order twice.
    paymentOrderItemId: uuid("payment_order_item_id"),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    unitPrice: integer("unit_price").notNull(),
    quantity: integer("quantity").default(1).notNull(),
    purchasedAt: timestamp("purchased_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("item_purchase_logs_payment_order_item_unique").on(table.paymentOrderItemId),
    // Named here because Postgres cuts the default name, and then every push creates it again
    foreignKey({
      name: "item_purchase_logs_payment_order_item_fk",
      columns: [table.paymentOrderItemId],
      foreignColumns: [paymentOrderItems.id],
    }).onDelete("set null"),
    check(
      "item_purchase_logs_owner_check",
      sql`(
        (${table.playerId} IS NULL AND ${table.clubId} IS NOT NULL)
        OR (${table.playerId} IS NOT NULL AND ${table.clubId} IS NULL)
      )`
    ),
  ]
);

export const paymentOrders = pgTable(
  "payment_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    provider: paymentProviderEnum("provider").default("infinitepay").notNull(),
    status: paymentOrderStatusEnum("status").default("pending").notNull(),
    buyerEmail: varchar("buyer_email", { length: 255 }).notNull(),
    amountCents: integer("amount_cents").notNull(),
    orderNsu: varchar("order_nsu", { length: 255 }).notNull(),
    // Hash of the items, quantities and prices. Empty in the orders from before it existed.
    cartKey: varchar("cart_key", { length: 64 }),
    checkoutUrl: text("checkout_url"),
    redirectUrl: text("redirect_url"),
    webhookUrl: text("webhook_url"),
    invoiceSlug: varchar("invoice_slug", { length: 255 }),
    transactionNsu: varchar("transaction_nsu", { length: 255 }),
    captureMethod: captureMethodEnum("capture_method"),
    paidAmountCents: integer("paid_amount_cents"),
    receiptUrl: text("receipt_url"),
    providerPayload: jsonb("provider_payload").$type<Record<string, unknown>>(),
    checkoutRequestedAt: timestamp("checkout_requested_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    // A repeated purchase request finds the open order instead of creating another one.
    uniqueIndex("payment_orders_open_cart_unique")
      .on(table.playerId, table.cartKey)
      .where(sql`${table.status} in ('pending', 'checkout_created')`),
    uniqueIndex("payment_orders_order_nsu_unique").on(table.orderNsu),
    uniqueIndex("payment_orders_invoice_slug_unique").on(table.invoiceSlug),
    uniqueIndex("payment_orders_transaction_nsu_unique").on(table.transactionNsu),
    index("payment_orders_player_id_idx").on(table.playerId),
    index("payment_orders_status_idx").on(table.status),
    check("payment_orders_amount_positive_check", sql`${table.amountCents} > 0`),
  ]
);

export const paymentOrderItems = pgTable(
  "payment_order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    paymentOrderId: uuid("payment_order_id")
      .notNull()
      .references(() => paymentOrders.id, { onDelete: "cascade" }),
    storeItemId: uuid("store_item_id")
      .notNull()
      .references(() => storeItems.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    amountCents: integer("amount_cents").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("payment_order_items_order_item_unique").on(
      table.paymentOrderId,
      table.storeItemId
    ),
    index("payment_order_items_order_id_idx").on(table.paymentOrderId),
    check("payment_order_items_quantity_positive_check", sql`${table.quantity} > 0`),
    check("payment_order_items_unit_price_positive_check", sql`${table.unitPriceCents} > 0`),
    check("payment_order_items_amount_positive_check", sql`${table.amountCents} > 0`),
  ]
);

// The payments that the provider told about. An order is credited by at most one of them. The others are
// kept to be checked again (`received`) or to be solved by an admin (`needs_review`).
export const paymentTransactions = pgTable(
  "payment_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    paymentOrderId: uuid("payment_order_id")
      .notNull()
      .references(() => paymentOrders.id, { onDelete: "cascade" }),
    transactionNsu: varchar("transaction_nsu", { length: 255 }).notNull(),
    invoiceSlug: varchar("invoice_slug", { length: 255 }).notNull(),
    status: paymentTransactionStatusEnum("status").default("received").notNull(),
    reviewReason: paymentReviewReasonEnum("review_reason"),
    // What the provider confirmed. Empty until then.
    amountCents: integer("amount_cents"),
    paidAmountCents: integer("paid_amount_cents"),
    captureMethod: captureMethodEnum("capture_method"),
    checksCount: integer("checks_count").default(0).notNull(),
    nextCheckAt: timestamp("next_check_at", { withTimezone: true }).notNull(),
    // The user of the admin who credited or resolved it: admins have no player.
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("payment_transactions_order_transaction_unique").on(
      table.paymentOrderId,
      table.transactionNsu
    ),
    uniqueIndex("payment_transactions_credited_order_unique")
      .on(table.paymentOrderId)
      .where(sql`${table.status} = 'credited'`),
    index("payment_transactions_status_next_check_idx").on(table.status, table.nextCheckAt),
  ]
);

export const itemUsageLogs = pgTable(
  "item_usage_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => storeItems.id, { onDelete: "cascade" }),
    playerId: uuid("player_id").references(() => players.id, { onDelete: "cascade" }),
    clubId: uuid("club_id").references(() => clubs.id, { onDelete: "cascade" }),
    quantityUsed: integer("quantity_used").default(1).notNull(),
    reason: text("reason").notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "item_usage_logs_owner_check",
      sql`(
        (${table.playerId} IS NULL AND ${table.clubId} IS NOT NULL)
        OR (${table.playerId} IS NOT NULL AND ${table.clubId} IS NULL)
      )`
    ),
  ]
);

export const itemTransferLogs = pgTable(
  "item_transfer_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => storeItems.id, { onDelete: "cascade" }),
    fromClubId: uuid("from_club_id").references(() => clubs.id, { onDelete: "cascade" }),
    fromPlayerId: uuid("from_player_id").references(() => players.id, { onDelete: "cascade" }),
    toClubId: uuid("to_club_id").references(() => clubs.id, { onDelete: "cascade" }),
    toPlayerId: uuid("to_player_id").references(() => players.id, { onDelete: "cascade" }),
    quantity: integer("quantity").default(1).notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "item_transfer_logs_sender_check",
      sql`(
        (${table.fromClubId} IS NOT NULL AND ${table.fromPlayerId} IS NULL)
        OR (${table.fromClubId} IS NULL AND ${table.fromPlayerId} IS NOT NULL)
      )`
    ),
    check(
      "item_transfer_logs_receiver_check",
      sql`(
        (${table.toClubId} IS NOT NULL AND ${table.toPlayerId} IS NULL)
        OR (${table.toClubId} IS NULL AND ${table.toPlayerId} IS NOT NULL)
      )`
    ),
    check("item_transfer_logs_quantity_positive_check", sql`${table.quantity} > 0`),
    check(
      "item_transfer_logs_no_self_transfer_check",
      sql`(
        (${table.fromPlayerId} IS NULL OR ${table.toPlayerId} IS NULL OR ${table.fromPlayerId} <> ${table.toPlayerId})
        AND
        (${table.fromClubId} IS NULL OR ${table.toClubId} IS NULL OR ${table.fromClubId} <> ${table.toClubId})
      )`
    ),
  ]
);

export const clubTransferProposals = pgTable(
  "club_transfer_proposals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    proposerClubId: uuid("proposer_club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    targetPlayerCurrentClubId: uuid("target_player_current_club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    actorPlayerId: uuid("actor_player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    targetPlayerId: uuid("target_player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    transferPassItemId: uuid("transfer_pass_item_id")
      .notNull()
      .references(() => storeItems.id, { onDelete: "cascade" }),
    status: clubTransferProposalStatusEnum("status").default("pending").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "club_transfer_proposals_club_distinct_check",
      sql`${table.proposerClubId} <> ${table.targetPlayerCurrentClubId}`
    ),
    check(
      "club_transfer_proposals_player_distinct_check",
      sql`${table.actorPlayerId} <> ${table.targetPlayerId}`
    ),
    uniqueIndex("club_transfer_proposals_pending_unique")
      .on(table.proposerClubId, table.targetPlayerId)
      .where(sql`${table.status} = 'pending'`),
  ]
);

export const matches = pgTable(
  "matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    competitionId: uuid("competition_id").references(() => competitions.id, {
      onDelete: "cascade",
    }),
    divisionId: uuid("division_id").references(() => leagueDivisions.id, {
      onDelete: "set null",
    }), // League only
    leagueRound: integer("league_round"), // League only

    cupRoundId: uuid("cup_round_id").references(() => cupRounds.id, {
      onDelete: "set null",
    }), // Cup only

    clubHomeId: uuid("club_home_id").references(() => clubs.id, { onDelete: "cascade" }),
    clubAwayId: uuid("club_away_id").references(() => clubs.id, { onDelete: "cascade" }),

    homeFromMatchId: uuid("home_from_match_id"), // Cup only (bracket)
    awayFromMatchId: uuid("away_from_match_id"), // Cup only (bracket)
    bracketPosition: integer("bracket_position"), // Cup only (0-based match order inside the cup round)

    // Cup only. The match between the two semifinal losers, stored in the cup round of the final
    isThirdPlace: boolean("is_third_place").default(false).notNull(),

    winnerClubId: uuid("winner_club_id").references(() => clubs.id),

    type: matchTypeEnum("type").notNull(),
    status: matchStatusEnum("status").default("pending").notNull(),

    homeGoals: integer("home_goals").default(0).notNull(),
    awayGoals: integer("away_goals").default(0).notNull(),
    date: timestamp("date", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.homeFromMatchId],
      foreignColumns: [table.id],
    }),
    foreignKey({
      columns: [table.awayFromMatchId],
      foreignColumns: [table.id],
    }),
    uniqueIndex("matches_competition_third_place_unique")
      .on(table.competitionId)
      .where(sql`${table.isThirdPlace}`),
  ]
);

export const competitionClubs = pgTable(
  "competition_clubs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    competitionId: uuid("competition_id")
      .notNull()
      .references(() => competitions.id, { onDelete: "cascade" }),
    divisionId: uuid("division_id").references(() => leagueDivisions.id, {
      onDelete: "set null",
    }),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("competition_clubs_competition_club_unique").on(table.competitionId, table.clubId),
  ]
);

// Clubs that changed division when a season was rolled over. Clubs that stayed have no row.
export const clubDivisionMovements = pgTable(
  "club_division_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    // The season that ended, whose final standings caused the movement
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    type: divisionMovementTypeEnum("type").notNull(),
    fromDivisionNumber: integer("from_division_number").notNull(),
    toDivisionNumber: integer("to_division_number").notNull(),
    finalPosition: integer("final_position").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("club_division_movements_season_club_unique").on(table.seasonId, table.clubId),
  ]
);

export const clubMembers = pgTable(
  "club_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    role: clubRoleEnum("role").default("player").notNull(),
    nextClubId: uuid("next_club_id").references(() => clubs.id, { onDelete: "set null" }), // Transfer waiting for the current round to end
    joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow().notNull(),
    presidentAppointedAt: timestamp("president_appointed_at", { withTimezone: true }), // Last time this member became president
    leftAt: timestamp("left_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("club_members_player_active_unique").on(table.playerId).where(isNull(table.leftAt)),
    // Finds the club a player joined after leaving another (transferMovementsRepository)
    index("club_members_player_id_left_at_idx").on(table.playerId, table.leftAt),
  ]
);

// Players picked by a club for a cup with squads (see services/cup/squad.ts). A club without rows has
// an empty squad. Rows are removed when the player leaves the club.
export const cupSquadPlayers = pgTable(
  "cup_squad_players",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    competitionId: uuid("competition_id")
      .notNull()
      .references(() => competitions.id, { onDelete: "cascade" }),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    // Also serves the lookup made on every goal of a cup match
    uniqueIndex("cup_squad_players_competition_club_player_unique").on(
      table.competitionId,
      table.clubId,
      table.playerId
    ),
    index("cup_squad_players_player_id_idx").on(table.playerId),
  ]
);

export const clubChatMessages = pgTable(
  "club_chat_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    // The admin's user: admins have no player.
    deletedBy: uuid("deleted_by").references(() => users.id, { onDelete: "set null" }),
  },
  (table) => [
    index("club_chat_messages_club_created_at_idx").on(table.clubId, table.createdAt, table.id),
  ]
);

export const globalChatMessages = pgTable(
  "global_chat_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    senderPlayerId: uuid("sender_player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    body: varchar("body", { length: 500 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    // The admin's user: admins have no player.
    deletedBy: uuid("deleted_by").references(() => users.id, { onDelete: "set null" }),
  },
  (table) => [index("global_chat_messages_created_at_idx").on(table.createdAt, table.id)]
);

export const playerPrivateMessages = pgTable(
  "player_private_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    senderPlayerId: uuid("sender_player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    recipientPlayerId: uuid("recipient_player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    body: varchar("body", { length: 500 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "player_private_messages_not_self_check",
      sql`${table.senderPlayerId} <> ${table.recipientPlayerId}`
    ),
    index("player_private_messages_conversation_idx").on(
      table.senderPlayerId,
      table.recipientPlayerId,
      table.createdAt
    ),
    index("player_private_messages_recipient_read_at_idx").on(
      table.recipientPlayerId,
      table.readAt
    ),
  ]
);

export const playerNotifications = pgTable(
  "player_notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    type: notificationTypeEnum("type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("player_notifications_player_id_idx").on(table.playerId),
    index("player_notifications_player_read_at_idx").on(table.playerId, table.readAt),
  ]
);

// `publishedAt` is null for a draft and in the future for a scheduled post.
// `publishedAt` and `createdAt` have millisecond precision, so the JavaScript dates used as pagination
// cursors are exact.
export const newsPosts = pgTable(
  "news_posts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: varchar("title", { length: 150 }).notNull(),
    summary: varchar("summary", { length: 300 }),
    body: text("body").notNull(),
    coverImageUrl: varchar("cover_image_url", { length: 500 }),
    authorUserId: uuid("author_user_id").references(() => users.id, { onDelete: "set null" }),
    publishedAt: timestamp("published_at", { withTimezone: true, precision: 3 }),
    // When the "news published" event was sent. Null while it still has to be sent.
    publishedEventSentAt: timestamp("published_event_sent_at", {
      withTimezone: true,
      precision: 3,
    }),
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [index("news_posts_published_at_id_idx").on(table.publishedAt, table.id)]
);

export const playerRoundStats = pgTable(
  "player_round_stats",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    autoGoal: integer("auto_goal").default(0).notNull(),
    autoGoalAttempts: integer("auto_goal_attempts").default(0).notNull(),
    penaltyGoal: integer("penalty_goal").default(0).notNull(),
    penaltyAttempts: integer("penalty_attempts").default(0).notNull(),
    freeKickGoal: integer("free_kick_goal").default(0).notNull(),
    freeKickAttempts: integer("free_kick_attempts").default(0).notNull(),
    trailGoal: integer("trail_goal").default(0).notNull(),
    trailAttempts: integer("trail_attempts").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("player_round_stats_player_match_unique").on(table.playerId, table.matchId),
  ]
);

export const playerTotalStats = pgTable("player_total_stats", {
  id: uuid("id").defaultRandom().primaryKey(),
  playerId: uuid("player_id")
    .notNull()
    .references(() => players.id, { onDelete: "cascade" }),
  autoGoal: integer("auto_goal").default(0).notNull(),
  autoGoalAttempts: integer("auto_goal_attempts").default(0).notNull(),
  penaltyGoal: integer("penalty_goal").default(0).notNull(),
  penaltyAttempts: integer("penalty_attempts").default(0).notNull(),
  freeKickGoal: integer("free_kick_goal").default(0).notNull(),
  freeKickAttempts: integer("free_kick_attempts").default(0).notNull(),
  trailGoal: integer("trail_goal").default(0).notNull(),
  trailAttempts: integer("trail_attempts").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const achievements = pgTable("achievements", {
  code: varchar("code", { length: 50 }).primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description").notNull(),
  iconKey: varchar("icon_key", { length: 100 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const playerAchievements = pgTable(
  "player_achievements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    achievementCode: varchar("achievement_code", { length: 50 })
      .notNull()
      .references(() => achievements.code, { onDelete: "cascade" }),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("player_achievements_player_achievement_unique").on(
      table.playerId,
      table.achievementCode
    ),
  ]
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Player = typeof players.$inferSelect;
export type NewPlayer = typeof players.$inferInsert;
export type PlayerSavedAvatar = typeof playerSavedAvatars.$inferSelect;
export type NewPlayerSavedAvatar = typeof playerSavedAvatars.$inferInsert;
export type PlayerInvite = typeof playerInvites.$inferSelect;
export type NewPlayerInvite = typeof playerInvites.$inferInsert;
export type PlayerShareClaim = typeof playerShareClaims.$inferSelect;
export type NewPlayerShareClaim = typeof playerShareClaims.$inferInsert;
export type ShareClaimStatus = PlayerShareClaim["status"];
export type AuthUser = typeof users.$inferSelect;
export type NewAuthUser = typeof users.$inferInsert;
export type AuthSession = typeof sessions.$inferSelect;
export type NewAuthSession = typeof sessions.$inferInsert;
export type AuthAccount = typeof accounts.$inferSelect;
export type NewAuthAccount = typeof accounts.$inferInsert;
export type AuthVerification = typeof verifications.$inferSelect;
export type NewAuthVerification = typeof verifications.$inferInsert;
export type Level = typeof levels.$inferSelect;
export type NewLevel = typeof levels.$inferInsert;
export type Season = typeof seasons.$inferSelect;
export type NewSeason = typeof seasons.$inferInsert;
export type SeasonPause = typeof seasonPauses.$inferSelect;
export type NewSeasonPause = typeof seasonPauses.$inferInsert;
export type SeasonRecord = typeof seasonRecords.$inferSelect;
export type NewSeasonRecord = typeof seasonRecords.$inferInsert;
export type SeasonRecordType = (typeof seasonRecordTypeEnum.enumValues)[number];
export type RewardPayoutType = (typeof rewardPayoutTypeEnum.enumValues)[number];
export type ItemType = (typeof itemTypeEnum.enumValues)[number];
export type ItemPricingType = (typeof itemPricingTypeEnum.enumValues)[number];
export type PaymentMethod = (typeof paymentMethodEnum.enumValues)[number];
export type PaymentProvider = (typeof paymentProviderEnum.enumValues)[number];
export type PaymentOrderStatus = (typeof paymentOrderStatusEnum.enumValues)[number];
export type PaymentTransactionStatus = (typeof paymentTransactionStatusEnum.enumValues)[number];
export type PaymentReviewReason = (typeof paymentReviewReasonEnum.enumValues)[number];
export type CaptureMethod = (typeof captureMethodEnum.enumValues)[number];
export type ClubTransferProposalStatus = (typeof clubTransferProposalStatusEnum.enumValues)[number];
export type NotificationType = (typeof notificationTypeEnum.enumValues)[number];
export type SeasonRecordHolder = typeof seasonRecordHolders.$inferSelect;
export type NewSeasonRecordHolder = typeof seasonRecordHolders.$inferInsert;
export type Competition = typeof competitions.$inferSelect;
export type NewCompetition = typeof competitions.$inferInsert;
export type LeagueDivision = typeof leagueDivisions.$inferSelect;
export type NewLeagueDivision = typeof leagueDivisions.$inferInsert;
export type LeagueStanding = typeof leagueStandings.$inferSelect;
export type NewLeagueStanding = typeof leagueStandings.$inferInsert;
export type CupRound = typeof cupRounds.$inferSelect;
export type NewCupRound = typeof cupRounds.$inferInsert;
export type Club = typeof clubs.$inferSelect;
export type NewClub = typeof clubs.$inferInsert;
export type Match = typeof matches.$inferSelect;
export type NewMatch = typeof matches.$inferInsert;
export type StoreItem = typeof storeItems.$inferSelect;
export type NewStoreItem = typeof storeItems.$inferInsert;
export type PlayerItem = typeof playerItems.$inferSelect;
export type NewPlayerItem = typeof playerItems.$inferInsert;
export type ClubItem = typeof clubItems.$inferSelect;
export type NewClubItem = typeof clubItems.$inferInsert;
export type ItemPurchaseLog = typeof itemPurchaseLogs.$inferSelect;
export type NewItemPurchaseLog = typeof itemPurchaseLogs.$inferInsert;
export type PaymentOrder = typeof paymentOrders.$inferSelect;
export type NewPaymentOrder = typeof paymentOrders.$inferInsert;
export type PaymentOrderItem = typeof paymentOrderItems.$inferSelect;
export type NewPaymentOrderItem = typeof paymentOrderItems.$inferInsert;
export type PaymentTransaction = typeof paymentTransactions.$inferSelect;
export type ItemUsageLog = typeof itemUsageLogs.$inferSelect;
export type NewItemUsageLog = typeof itemUsageLogs.$inferInsert;
export type ItemTransferLog = typeof itemTransferLogs.$inferSelect;
export type NewItemTransferLog = typeof itemTransferLogs.$inferInsert;
export type ClubTransferProposal = typeof clubTransferProposals.$inferSelect;
export type NewClubTransferProposal = typeof clubTransferProposals.$inferInsert;
export type CompetitionClub = typeof competitionClubs.$inferSelect;
export type NewCompetitionClub = typeof competitionClubs.$inferInsert;
export type ClubDivisionMovement = typeof clubDivisionMovements.$inferSelect;
export type NewClubDivisionMovement = typeof clubDivisionMovements.$inferInsert;
export type ClubMember = typeof clubMembers.$inferSelect;
export type NewClubMember = typeof clubMembers.$inferInsert;
export type CupSquadPlayer = typeof cupSquadPlayers.$inferSelect;
export type NewCupSquadPlayer = typeof cupSquadPlayers.$inferInsert;
export type ClubChatMessage = typeof clubChatMessages.$inferSelect;
export type NewClubChatMessage = typeof clubChatMessages.$inferInsert;
export type GlobalChatMessage = typeof globalChatMessages.$inferSelect;
export type NewGlobalChatMessage = typeof globalChatMessages.$inferInsert;
export type PlayerPrivateMessage = typeof playerPrivateMessages.$inferSelect;
export type NewPlayerPrivateMessage = typeof playerPrivateMessages.$inferInsert;
export type PlayerNotification = typeof playerNotifications.$inferSelect;
export type NewPlayerNotification = typeof playerNotifications.$inferInsert;
export type NewsPost = typeof newsPosts.$inferSelect;
export type NewNewsPost = typeof newsPosts.$inferInsert;
export type PlayerRoundStat = typeof playerRoundStats.$inferSelect;
export type NewPlayerRoundStat = typeof playerRoundStats.$inferInsert;
export type PlayerTotalStat = typeof playerTotalStats.$inferSelect;
export type NewPlayerTotalStat = typeof playerTotalStats.$inferInsert;
export type Achievement = typeof achievements.$inferSelect;
export type NewAchievement = typeof achievements.$inferInsert;
export type PlayerAchievement = typeof playerAchievements.$inferSelect;
export type NewPlayerAchievement = typeof playerAchievements.$inferInsert;

export const schema = {
  users,
  accounts,
  sessions,
  verifications,
  players,
  playerSavedAvatars,
  playerInvites,
  playerShareClaims,
  clubs,
  clubMembers,
  levels,
  seasons,
  seasonRecords,
  seasonRecordHolders,
  competitions,
  leagueDivisions,
  cupRounds,
  storeItems,
  playerItems,
  clubItems,
  itemPurchaseLogs,
  paymentOrders,
  paymentOrderItems,
  paymentTransactions,
  itemUsageLogs,
  itemTransferLogs,
  clubTransferProposals,
  matches,
  competitionClubs,
  clubDivisionMovements,
  cupSquadPlayers,
  clubChatMessages,
  globalChatMessages,
  playerPrivateMessages,
  playerNotifications,
  newsPosts,
  playerRoundStats,
  playerTotalStats,
  achievements,
  playerAchievements,
};
