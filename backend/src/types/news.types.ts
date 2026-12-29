export interface NewsCursor {
  date: Date;
  id: string;
}

export interface NewsPublishedEvent {
  id: string;
  title: string;
  summary: string | null;
  publishedAt: string;
}
