import type { Avatar3dConfig } from "../components/avatar3d/avatar3dConfig.ts";
import { INITIAL_PLAYER_AVATAR_3D_DATA, usePlayerAvatar3dStore } from "../stores/playerAvatar3dStore.ts";
import type { AvatarApi } from "./avatar-api.ts";
import { getServerListFailure, type ServerListFailure } from "./server-list.ts";
import { createServerRefresher } from "./server-refresher.ts";

type CreateAvatarClientOptions = {
  api: Pick<AvatarApi, "equipSavedAvatar" | "getAvatar" | "saveAvatar">;
};

type StartOptions = {
  /** Called when the API answers the load of the avatar with 401 or 403. Such a request is not repeated. */
  onSessionRefused: () => void;
};

/** Keeps the avatar of the logged in player in its store between `start()` and `stop()`. */
export function createAvatarClient({ api }: CreateAvatarClientOptions) {
  let handleSessionRefused = () => {};
  let isStarted = false;
  // Another account may log in while an answer is on its way.
  let sessionNumber = 0;
  let lastChange: Promise<unknown> = Promise.resolve();

  const refresher = createServerRefresher({
    load: (): Promise<{ avatar3dConfig: Avatar3dConfig } | { failure: ServerListFailure }> =>
      api.getAvatar().then(
        (avatar3dConfig) => ({ avatar3dConfig }),
        (error: unknown) => ({ failure: getServerListFailure(error, "Não foi possível carregar o seu avatar.") }),
      ),
    onLoaded: (result) => {
      if ("failure" in result) {
        usePlayerAvatar3dStore.setState({ failure: result.failure });

        if (result.failure.isSessionRefused) {
          handleSessionRefused();
          return null;
        }

        return "retry";
      }

      usePlayerAvatar3dStore.setState({ avatar3dConfig: result.avatar3dConfig, failure: null, isLoaded: true });

      return null;
    },
  });

  /** One change at a time, so that the last one is the same in the server and in the store. */
  function change(sendChange: () => Promise<Avatar3dConfig>): Promise<Avatar3dConfig> {
    const changeSessionNumber = sessionNumber;

    async function sendAndShow(): Promise<Avatar3dConfig> {
      if (changeSessionNumber !== sessionNumber) {
        throw new Error("The session ended before the avatar was changed");
      }

      const avatar3dConfig = await sendChange();

      if (changeSessionNumber === sessionNumber) {
        usePlayerAvatar3dStore.setState({ avatar3dConfig });
      }

      return avatar3dConfig;
    }

    const currentChange = lastChange.then(sendAndShow);
    lastChange = currentChange.catch(() => {});

    return currentChange;
  }

  return {
    /** Puts a saved avatar in use and returns it. Rejects when the API refuses it. */
    equip: (savedAvatarId: string) => change(() => api.equipSavedAvatar(savedAvatarId)),
    /** Loads it again, for a player that asks for it after a failure. */
    reload: (): void => {
      if (isStarted) {
        usePlayerAvatar3dStore.setState({ failure: null });
        refresher.refresh();
      }
    },
    /** Rejects when the API refuses it. The avatar in use then stays as it was. */
    save: (config: Avatar3dConfig) => change(() => api.saveAvatar(config)),
    start: ({ onSessionRefused }: StartOptions): void => {
      if (isStarted) {
        return;
      }

      isStarted = true;
      handleSessionRefused = onSessionRefused;
      usePlayerAvatar3dStore.setState({ ...INITIAL_PLAYER_AVATAR_3D_DATA, isLoaded: false });
      refresher.refresh();
    },
    stop: (): void => {
      isStarted = false;
      sessionNumber += 1;
      refresher.stop();
      usePlayerAvatar3dStore.setState(INITIAL_PLAYER_AVATAR_3D_DATA);
    },
  };
}

export type AvatarClient = ReturnType<typeof createAvatarClient>;
