import type { AdminNewsPost } from "@/lib/admin-news-api";

export const mockAdminNews: AdminNewsPost[] = [
  {
    body: "Os clubes já conhecem os **primeiros adversários**.\n\n- Sorteio na sexta\n- Bola rolando no sábado",
    coverImageUrl: null,
    id: "rascunho-copa",
    publishedAt: null,
    summary: "Rascunho que ainda precisa das datas.",
    title: "Copa: tudo sobre o sorteio",
  },
  {
    body: "A nova temporada começa com 20 clubes na primeira divisão.",
    coverImageUrl: null,
    id: "nova-temporada",
    publishedAt: "2099-01-10T22:00:00.000Z",
    summary: "O que muda na próxima temporada.",
    title: "A nova temporada vem aí",
  },
  {
    body: "A nova página de notícias já está no ar.",
    coverImageUrl: null,
    id: "edicao-digital",
    publishedAt: "2026-04-18T12:30:00.000Z",
    summary: "Atualizações do jogo em formato de jornal.",
    title: "Edição digital estreia",
  },
];
