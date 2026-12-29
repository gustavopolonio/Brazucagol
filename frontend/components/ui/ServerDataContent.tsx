import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import type { ServerData } from "@/lib/server-list";

/** Shows the data, or that it is loading, or why it could not be loaded. */
export function ServerDataContent<Data>({
  children,
  content,
  onReload,
}: Readonly<{
  children: (data: Data) => ReactNode;
  content: ServerData<Data>;
  onReload: () => void;
}>) {
  switch (content.status) {
  case "loading":
    return (
      <p className="p-4 text-center font-bold text-[var(--homepage-panel-text)]" role="status">
        Carregando...
      </p>
    );

  case "failed":
    return (
      <div className="flex flex-col items-center gap-4">
        <div className="w-full" role="alert">
          <InfoBox>{content.failure.message}</InfoBox>
        </div>
        <Button className="rounded-full px-6 py-3 text-sm font-black" onClick={onReload} variant="primary">
          Tentar novamente
        </Button>
      </div>
    );

  case "ready":
    return children(content.data);
  }
}
