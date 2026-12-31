import { env } from "@/env";
import { describeErrorForLog } from "@/lib/errorLogging";
import { runPaymentReconciliationOnce } from "@/services/paymentReconciliation";

let isRunning = false;

async function runTick(): Promise<void> {
  // The provider can take longer than the interval to answer
  if (isRunning) {
    return;
  }

  isRunning = true;

  try {
    await runPaymentReconciliationOnce();
  } catch (error) {
    console.error(`[payment] reconciliation tick failed: ${describeErrorForLog(error)}`);
  } finally {
    isRunning = false;
  }
}

void runTick();
setInterval(() => void runTick(), env.PAYMENT_RECONCILIATION_WORKER_INTERVAL_MS);
