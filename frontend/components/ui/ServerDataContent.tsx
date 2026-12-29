import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import type { ServerData } from "@/lib/server-list";

/** Why something could not be loaded, with a button that tries again. */
export function ServerFailure({
  message,
  onReload,
}: Readonly<{
  message: string;
  onReload: () => void;
}>) {
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="w-full" role="alert">
        <InfoBox>{message}</InfoBox>
      </div>
      <Button className="rounded-full px-6 py-3 text-sm font-black" onClick={onReload} variant="primary">
        Tentar novamente
      </Button>
    </div>
  );
}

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
    return <ServerFailure message={content.failure.message} onReload={onReload} />;

  case "ready":
    return children(content.data);
  }
}
