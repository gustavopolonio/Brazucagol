import { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "@/lib/drizzle";
import { listNewsPostsForAdmin, softDeleteNewsPost } from "@/repositories/newsRepository";
import { newsDateSchema, newsPageQuerySchema, newsParamsSchema } from "@/routes/news";
import { buildNewsPage, createNews, updateNews } from "@/services/news";

const CONTROL_CHARACTER_PATTERN = new RegExp("\\p{Cc}", "u");
// Line breaks and tabs are part of a markdown text.
const FORBIDDEN_BODY_CHARACTER_PATTERN = new RegExp("[^\\P{Cc}\\n\\r\\t]", "u");

export const singleLineTextSchema = z
  .string()
  .trim()
  .min(1)
  .refine((text) => !CONTROL_CHARACTER_PATTERN.test(text), {
    message: "Must not contain line breaks or control characters",
  });

// Everything is stored as plain text: HTML is not interpreted here, so the frontend must escape it.
const createNewsBodySchema = z.object({
  title: singleLineTextSchema.max(150),
  summary: singleLineTextSchema.max(300).nullable().optional(),
  body: z
    .string()
    .trim()
    .min(1)
    .max(20_000)
    .refine((body) => !FORBIDDEN_BODY_CHARACTER_PATTERN.test(body), {
      message: "Must not contain control characters",
    }),
  coverImageUrl: z
    .url({ protocol: /^https$/, hostname: z.regexes.domain, normalize: true })
    .max(500)
    .nullable()
    .optional(),
  publishedAt: newsDateSchema.nullable().optional(),
});

const updateNewsBodySchema = createNewsBodySchema
  .partial()
  .refine((values) => Object.values(values).some((value) => value !== undefined), {
    message: "At least one field is required",
  });

export async function adminNewsRoutes(fastify: FastifyInstance) {
  fastify.get("/admin/news", async (request, reply) => {
    const { before, limit } = newsPageQuerySchema.parse(request.query);

    const posts = await listNewsPostsForAdmin({ db, before, limit: limit + 1 });

    return reply.status(200).send(
      buildNewsPage({
        posts,
        limit,
        getCursor: (post) => ({ date: post.createdAt, id: post.id }),
      })
    );
  });

  fastify.post("/admin/news", async (request, reply) => {
    const values = createNewsBodySchema.parse(request.body);
    const session = request.authSession!;

    const newsPost = await createNews({ authorUserId: session.user.id, values });

    return reply.status(201).send(newsPost);
  });

  fastify.patch("/admin/news/:newsId", async (request, reply) => {
    const { newsId } = newsParamsSchema.parse(request.params);
    const values = updateNewsBodySchema.parse(request.body);

    const newsPost = await updateNews({ newsId, values });

    if (!newsPost) {
      return reply.status(404).send({ error: "News not found." });
    }

    return reply.status(200).send(newsPost);
  });

  fastify.delete("/admin/news/:newsId", async (request, reply) => {
    const { newsId } = newsParamsSchema.parse(request.params);

    const wasDeleted = await softDeleteNewsPost({ db, newsId, deletedAt: new Date() });

    if (!wasDeleted) {
      return reply.status(404).send({ error: "News not found." });
    }

    return reply.status(204).send();
  });
}
