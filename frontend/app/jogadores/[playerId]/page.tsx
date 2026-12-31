import { GameLayout } from "@/components/layout/GameLayout";
import { PublicProfilePage } from "@/components/profile/ProfilePage";

export default async function JogadorPage({ params }: Readonly<{ params: Promise<{ playerId: string }> }>) {
  const { playerId } = await params;

  return (
    <GameLayout>
      <PublicProfilePage key={playerId} playerId={playerId} />
    </GameLayout>
  );
}
