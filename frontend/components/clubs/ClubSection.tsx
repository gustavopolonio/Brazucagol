import type { ReactNode } from "react";

/** One block with a title inside a tab of the club. */
export function ClubSection({ children, title }: Readonly<{ children: ReactNode; title: string }>) {
  return (
    <section className="rounded-[22px] border border-[var(--homepage-panel-divider)] bg-white/82 p-4 shadow-[0_10px_24px_rgba(73,54,20,0.08)]">
      <h3 className="mb-4 text-lg font-black text-[var(--homepage-panel-text-strong)]">{title}</h3>
      {children}
    </section>
  );
}
