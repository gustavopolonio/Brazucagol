"use client";

import { AdminSection } from "@/components/admin/AdminSection";
import { ShareClaimItem } from "@/components/admin/share-claims/ShareClaimItem";
import { useAdminShareClaims } from "@/components/admin/share-claims/useAdminShareClaims";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { ServerFailure } from "@/components/ui/ServerDataContent";
import { ServerListContent } from "@/components/ui/ServerListContent";
import { OFFICIAL_INSTAGRAM_HANDLE } from "@/lib/instagram";

export function ShareClaims() {
  const {
    approveShareClaim,
    feedback,
    isBusy,
    listState: { hasMore, isLoadingMore, isOutdated, list, refresh, reload, showMore },
    rejectShareClaim,
  } = useAdminShareClaims();

  return (
    <AdminSection title="Compartilhamentos no Instagram">
      <div className="space-y-4">
        <p className="text-sm font-semibold text-[var(--homepage-panel-text)]">
          Procure a menção de cada perfil na conta @{OFFICIAL_INSTAGRAM_HANDLE} e confira se o nome do jogador está no
          Story. &quot;Aprovar&quot; entrega 1 VIP de 24 horas, que não expira. &quot;Recusar&quot; não entrega nada, e o
          jogador pode enviar de novo. Um Story dura 24 horas, então comece pelos mais antigos, que vêm primeiro.
        </p>

        {feedback ? <ActionFeedbackBox feedback={feedback} /> : null}

        <ServerListContent emptyMessage="Nenhum compartilhamento para conferir." list={list} onReload={reload}>
          {(claims) => (
            <ul className="space-y-3">
              {claims.map((claim) => (
                <ShareClaimItem
                  claim={claim}
                  isBusy={isBusy}
                  key={claim.id}
                  onApprove={approveShareClaim}
                  onReject={rejectShareClaim}
                />
              ))}
            </ul>
          )}
        </ServerListContent>

        {isOutdated ? (
          <ServerFailure message="Não foi possível atualizar os compartilhamentos." onReload={() => void refresh()} />
        ) : hasMore ? (
          <div className="flex justify-center">
            <Button
              className="rounded-full px-6 py-3 text-sm font-black"
              disabled={isBusy || isLoadingMore}
              onClick={showMore}
              variant="secondary"
            >
              {isLoadingMore ? "Carregando..." : "Ver mais compartilhamentos"}
            </Button>
          </div>
        ) : null}
      </div>
    </AdminSection>
  );
}
