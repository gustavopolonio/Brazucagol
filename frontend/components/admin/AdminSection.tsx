import type { ReactNode } from "react";

export function AdminSection({
  children,
  headerAction,
  title,
}: Readonly<{
  children: ReactNode;
  headerAction?: ReactNode;
  title: string;
}>) {
  return (
    <section className="min-w-0 rounded-[22px] border border-[var(--homepage-panel-divider)] bg-white/82 p-4 shadow-[0_10px_24px_rgba(73,54,20,0.08)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-black text-[var(--homepage-panel-text-strong)]">{title}</h2>
        {headerAction}
      </div>
      {children}
    </section>
  );
}
