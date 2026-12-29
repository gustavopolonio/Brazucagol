import { INITIAL_NOTIFICATIONS_STATE, useNotificationsStore } from "../stores/notificationsStore.ts";
import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import {
  isPlayerNotification,
  MAX_NOTIFICATIONS,
  type NotificationsApi,
  type PlayerNotification,
} from "./notifications-api.ts";
import { getServerListFailure } from "./server-list.ts";
import type { GameSocketClient } from "./socket-client.ts";

/** Like in `chat-client.ts`: the server sends the notifications some time after it accepts the connection. */
export const RESYNC_DELAY_MILLISECONDS = 1_500;

type CreateNotificationsClientOptions = {
  api: NotificationsApi;
  socketClient: Pick<GameSocketClient, "on">;
};

/** Keeps the notifications store equal to the server between `start()` and `stop()`. */
export function createNotificationsClient({ api, socketClient }: CreateNotificationsClientOptions) {
  // Only the answer of the last request is used.
  let listRequest: symbol | null = null;
  let unreadCountRequest: symbol | null = null;
  let openListCount = 0;
  let removeListeners: (() => void) | null = null;
  let resyncTimer: ReturnType<typeof setTimeout> | undefined;
  let run: AbortController | null = null;

  async function loadUnreadCount(): Promise<void> {
    if (!run) {
      return;
    }

    const request = Symbol("unread count");
    unreadCountRequest = request;

    // After a failure the last known count stays.
    const unreadCount = await api.getUnreadCount(run.signal).catch(() => null);

    if (unreadCountRequest === request) {
      unreadCountRequest = null;

      if (unreadCount !== null) {
        useNotificationsStore.setState({ unreadCount });
      }
    }
  }

  async function loadList(): Promise<void> {
    if (!run) {
      return;
    }

    const request = Symbol("list");
    listRequest = request;

    try {
      const items = await api.getNotifications(run.signal);

      if (listRequest === request) {
        listRequest = null;
        useNotificationsStore.setState({ list: { items, status: "ready" } });
      }
    } catch (error) {
      if (listRequest === request) {
        listRequest = null;

        // The known ones stay on the screen.
        if (useNotificationsStore.getState().list.status !== "ready") {
          useNotificationsStore.setState({
            list: {
              failure: getServerListFailure(error, "Não foi possível carregar os avisos."),
              status: "failed",
            },
          });
        }
      }
    }
  }

  function handleNotificationEvent(notification: unknown) {
    if (!isPlayerNotification(notification)) {
      return;
    }

    const { list } = useNotificationsStore.getState();

    if (list.status === "ready" && !list.items.some(({ id }) => id === notification.id)) {
      useNotificationsStore.setState({
        list: { items: [notification, ...list.items].slice(0, MAX_NOTIFICATIONS), status: "ready" },
      });
    }

    // The answer on the way may not have this notification.
    if (listRequest) {
      void loadList();
    }

    // Not counted here: a count that has just arrived may already have it.
    void loadUnreadCount();
  }

  function resync() {
    void loadUnreadCount();

    if (openListCount > 0) {
      void loadList();
    }
  }

  function handleConnection(isConnected: boolean) {
    clearTimeout(resyncTimer);

    if (isConnected) {
      resyncTimer = setTimeout(resync, RESYNC_DELAY_MILLISECONDS);
    }
  }

  function start(): void {
    if (run) {
      return;
    }

    run = new AbortController();

    const removers = [
      socketClient.on("player:notification", handleNotificationEvent),
      useSocketConnectionStore.subscribe(({ status }, previousConnection) => {
        if (status !== previousConnection.status) {
          handleConnection(status === "connected");
        }
      }),
    ];

    removeListeners = () => removers.forEach((removeListener) => removeListener());
    resync();
    handleConnection(useSocketConnectionStore.getState().status === "connected");
  }

  function stop(): void {
    run?.abort();
    run = null;
    removeListeners?.();
    removeListeners = null;
    clearTimeout(resyncTimer);
    listRequest = null;
    unreadCountRequest = null;
    // Another account may log in without a reload.
    useNotificationsStore.setState(INITIAL_NOTIFICATIONS_STATE);
  }

  /** Loads the list and keeps it updated. Returns the function that closes it. */
  function openList(): () => void {
    openListCount += 1;
    void loadList();

    return () => {
      openListCount -= 1;
    };
  }

  function setReadInList(isRead: (notification: PlayerNotification) => boolean) {
    const { list } = useNotificationsStore.getState();

    if (list.status === "ready") {
      const readAt = new Date().toISOString();

      useNotificationsStore.setState({
        list: {
          items: list.items.map((notification) =>
            notification.readAt === null && isRead(notification) ? { ...notification, readAt } : notification,
          ),
          status: "ready",
        },
      });
    }
  }

  async function markAsRead(notificationId: string): Promise<void> {
    if (!run) {
      return;
    }

    const { signal } = run;
    useNotificationsStore.setState({ hasMarkFailed: false });

    const isMarked = await api.markAsRead(notificationId, signal).then(() => true, () => false);

    if (signal.aborted) {
      return;
    }

    if (!isMarked) {
      useNotificationsStore.setState({ hasMarkFailed: true });
      return;
    }

    setReadInList(({ id }) => id === notificationId);
    // From the server, because another tab may have read some too.
    void loadUnreadCount();
  }

  async function markAllAsRead(): Promise<void> {
    if (!run || useNotificationsStore.getState().isMarkingAll) {
      return;
    }

    const { signal } = run;
    const { list } = useNotificationsStore.getState();
    const markedIds = new Set(list.status === "ready" ? list.items.map(({ id }) => id) : []);
    useNotificationsStore.setState({ hasMarkFailed: false, isMarkingAll: true });

    const isMarked = await api.markAllAsRead(signal).then(() => true, () => false);

    if (signal.aborted) {
      return;
    }

    useNotificationsStore.setState({ hasMarkFailed: !isMarked, isMarkingAll: false });

    if (isMarked) {
      setReadInList(({ id }) => markedIds.has(id));
      // One that arrived meanwhile may be marked or not.
      void loadList();
      void loadUnreadCount();
    }
  }

  return {
    markAllAsRead: () => void markAllAsRead(),
    markAsRead: (notificationId: string) => void markAsRead(notificationId),
    openList,
    reloadList: () => {
      useNotificationsStore.setState({ list: { status: "loading" } });
      void loadList();
    },
    start,
    stop,
  };
}

export type NotificationsClient = ReturnType<typeof createNotificationsClient>;
