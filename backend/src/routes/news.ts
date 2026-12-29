import { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "@/lib/drizzle";
import { getPublishedNewsPostById, listPublishedNewsPosts } from "@/repositories/newsRepository";
import { buildNewsPage } from "@/services/news";
import { type NewsCursor } from "@/types/news.types";

export const newsDateSchema = z.iso
  .datetime({ offset: true })
  .transform((date) => new Date(date))
  // The timezone offset can move the date to a year that PostgreSQL does not read.
  .refine((date) => date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999, {
    message: "Invalid year",
  });

// `before` is the `nextBefore` of the previous page: "<date>_<news id>".
export const newsPageQuerySchema = z.object({
  before: z.preprocess(
    (cursor) => {
      if (typeof cursor !== "string") {
        return cursor;
      }

      const [date, id] = cursor.split("_");

      return { date, id };
    },
    z
      .object({ date: newsDateSchema, id: z.uuid() })
      .transform(({ date, id }): NewsCursor => ({ date, id }))
      .optional()
  ),
  limit: z.coerce.number().int().positive().max(50).default(10),
});

export const newsParamsSchema = z.object({ newsId: z.uuid() });

export const publicNewsRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/news", async (request, reply) => {
    const { before, limit } = newsPageQuerySchema.parse(request.query);

    const posts = await listPublishedNewsPosts({
      db,
      currentDate: new Date(),
      before,
      limit: limit + 1,
    });

    return reply.status(200).send(
      buildNewsPage({
        posts,
        limit,
        getCursor: (post) => ({ date: post.publishedAt, id: post.id }),
      })
    );
  });

  fastify.get("/news/:newsId", async (request, reply) => {
    const { newsId } = newsParamsSchema.parse(request.params);

    const newsPost = await getPublishedNewsPostById({ db, newsId, currentDate: new Date() });

    if (!newsPost) {
      return reply.status(404).send({ error: "News not found." });
    }

    return reply.status(200).send(newsPost);
  });
};
