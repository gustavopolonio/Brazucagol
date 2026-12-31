import type { PlayerInvite } from "@/lib/invite-api";
import type { ActionFeedback } from "@/lib/transfer-messages";

const SHARE_TITLE = "BrazucaGOL";
const SHARE_TEXT = "Vem jogar BrazucaGOL comigo! Crie o seu jogador pelo meu link:";

/** How many friends used the link, and if the next one still gives a VIP. */
export function getInvitedText({ invitedCount, maxRewards, rewardedCount }: PlayerInvite): string {
  if (invitedCount === 0) {
    return "Nenhum amigo entrou pelo seu link ainda.";
  }

  const invitedText = invitedCount === 1 ? "1 amigo entrou pelo seu link." : `${invitedCount} amigos entraram pelo seu link.`;

  return rewardedCount >= maxRewards
    ? `${invitedText} Você já ganhou todas as recompensas: os próximos convites não dão VIP.`
    : invitedText;
}

/** `clipboard` is `undefined` when the page is not in a safe address (https or localhost). */
export async function copyInviteLink(
  link: string,
  clipboard: Pick<Clipboard, "writeText"> | undefined,
): Promise<ActionFeedback> {
  try {
    if (!clipboard) {
      throw new Error("The browser has no clipboard");
    }

    await clipboard.writeText(link);
    return { text: "Link copiado!", tone: "success" };
  } catch {
    return { text: "Não foi possível copiar. Selecione o link e copie.", tone: "error" };
  }
}

/** `null` when there is nothing to say: the browser shows what happened, also when the player gives up. */
export async function shareInviteLink(
  link: string,
  share: (data: ShareData) => Promise<void>,
): Promise<ActionFeedback | null> {
  try {
    await share({ text: SHARE_TEXT, title: SHARE_TITLE, url: link });
    return null;
  } catch (error) {
    return error instanceof Error && error.name === "AbortError"
      ? null
      : { text: "Não foi possível compartilhar. Copie o link.", tone: "error" };
  }
}
