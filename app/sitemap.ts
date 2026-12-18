// app/sitemap.ts

import { MetadataRoute } from "next";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = "https://www.tcgfinderjapan.com";

  // Static pages
  const staticRoutes = [
    "",
    "/about",
    "/privacy-policy",
    "/terms",
    "/contact",
  ];

  const staticUrls: MetadataRoute.Sitemap = staticRoutes.map((route) => ({
    url: `${baseUrl}${route || "/"}`,
    lastModified: new Date(),
    changeFrequency: "monthly",
    priority: route === "" ? 1.0 : 0.8,
  }));

  // dynamic packs
  // const { data: packs, error: packsError } = await supabaseAdmin
  //   .from("packs")
  //   .select("slug");

  // if (packsError) {
  //   throw new Error(`Failed to fetch packs for sitemap: ${packsError.message}`);
  // }

  // const packUrls: MetadataRoute.Sitemap =
  //   packs?.flatMap((pack) =>
  //     locales.map((locale) => ({
  //       url: `${baseUrl}/packs/${pack.slug}`,
  //       lastModified: new Date(),
  //       changeFrequency: "monthly",
  //       priority: 0.8,
  //     })),
  //   ) ?? [];

  // dynamic cards
  // const { data: cards, error: cardsError } = await supabaseAdmin
  //   .from("cards")
  //   .select("slug, updated_at");

  // if (cardsError) {
  //   throw new Error(`Failed to fetch cards for sitemap: ${cardsError.message}`);
  // }

  // const cardUrls: MetadataRoute.Sitemap =
  //   cards?.flatMap((card) =>
  //     locales.map((locale) => ({
  //       url: `${baseUrl}/cards/${card.slug}`,
  //       lastModified: card.updated_at ? new Date(card.updated_at) : new Date(),
  //       changeFrequency: "monthly",
  //       priority: 0.8,
  //     })),
  //   ) ?? [];



  // Published articles
  const pageSize = 500;
  const { data: firstPage, error: firstPageError, count } = await supabaseAdmin
    .from("articles")
    .select("id, slug, updated_at, is_protected", { count: "exact" })
    .eq("status", "published")
    .order("id", { ascending: true })
    .range(0, pageSize - 1);
  if (firstPageError) {
    throw new Error(
      `Failed to fetch articles for sitemap: ${firstPageError.message}`,
    );
  }

  if (count === null) {
    throw new Error("Failed to count published articles for sitemap.");
  }

  const articles = firstPage ?? [];
  let offset = articles.length;

  while (offset < count) {
    const { data, error } = await supabaseAdmin
      .from("articles")
      .select("id, slug, updated_at, is_protected")
      .eq("status", "published")
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(
        `Failed to fetch articles for sitemap at offset ${offset}: ${error.message}`,
      );
    }

    if (!data?.length) {
      throw new Error(
        `Article pagination ended at offset ${offset} before reaching ${count} published articles.`,
      );
    }

    articles.push(...data);
    offset += data.length;
  }

  const articleUrls: MetadataRoute.Sitemap =
    articles?.filter((article)=> !article.is_protected)
    .flatMap((article) =>({
        url: `${baseUrl}/blog/${article.slug}`,
        lastModified: article.updated_at
          ? new Date(article.updated_at)
          : new Date(),
        changeFrequency: "monthly",
        priority: 0.9,
      }),
    ) ?? [];

  // active shops
  // const { data: shops, error: shopsError } = await supabaseAdmin
  //   .from("shops")
  //   .select("shop_id");
  // if (shopsError) {
  //   throw new Error(`Failed to fetch shops for sitemap: ${shopsError.message}`);
  // }

  // const shopsUrls: MetadataRoute.Sitemap =
  //   shops?.flatMap((shop) =>
  //     locales.map((locale) => ({
  //       url: `${baseUrl}/shop/${shop.shop_id}`,
  //       lastModified: new Date(),
  //       changeFrequency: "monthly",
  //       priority: 0.9,
  //     })),
  //   ) ?? [];

  return [
    ...staticUrls,
    ...articleUrls,
    // ...cardUrls,
    // ...packUrls,
    // ...shopsUrls,
  ];
}
