import type { Metadata } from "next";
import { AchievementUnlockNotice } from "@/components/achievements/AchievementUnlockNotice";
import { InviteCodeKeeper } from "@/components/invite/InviteCodeKeeper";
import { PlayerSessionProvider } from "@/components/session/PlayerSessionProvider";
import { RealtimeSubscriber } from "@/components/session/RealtimeSubscriber";
import "./globals.css";

export const metadata: Metadata = {
  title: "BrazucaGOL",
  description: "Jogue futebol on-line num jogo web arcade brasileiro. Brazucagol é o novo BRGol",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body>
        <InviteCodeKeeper />
        <PlayerSessionProvider>
          <RealtimeSubscriber />
          <AchievementUnlockNotice />
          {children}
        </PlayerSessionProvider>
      </body>
    </html>
  );
}
