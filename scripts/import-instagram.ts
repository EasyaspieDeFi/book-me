import { readFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { instagramSourceFromEnv } from "@/lib/instagram/client";
import { importPortfolio } from "@/lib/instagram/portfolio";
import type { InstagramMedia, InstagramSource } from "@/lib/instagram/types";
import { LocalDiskStore } from "@/lib/media/store";

/**
 *   npm run ig:import -- lucyink            # real, needs INSTAGRAM_ACCESS_TOKEN
 *   npm run ig:import -- lucyink --demo     # fake feed from public/placeholder
 *
 * --demo exercises the entire pipeline (plan -> fetch -> resize -> store ->
 * database -> page) without Meta, which is otherwise gated behind App Review.
 */

/** A fake feed backed by the local placeholder JPEGs. */
class DemoSource implements InstagramSource {
  async listMedia(limit: number): Promise<InstagramMedia[]> {
    return Array.from({ length: Math.min(limit, 8) }, (_, i) => ({
      id: `demo-${i + 1}`,
      mediaType: "IMAGE" as const,
      mediaUrl: `file://placeholder/${i + 1}.jpg`,
      thumbnailUrl: null,
      caption: null,
      timestamp: new Date().toISOString(),
    }));
  }
}

const readLocal = async (url: string): Promise<Buffer> =>
  readFile(path.join(process.cwd(), "public", url.replace("file://", "")));

async function main() {
  const args = process.argv.slice(2);
  const demo = args.includes("--demo");
  const slug = args.find((a) => !a.startsWith("--"))?.replace(/^@/, "");

  if (!slug) {
    console.error("Usage: npm run ig:import -- <page-slug> [--demo]");
    process.exit(1);
  }

  const source = demo ? new DemoSource() : instagramSourceFromEnv();
  if (!source) {
    console.error(
      "INSTAGRAM_ACCESS_TOKEN is not set. Use --demo to run the pipeline without Meta."
    );
    process.exit(1);
  }

  const result = await importPortfolio({
    pageSlug: slug,
    source,
    store: new LocalDiskStore(),
    limit: 12,
    ...(demo ? { fetchBytes: readLocal } : {}),
  });

  console.log(`@${result.pageSlug}: imported ${result.imported.length}`);
  if (result.skipped.length) {
    const counts = result.skipped.reduce<Record<string, number>>((acc, s) => {
      acc[s.reason] = (acc[s.reason] ?? 0) + 1;
      return acc;
    }, {});
    console.log("  skipped:", counts);
  }
  for (const f of result.failures) console.log(`  FAILED ${f.sourceInstagramId}: ${f.error}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
