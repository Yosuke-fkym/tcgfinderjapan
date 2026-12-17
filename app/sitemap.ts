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
    "/ranking",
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
  const { data: articles, error: articlesError } = await supabaseAdmin
    .from("articles")
    .select("slug, updated_at, is_protected")
    .eq("status", "published");
  if (articlesError) {
    throw new Error(
      `Failed to fetch articles for sitemap: ${articlesError.message}`,
    );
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
