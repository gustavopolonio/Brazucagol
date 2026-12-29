import { ClubPage } from "@/components/clubs/ClubPage";
import { GameLayout } from "@/components/layout/GameLayout";

export default async function ClubePage({ params }: Readonly<{ params: Promise<{ clubId: string }> }>) {
  const { clubId } = await params;

  return (
    <GameLayout>
      <ClubPage clubId={clubId} key={clubId} />
    </GameLayout>
  );
}
