import type { Avatar3dConfig } from "@/components/avatar3d/avatar3dConfig";
import type { PlayerInvite } from "@/lib/invite-api";
import type { PlayerProfile } from "@/lib/player-profile-api";
import type { ServerData, ServerListFailure } from "@/lib/server-list";
import type { ShareClaim } from "@/lib/share-claims-api";
import type { ActionFeedback } from "@/lib/transfer-messages";

import { isInstagramHandle, toInstagramHandle } from "../../lib/instagram.ts";

export const STORY_FILE_NAME = "brazucagol-story.png";

export const STORY_VIDEO_FILE_NAME = "brazucagol-story.mp4";

export type StoryMedia = "image" | "video";

const DOWNLOADED_TEXTS: Record<StoryMedia, string> = {
  image: "Imagem baixada! Agora abra o Instagram no celular e poste ela no Story.",
  video: "Vídeo baixado! Agora abra o Instagram no celular e poste ele no Story.",
};

type ShareFile = {
  canShareFiles: boolean;
  download: () => void;
  media: StoryMedia;
  share: () => Promise<void>;
};

/** What the image shows about the player. */
export type StoryProfile = Pick<PlayerProfile, "name" | "totalGoals"> & {
  club: Pick<NonNullable<PlayerProfile["club"]>, "logoUrl" | "name" | "role"> | null;
  level: Pick<PlayerProfile["level"], "id" | "name">;
};

export type StoryPlayer = {
  avatar3dConfig: Avatar3dConfig;
  inviteCode: string;
  profile: StoryProfile;
};

type StorySources = {
  avatar: { avatar3dConfig: Avatar3dConfig; failure: ServerListFailure | null; isLoaded: boolean };
  invite: ServerData<PlayerInvite>;
  playerProfile: { failure: ServerListFailure | null; profile: StoryProfile | null };
};

/** The image needs the three answers of the server. A failure only matters while its answer is missing. */
export function getStoryPlayer({ avatar, invite, playerProfile }: StorySources): ServerData<StoryPlayer> {
  const { avatar3dConfig, isLoaded } = avatar;
  const { profile } = playerProfile;

  if (isLoaded && profile && invite.status === "ready") {
    return { data: { avatar3dConfig, inviteCode: invite.data.code, profile }, status: "ready" };
  }

  const failure =
    (isLoaded ? null : avatar.failure) ??
    (profile ? null : playerProfile.failure) ??
    (invite.status === "failed" ? invite.failure : null);

  return failure ? { failure, status: "failed" } : { status: "loading" };
}

/**
 * On a phone, opens the share sheet with the file, where the player chooses Instagram. Without it, downloads the file.
 * `null` when there is nothing to say: the browser shows what happened, also when the player gives up.
 */
export async function shareStory({ canShareFiles, download, media, share }: ShareFile): Promise<ActionFeedback | null> {
  if (canShareFiles) {
    try {
      await share();

      return null;
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return null;
      }
      // Some browsers say that they can share the file and then refuse it.
    }
  }

  download();

  return { text: DOWNLOADED_TEXTS[media], tone: "success" };
}

/** What is wrong with the "@" that was typed, or `undefined`. */
export function getInstagramHandleError(text: string): string | undefined {
  const handle = toInstagramHandle(text);

  if (!handle) {
    return "Escreva o @ do seu Instagram.";
  }

  return isInstagramHandle(handle)
    ? undefined
    : "Este @ não existe no Instagram: use só letras sem acento, números, ponto e _, com até 30 caracteres.";
}

export type ShareClaimView = {
  /** The player can send a claim: the first one, or another one after a rejection. */
  canSend: boolean;
  text: string | null;
  title: string | null;
};

export function getShareClaimView(claim: ShareClaim | null): ShareClaimView {
  switch (claim?.status) {
  case undefined:
    return { canSend: true, text: null, title: null };

  case "pending":
    return {
      canSend: false,
      text: `Recebemos o seu envio de @${claim.instagramHandle}. Um administrador vai conferir o Story. Deixe o perfil público até lá.`,
      title: "Em conferência",
    };

  case "approved":
    return {
      canSend: false,
      text: `O Story de @${claim.instagramHandle} foi aprovado, e você ganhou 1 VIP de 24 horas, que não expira. Ele está no seu inventário.`,
      title: "Aprovado",
    };

  case "rejected":
    return {
      canSend: true,
      text: `O envio de @${claim.instagramHandle} foi recusado.${claim.rejectReason ? ` Motivo: ${claim.rejectReason}` : ""}`,
      title: "Recusado",
    };
  }
}
