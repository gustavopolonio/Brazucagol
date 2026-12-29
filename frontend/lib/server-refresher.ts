/** After the last one, the last delay is repeated. */
const RETRY_DELAYS_MILLISECONDS = [1_000, 2_000, 5_000, 10_000, 30_000];

type CreateServerRefresherOptions<Value> = {
  load: () => Promise<Value>;
  /** Returns when to load again: in some milliseconds, with the delays of a failure, or never (`null`). */
  onLoaded: (value: Value) => number | "retry" | null;
};

/** Loads a value from the server, again after failures. Only the answer of the last request is used. */
export function createServerRefresher<Value>({ load, onLoaded }: CreateServerRefresherOptions<Value>) {
  let requestNumber = 0;
  let retryCount = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function cancel() {
    requestNumber += 1;

    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function getRetryDelay(): number {
    const delay = RETRY_DELAYS_MILLISECONDS[Math.min(retryCount, RETRY_DELAYS_MILLISECONDS.length - 1)];
    retryCount += 1;
    return delay;
  }

  async function run(): Promise<void> {
    cancel();

    const currentRequestNumber = requestNumber;
    const loaded = await load().then((value) => ({ value }), () => null);

    if (currentRequestNumber !== requestNumber) {
      return;
    }

    const nextLoad = loaded ? onLoaded(loaded.value) : "retry";

    if (nextLoad !== "retry") {
      retryCount = 0;
    }

    if (nextLoad !== null) {
      timer = setTimeout(() => void run(), nextLoad === "retry" ? getRetryDelay() : nextLoad);
    }
  }

  return {
    refresh: () => {
      retryCount = 0;
      void run();
    },
    stop: cancel,
  };
}
