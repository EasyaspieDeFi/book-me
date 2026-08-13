import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

/**
 * Downloads the demo/marketing photography into public/stock.
 *
 * These are Unsplash photos, whose licence permits commercial use without
 * attribution — credits are written to public/stock/CREDITS.md anyway, because
 * crediting photographers costs nothing and the file also records where each
 * image came from if one ever needs replacing.
 *
 * Run once; the results are committed. Not called at build or request time —
 * nothing about the running app should depend on Unsplash being up.
 *
 *   npm run stock
 */

type Shot = { slug: string; note: string };

const SETS: Record<string, Shot[]> = {
  tattoo: [
    { slug: "hxNiXP498UI", note: "artist tattooing" },
    { slug: "zeT_i6av9rU", note: "shallow focus, arm in progress" },
    { slug: "B_VLJouyKR4", note: "tattooing a forearm" },
    { slug: "RBsrv4yV5KY", note: "finished arm piece" },
    { slug: "5t4qCgtaLGU", note: "right arm tattoo" },
    { slug: "xyJZvUL4_TY", note: "black and white, machine in hand" },
  ],
  hair: [
    { slug: "lps3FolQ6Ro", note: "scissor work" },
    { slug: "JZxYImAay2Y", note: "basin wash" },
    { slug: "Md_DhaFsnCQ", note: "cutting, mid-appointment" },
    { slug: "PnDr2j28gXA", note: "styling in the chair" },
    { slug: "qMjrFNDdjpw", note: "finished style" },
    { slug: "koWiggH8fmE", note: "cutting, close" },
  ],
  nails: [
    { slug: "v3-AHQ63Wws", note: "white with marbled tips" },
    { slug: "v9agFscJCIE", note: "navy, gold and white detail" },
    { slug: "r-Ej0NQmFlQ", note: "pink manicure, selective focus" },
    { slug: "zZ6Y78ANoEI", note: "blue and white painted art" },
    { slug: "KZKbGgQPCtU", note: "black manicure with ring" },
    { slug: "jRXxNpA6d_k", note: "finished set" },
  ],
  scene: [
    { slug: "zOyOWsANHXo", note: "tattoo neon sign" },
    { slug: "PtOfbGkU3uI", note: "salon interior" },
    { slug: "TnyHlxVnyhk", note: "salon tools" },
    { slug: "51-4BSipn7E", note: "hands, rings, close" },
  ],
};

const ROOT = path.join(process.cwd(), "public", "stock");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Unsplash rate-limits this endpoint fairly aggressively, so requests are
 * paced and 429s back off rather than failing the whole run — losing 17 good
 * downloads because the 18th was throttled would be silly.
 */
async function download(slug: string, attempt = 1): Promise<Buffer | null> {
  const res = await fetch(`https://unsplash.com/photos/${slug}/download?w=1600`, {
    redirect: "follow",
  });

  if (res.status === 429 && attempt <= 5) {
    const wait = attempt * 15_000;
    process.stdout.write(`  rate limited on ${slug}, waiting ${wait / 1000}s…\n`);
    await sleep(wait);
    return download(slug, attempt + 1);
  }

  // 403 means an Unsplash+ photo that needs a subscription. Skip it rather
  // than abort — one premium result should not cost the other seventeen.
  if (res.status === 403) return null;
  if (!res.ok) throw new Error(`${slug}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  const credits: string[] = [
    "# Photo credits",
    "",
    "Photography from [Unsplash](https://unsplash.com), used under the Unsplash",
    "licence. Attribution is not required by that licence; these are listed so",
    "each image can be traced and replaced.",
    "",
    "Fetched by `npm run stock`. The app never requests Unsplash at runtime.",
    "",
  ];

  for (const [set, shots] of Object.entries(SETS)) {
    const dir = path.join(ROOT, set);
    await mkdir(dir, { recursive: true });
    credits.push(`## ${set}`, "");

    for (const [i, shot] of shots.entries()) {
      const original = await download(shot.slug);
      if (!original) {
        process.stdout.write(`  ${set}/${shot.slug} skipped (needs Unsplash+)\n`);
        continue;
      }
      const n = i + 1;

      // Square for the portfolio grid — `attention` crops toward the subject
      // rather than the middle, which matters for hands and forearms.
      await sharp(original)
        .rotate()
        .resize(1000, 1000, { fit: "cover", position: "attention" })
        .jpeg({ quality: 82, mozjpeg: true })
        .toFile(path.join(dir, `${n}.jpg`));

      // Wide, for hero and section use.
      await sharp(original)
        .rotate()
        .resize(1800, 1200, { fit: "cover", position: "attention" })
        .jpeg({ quality: 82, mozjpeg: true })
        .toFile(path.join(dir, `${n}-wide.jpg`));

      credits.push(`- \`${set}/${n}.jpg\` — ${shot.note} · https://unsplash.com/photos/${shot.slug}`);
      process.stdout.write(`  ${set}/${n} ✓\n`);
      await sleep(2500); // stay under the throttle rather than provoke it
    }
    credits.push("");
  }

  await writeFile(path.join(ROOT, "CREDITS.md"), credits.join("\n"));
  console.log("\nwrote public/stock + CREDITS.md");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
