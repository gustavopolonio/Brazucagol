import type { Metadata } from "next";
import { PlayerSessionProvider } from "@/components/session/PlayerSessionProvider";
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
        <PlayerSessionProvider>{children}</PlayerSessionProvider>
      </body>
    </html>
  );
}
