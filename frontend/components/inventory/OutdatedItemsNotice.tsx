import { ServerFailure } from "@/components/ui/ServerDataContent";

/** Above the items that stay on the screen when they could not be loaded again. */
export function OutdatedItemsNotice({
  isOutdated,
  onRefresh,
}: Readonly<{
  isOutdated: boolean;
  onRefresh: () => void;
}>) {
  return isOutdated ? (
    <div className="pb-4">
      <ServerFailure
        message="Não foi possível atualizar os itens. Os que aparecem aqui podem já ter vencido ou sido usados."
        onReload={onRefresh}
      />
    </div>
  ) : null;
}
