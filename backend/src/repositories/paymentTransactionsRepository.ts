import { and, asc, count, eq, lte } from "drizzle-orm";
import {
  paymentOrders,
  paymentTransactions,
  players,
  type PaymentOrder,
  type PaymentTransaction,
  type Player,
} from "@/db/schema";
import { Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

type PaymentTransactionKey = Pick<PaymentTransaction, "paymentOrderId" | "transactionNsu">;

const transactionTarget = [paymentTransactions.paymentOrderId, paymentTransactions.transactionNsu];

function matchesKey({ paymentOrderId, transactionNsu }: PaymentTransactionKey) {
  return and(
    eq(paymentTransactions.paymentOrderId, paymentOrderId),
    eq(paymentTransactions.transactionNsu, transactionNsu)
  );
}

export async function getPaymentTransaction({
  db,
  ...key
}: PaymentTransactionKey & {
  db: Transaction | DbClient;
}): Promise<PaymentTransaction | null> {
  const rows = await db.select().from(paymentTransactions).where(matchesKey(key)).limit(1);

  return rows[0] ?? null;
}

/** The review of this payment waits until the transaction ends. */
export async function getPaymentTransactionForUpdate({
  db,
  ...key
}: PaymentTransactionKey & { db: Transaction }): Promise<PaymentTransaction | null> {
  const rows = await db
    .select()
    .from(paymentTransactions)
    .where(matchesKey(key))
    .limit(1)
    .for("update");

  return rows[0] ?? null;
}

interface PaymentTransactionsOfOrderProps {
  db: Transaction | DbClient;
  paymentOrderId: string;
}

export async function countPaymentTransactionsOfOrder({
  db,
  paymentOrderId,
}: PaymentTransactionsOfOrderProps): Promise<number> {
  const [{ total }] = await db
    .select({ total: count() })
    .from(paymentTransactions)
    .where(eq(paymentTransactions.paymentOrderId, paymentOrderId));

  return total;
}

export async function hasPaymentInReview({
  db,
  paymentOrderId,
}: PaymentTransactionsOfOrderProps): Promise<boolean> {
  const rows = await db
    .select({ id: paymentTransactions.id })
    .from(paymentTransactions)
    .where(
      and(
        eq(paymentTransactions.paymentOrderId, paymentOrderId),
        eq(paymentTransactions.status, "needs_review")
      )
    )
    .limit(1);

  return rows.length > 0;
}

interface SaveReceivedPaymentTransactionProps extends PaymentTransactionKey {
  db: Transaction;
  invoiceSlug: string;
  nextCheckAt: Date;
}

/** Saves that the provider told about a payment, before it is confirmed. A repeated one changes nothing. */
export async function saveReceivedPaymentTransaction({
  db,
  ...paymentTransaction
}: SaveReceivedPaymentTransactionProps): Promise<void> {
  await db.insert(paymentTransactions).values(paymentTransaction).onConflictDoNothing({
    target: transactionTarget,
  });
}

type ConfirmedPaymentTransaction = PaymentTransactionKey &
  Pick<
    PaymentTransaction,
    "invoiceSlug" | "amountCents" | "paidAmountCents" | "captureMethod" | "reviewedBy"
  > &
  // With the reason why an admin was needed
  (| { status: "credited"; reviewReason: PaymentTransaction["reviewReason"] }
    | { status: "needs_review"; reviewReason: NonNullable<PaymentTransaction["reviewReason"]> }
  );

/** What was decided about a payment that the provider confirmed. */
export async function saveConfirmedPaymentTransaction({
  db,
  confirmedAt,
  ...paymentTransaction
}: ConfirmedPaymentTransaction & { db: Transaction; confirmedAt: Date }): Promise<void> {
  await db
    .insert(paymentTransactions)
    .values({ ...paymentTransaction, nextCheckAt: confirmedAt })
    .onConflictDoUpdate({ target: transactionTarget, set: paymentTransaction });
}

interface ListPaymentTransactionsToCheckProps {
  db: DbClient;
  currentDate: Date;
  limit: number;
}

export async function listPaymentTransactionsToCheck({
  db,
  currentDate,
  limit,
}: ListPaymentTransactionsToCheckProps): Promise<
  Array<PaymentTransaction & Pick<PaymentOrder, "orderNsu">>
> {
  const rows = await db
    .select({ paymentTransaction: paymentTransactions, orderNsu: paymentOrders.orderNsu })
    .from(paymentTransactions)
    .innerJoin(paymentOrders, eq(paymentTransactions.paymentOrderId, paymentOrders.id))
    .where(
      and(
        eq(paymentTransactions.status, "received"),
        lte(paymentTransactions.nextCheckAt, currentDate)
      )
    )
    .orderBy(asc(paymentTransactions.nextCheckAt), asc(paymentTransactions.id))
    .limit(limit);

  return rows.map(({ paymentTransaction, orderNsu }) => ({ ...paymentTransaction, orderNsu }));
}

type UnconfirmedPaymentCheck = Pick<PaymentTransaction, "checksCount" | "nextCheckAt"> & {
  isLastCheck: boolean;
};

/** Changes nothing when the payment was confirmed in the meantime. */
export async function saveUnconfirmedPaymentCheck({
  db,
  paymentTransactionId,
  checksCount,
  nextCheckAt,
  isLastCheck,
}: UnconfirmedPaymentCheck & { db: DbClient; paymentTransactionId: string }): Promise<void> {
  await db
    .update(paymentTransactions)
    .set({
      checksCount,
      nextCheckAt,
      ...(isLastCheck ? { status: "needs_review", reviewReason: "not_confirmed" } : {}),
    })
    .where(
      and(
        eq(paymentTransactions.id, paymentTransactionId),
        eq(paymentTransactions.status, "received")
      )
    );
}

export type PaymentReviewRow = Pick<
  PaymentTransaction,
  | "id"
  | "paymentOrderId"
  | "transactionNsu"
  | "invoiceSlug"
  | "reviewReason"
  | "amountCents"
  | "paidAmountCents"
  | "captureMethod"
  | "createdAt"
> & {
  order: Pick<PaymentOrder, "status" | "amountCents">;
  player: Pick<Player, "id" | "name">;
};

interface ListPaymentReviewsProps {
  db: DbClient;
  limit: number;
  offset: number;
}

/** From the oldest one. */
export async function listPaymentReviews({
  db,
  limit,
  offset,
}: ListPaymentReviewsProps): Promise<PaymentReviewRow[]> {
  return db
    .select({
      id: paymentTransactions.id,
      paymentOrderId: paymentTransactions.paymentOrderId,
      transactionNsu: paymentTransactions.transactionNsu,
      invoiceSlug: paymentTransactions.invoiceSlug,
      reviewReason: paymentTransactions.reviewReason,
      amountCents: paymentTransactions.amountCents,
      paidAmountCents: paymentTransactions.paidAmountCents,
      captureMethod: paymentTransactions.captureMethod,
      createdAt: paymentTransactions.createdAt,
      order: { status: paymentOrders.status, amountCents: paymentOrders.amountCents },
      player: { id: players.id, name: players.name },
    })
    .from(paymentTransactions)
    .innerJoin(paymentOrders, eq(paymentTransactions.paymentOrderId, paymentOrders.id))
    .innerJoin(players, eq(paymentOrders.playerId, players.id))
    .where(eq(paymentTransactions.status, "needs_review"))
    .orderBy(asc(paymentTransactions.createdAt), asc(paymentTransactions.id))
    .limit(limit)
    .offset(offset);
}

export async function countPaymentReviews({ db }: { db: DbClient }): Promise<number> {
  const [{ total }] = await db
    .select({ total: count() })
    .from(paymentTransactions)
    .where(eq(paymentTransactions.status, "needs_review"));

  return total;
}

interface PaymentTransactionByIdProps {
  db: DbClient;
  paymentTransactionId: string;
}

/** Returns false when the payment is not waiting for a review. */
export async function resolvePaymentReview({
  db,
  paymentTransactionId,
  reviewedBy,
}: PaymentTransactionByIdProps & { reviewedBy: string }): Promise<boolean> {
  const rows = await db
    .update(paymentTransactions)
    .set({ status: "resolved", reviewedBy })
    .where(
      and(
        eq(paymentTransactions.id, paymentTransactionId),
        eq(paymentTransactions.status, "needs_review")
      )
    )
    .returning({ id: paymentTransactions.id });

  return rows.length > 0;
}

export async function paymentTransactionExists({
  db,
  paymentTransactionId,
}: PaymentTransactionByIdProps): Promise<boolean> {
  const rows = await db
    .select({ id: paymentTransactions.id })
    .from(paymentTransactions)
    .where(eq(paymentTransactions.id, paymentTransactionId))
    .limit(1);

  return rows.length > 0;
}
