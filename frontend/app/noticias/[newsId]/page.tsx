import { GameLayout } from "@/components/layout/GameLayout";
import { NewsArticlePage } from "@/components/news/NewsArticlePage";

export default async function NoticiaPage({ params }: Readonly<{ params: Promise<{ newsId: string }> }>) {
  const { newsId } = await params;

  return (
    <GameLayout>
      <NewsArticlePage key={newsId} newsId={newsId} />
    </GameLayout>
  );
}
