"use client";

import { usePathname, useRouter } from "next/navigation";

import { PanelCard } from "@/components/layout/PanelCard";
import type { MenuItem } from "@/components/layout/layoutTypes";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { ChevronRight } from "lucide-react";

const menuItems: MenuItem[] = [
  { label: "Início", href: "/" },
  { label: "Loja", href: "/loja" },
  { label: "Rodadas", href: "/rodadas" },
  { label: "Notícias", href: "/noticias" },
  { label: "Níveis", href: "/niveis" },
  { label: "Conquistas", href: "/conquistas" },
  { label: "Premiações", href: "/premiacoes" },
  { label: "Artilharia", href: "/ranking" },
  { label: "Regras", href: "/regras" },
  { label: "Central do Mercado", href: "/mercado" },
];

export function NavigationCard() {
  const pathname = usePathname();
  const router = useRouter();
  const { status } = usePlayerSession();
  // An admin never sees the game, so the link is only for who sees everything, with mock data.
  const visibleMenuItems = status === "mock" ? [...menuItems, { label: "Administração", href: "/admin" }] : menuItems;

  return (
    <PanelCard title="MENU">
      <div className="flex flex-col overflow-hidden rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-muted)_100%)]">
        {visibleMenuItems.map((item, index) => {
          const itemHref = item.href;

          return (
            <Button
              className={cn(
                "px-5 py-3",
                itemHref && pathname === itemHref
                  ? "bg-[linear-gradient(180deg,var(--rounds-highlight-start)_0%,var(--rounds-highlight-end)_100%)] text-[var(--rounds-highlight-text)]"
                  : "",
                index !== visibleMenuItems.length - 1 ? "border-b border-(--homepage-panel-divider)" : "",
                index === 0 ? "pt-7" : ""
              )}
              disabled={!itemHref}
              key={item.label}
              onClick={itemHref ? () => router.push(itemHref, { scroll: false }) : undefined}
              variant="menu"
            >
              <span>{item.label}</span>
              <ChevronRight
                className={cn(
                  "h-6 w-6",
                  itemHref && pathname === itemHref
                    ? "text-[var(--rounds-highlight-text)]"
                    : "text-(--homepage-panel-chevron)"
                )}
                strokeWidth={3}
              />
            </Button>
          );
        })}
      </div>
    </PanelCard>
  );
}
