import { and, count, desc, eq, inArray, lt, ne, or } from "drizzle-orm";
import {
  paymentOrders,
  players,
  type CaptureMethod,
  type PaymentOrder,
  type PaymentOrderStatus,
  type Player,
} from "@/db/schema";
import { Transaction } from "@/lib/drizzle";
import { getPreviousPaymentOrderStatuses } from "@/utils/paymentOrderStatus";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

export type PaymentOrderRow = Pick<
  PaymentOrder,
  | "id"
  | "playerId"
  | "status"
  | "amountCents"
  | "orderNsu"
  | "checkoutUrl"
  | "transactionNsu"
  | "checkoutRequestedAt"
  | "paidAt"
  | "createdAt"
>;

const paymentOrderColumns = {
  id: paymentOrders.id,
  playerId: paymentOrders.playerId,
  status: paymentOrders.status,
  amountCents: paymentOrders.amountCents,
  orderNsu: paymentOrders.orderNsu,
  checkoutUrl: paymentOrders.checkoutUrl,
  transactionNsu: paymentOrders.transactionNsu,
  checkoutRequestedAt: paymentOrders.checkoutRequestedAt,
  paidAt: paymentOrders.paidAt,
  createdAt: paymentOrders.createdAt,
};

// Every update of the status goes through here, so none of them can make a change that does not exist.
function canBecome(status: PaymentOrderStatus, options?: { isApprovedByAdmin: boolean }) {
  return inArray(paymentOrders.status, getPreviousPaymentOrderStatuses(status, options));
}

interface CreatePaymentOrderProps {
  db: Transaction;
  id: string;
  playerId: string;
  buyerEmail: string;
  amountCents: number;
  orderNsu: string;
  cartKey: string;
  redirectUrl: string;
  webhookUrl: string;
  createdAt: Date;
}

/** Returns null when the player already has an open order with the same cart. */
export async function createPaymentOrder({
  db,
  createdAt,
  ...paymentOrder
}: CreatePaymentOrderProps): Promise<PaymentOrderRow | null> {
  const rows = await db
    .insert(paymentOrders)
    .values({ ...paymentOrder, createdAt, checkoutRequestedAt: createdAt })
    .onConflictDoNothing()
    .returning(paymentOrderColumns);

  return rows[0] ?? null;
}

interface GetOpenPaymentOrderByCartKeyProps {
  db: Transaction | DbClient;
  playerId: string;
  cartKey: string;
}

export async function getOpenPaymentOrderByCartKey({
  db,
  playerId,
  cartKey,
}: GetOpenPaymentOrderByCartKeyProps): Promise<PaymentOrderRow | null> {
  const rows = await db
    .select(paymentOrderColumns)
    .from(paymentOrders)
    .where(
      and(
        eq(paymentOrders.playerId, playerId),
        eq(paymentOrders.cartKey, cartKey),
        inArray(paymentOrders.status, ["pending", "checkout_created"])
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

interface GetPaymentOrderByIdProps {
  db: Transaction | DbClient;
  paymentOrderId: string;
}

export async function getPaymentOrderById({
  db,
  paymentOrderId,
}: GetPaymentOrderByIdProps): Promise<PaymentOrderRow | null> {
  const rows = await db
    .select(paymentOrderColumns)
    .from(paymentOrders)
    .where(eq(paymentOrders.id, paymentOrderId))
    .limit(1);

  return rows[0] ?? null;
}

interface GetPaymentOrderByOrderNsuProps {
  db: Transaction | DbClient;
  orderNsu: string;
}

export async function getPaymentOrderByOrderNsu({
  db,
  orderNsu,
}: GetPaymentOrderByOrderNsuProps): Promise<PaymentOrderRow | null> {
  const rows = await db
    .select(paymentOrderColumns)
    .from(paymentOrders)
    .where(eq(paymentOrders.orderNsu, orderNsu))
    .limit(1);

  return rows[0] ?? null;
}

interface GetPaymentOrderByIdForUpdateProps {
  db: Transaction;
  paymentOrderId: string;
}

export async function getPaymentOrderByIdForUpdate({
  db,
  paymentOrderId,
}: GetPaymentOrderByIdForUpdateProps): Promise<PaymentOrderRow | null> {
  const rows = await db
    .select(paymentOrderColumns)
    .from(paymentOrders)
    .where(eq(paymentOrders.id, paymentOrderId))
    .limit(1)
    .for("update");

  return rows[0] ?? null;
}

interface IsPaymentUsedByAnotherOrderProps {
  db: Transaction;
  paymentOrderId: string;
  transactionNsu: string;
  invoiceSlug: string;
}

export async function isPaymentUsedByAnotherOrder({
  db,
  paymentOrderId,
  transactionNsu,
  invoiceSlug,
}: IsPaymentUsedByAnotherOrderProps): Promise<boolean> {
  const rows = await db
    .select({ id: paymentOrders.id })
    .from(paymentOrders)
    .where(
      and(
        ne(paymentOrders.id, paymentOrderId),
        or(
          eq(paymentOrders.transactionNsu, transactionNsu),
          eq(paymentOrders.invoiceSlug, invoiceSlug)
        )
      )
    )
    .limit(1);

  return rows.length > 0;
}

interface ClaimStaleCheckoutRequestProps {
  db: DbClient;
  paymentOrderId: string;
  requestedBefore: Date;
  requestedAt: Date;
}

/** Takes over an order whose checkout was never created. Only one of the requests at the same time gets it. */
export async function claimStaleCheckoutRequest({
  db,
  paymentOrderId,
  requestedBefore,
  requestedAt,
}: ClaimStaleCheckoutRequestProps): Promise<boolean> {
  const rows = await db
    .update(paymentOrders)
    .set({ checkoutRequestedAt: requestedAt })
    .where(
      and(
        eq(paymentOrders.id, paymentOrderId),
        eq(paymentOrders.status, "pending"),
        lt(paymentOrders.checkoutRequestedAt, requestedBefore)
      )
    )
    .returning({ id: paymentOrders.id });

  return rows.length > 0;
}

interface MarkPaymentOrderCheckoutCreatedProps {
  db: DbClient;
  paymentOrderId: string;
  checkoutUrl: string;
}

/** Like every change of status below, returns null when the current status does not allow it. */
export async function markPaymentOrderCheckoutCreated({
  db,
  paymentOrderId,
  checkoutUrl,
}: MarkPaymentOrderCheckoutCreatedProps): Promise<PaymentOrderRow | null> {
  const rows = await db
    .update(paymentOrders)
    .set({ status: "checkout_created", checkoutUrl })
    .where(and(eq(paymentOrders.id, paymentOrderId), canBecome("checkout_created")))
    .returning(paymentOrderColumns);

  return rows[0] ?? null;
}

interface ClosePaymentOrderProps {
  db: DbClient;
  paymentOrderId: string;
  status: Extract<PaymentOrderStatus, "failed" | "cancelled">;
}

export async function closePaymentOrder({
  db,
  paymentOrderId,
  status,
}: ClosePaymentOrderProps): Promise<PaymentOrderRow | null> {
  const rows = await db
    .update(paymentOrders)
    .set({ status })
    .where(and(eq(paymentOrders.id, paymentOrderId), canBecome(status)))
    .returning(paymentOrderColumns);

  return rows[0] ?? null;
}

interface ExpirePaymentOrdersProps {
  db: DbClient;
  createdBefore: Date;
  playerId?: string; // Every player when omitted
}

/** Returns how many orders expired. */
export async function expirePaymentOrders({
  db,
  createdBefore,
  playerId,
}: ExpirePaymentOrdersProps): Promise<number> {
  const rows = await db
    .update(paymentOrders)
    .set({ status: "expired" })
    .where(
      and(
        canBecome("expired"),
        lt(paymentOrders.createdAt, createdBefore),
        playerId ? eq(paymentOrders.playerId, playerId) : undefined
      )
    )
    .returning({ id: paymentOrders.id });

  return rows.length;
}

interface MarkPaymentOrderAsPaidProps {
  db: Transaction;
  paymentOrderId: string;
  invoiceSlug: string;
  transactionNsu: string;
  captureMethod: CaptureMethod | null;
  paidAmountCents: number;
  receiptUrl: string | null;
  paidAt: Date;
  isApprovedByAdmin: boolean;
}

export async function markPaymentOrderAsPaid({
  db,
  paymentOrderId,
  isApprovedByAdmin,
  ...payment
}: MarkPaymentOrderAsPaidProps): Promise<PaymentOrderRow | null> {
  const rows = await db
    .update(paymentOrders)
    .set({ ...payment, status: "paid" })
    .where(and(eq(paymentOrders.id, paymentOrderId), canBecome("paid", { isApprovedByAdmin })))
    .returning(paymentOrderColumns);

  return rows[0] ?? null;
}

interface MarkPaymentOrderAsRefundedProps {
  db: DbClient;
  paymentOrderId: string;
  refundedAt: Date;
}

export async function markPaymentOrderAsRefunded({
  db,
  paymentOrderId,
  refundedAt,
}: MarkPaymentOrderAsRefundedProps): Promise<PaymentOrderRow | null> {
  const rows = await db
    .update(paymentOrders)
    .set({ status: "refunded", refundedAt })
    .where(and(eq(paymentOrders.id, paymentOrderId), canBecome("refunded")))
    .returning(paymentOrderColumns);

  return rows[0] ?? null;
}

export type AdminPaymentOrderRow = Pick<
  PaymentOrder,
  | "id"
  | "status"
  | "amountCents"
  | "paidAmountCents"
  | "captureMethod"
  | "transactionNsu"
  | "invoiceSlug"
  | "createdAt"
  | "paidAt"
  | "refundedAt"
> & { player: Pick<Player, "id" | "name"> };

interface PaymentOrdersFilterProps {
  playerId?: string;
  status?: PaymentOrderStatus;
}

function matchesFilter({ playerId, status }: PaymentOrdersFilterProps) {
  return and(
    playerId ? eq(paymentOrders.playerId, playerId) : undefined,
    status ? eq(paymentOrders.status, status) : undefined
  );
}

interface ListPaymentOrdersForAdminProps extends PaymentOrdersFilterProps {
  db: DbClient;
  limit: number;
  offset: number;
}

export async function listPaymentOrdersForAdmin({
  db,
  limit,
  offset,
  ...filter
}: ListPaymentOrdersForAdminProps): Promise<AdminPaymentOrderRow[]> {
  return db
    .select({
      id: paymentOrders.id,
      status: paymentOrders.status,
      amountCents: paymentOrders.amountCents,
      paidAmountCents: paymentOrders.paidAmountCents,
      captureMethod: paymentOrders.captureMethod,
      transactionNsu: paymentOrders.transactionNsu,
      invoiceSlug: paymentOrders.invoiceSlug,
      createdAt: paymentOrders.createdAt,
      paidAt: paymentOrders.paidAt,
      refundedAt: paymentOrders.refundedAt,
      player: { id: players.id, name: players.name },
    })
    .from(paymentOrders)
    .innerJoin(players, eq(paymentOrders.playerId, players.id))
    .where(matchesFilter(filter))
    .orderBy(desc(paymentOrders.createdAt), desc(paymentOrders.id))
    .limit(limit)
    .offset(offset);
}

export async function countPaymentOrdersForAdmin({
  db,
  ...filter
}: PaymentOrdersFilterProps & { db: DbClient }): Promise<number> {
  const [{ total }] = await db
    .select({ total: count() })
    .from(paymentOrders)
    .where(matchesFilter(filter));

  return total;
}
