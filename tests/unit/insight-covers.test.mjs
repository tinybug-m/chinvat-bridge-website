// Insights cover images (src/lib/insight-covers.ts): `pnpm test:unit`.
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { test } from "node:test";
import { allCoverKeys, coverFor, SERVER_COVER_FILE } from "../../src/lib/insight-covers.ts";
import { buildSitemap } from "../../src/lib/blog-helpers.ts";

const PUBLIC = new URL("../../public", import.meta.url);
const SUFFIXES = [".webp", "-800.webp", "-1200.webp", "-og.jpg", "-4x3.webp", "-1x1.webp"];

test("every cover the site can reference has been rendered, in every size", () => {
  for (const key of allCoverKeys()) {
    for (const suffix of SUFFIXES) {
      const file = new URL(`./images/insights/${key}${suffix}`, `${PUBLIC.href}/`);
      assert.ok(existsSync(file), `missing ${key}${suffix}: run node scripts/insights/covers/render.mjs ${key}`);
      assert.ok(statSync(file).size > 5_000, `${key}${suffix} looks empty`);
    }
  }
});

test("an article with its own drawing uses it, with alt text", () => {
  const c = coverFor({ slug: "dpia-for-ai-tools", category: "AI & Workflows" });
  assert.equal(c.bespoke, true);
  assert.equal(c.src, "/images/insights/dpia-for-ai-tools.webp");
  assert.equal(c.og, "/images/insights/dpia-for-ai-tools-og.jpg");
  assert.deepEqual(c.structured, ["/images/insights/dpia-for-ai-tools.webp", "/images/insights/dpia-for-ai-tools-4x3.webp", "/images/insights/dpia-for-ai-tools-1x1.webp"]);
  assert.match(c.srcSet, /-800\.webp 800w, .*-1200\.webp 1200w, .*\.webp 1600w$/);
  assert.ok(c.alt.length > 40);
});

test("a new article without a drawing falls back to its category, then to the default", () => {
  const seo = coverFor({ slug: "brand-new-article", category: "SEO & Discovery" });
  assert.equal(seo.bespoke, false);
  assert.equal(seo.key, "category-seo-discovery");
  assert.ok(seo.alt.length > 40);
  assert.equal(coverFor({ slug: "another-one", category: "Something New" }).key, "category-default");
});

test("alt text never repeats between bespoke covers", () => {
  const alts = allCoverKeys().filter((k) => !k.startsWith("category-")).map((slug) => coverFor({ slug, category: "" }).alt);
  assert.equal(new Set(alts).size, alts.length);
});

test("sitemap entries carry absolute image URLs when given", () => {
  const [item] = buildSitemap("https://www.chinvatbridge.com", [
    { kind: "article", path: "/insights/x", lastModified: null, images: ["/images/insights/x.webp"] },
  ]);
  assert.deepEqual(item.images, ["https://www.chinvatbridge.com/images/insights/x.webp"]);
  const [plain] = buildSitemap("https://www.chinvatbridge.com", [{ kind: "page", path: "/", lastModified: null }]);
  assert.equal("images" in plain, false);
});

test("a cover the SEO automation drew is used when the site has none of its own", () => {
  const c = coverFor({ slug: "new-article", category: "SEO & Discovery" }, { hash: "0123456789abcdef", alt: "Illustration: a new drawing." });
  assert.equal(c.bespoke, true);
  assert.equal(c.src, "/images/insights/c/new-article-0123456789abcdef.webp");
  assert.equal(c.og, "/images/insights/c/new-article-0123456789abcdef-og.jpg");
  assert.equal(c.alt, "Illustration: a new drawing.");
  // A drawing made here wins over the automation's.
  assert.equal(coverFor({ slug: "dpia-for-ai-tools", category: "" }, { hash: "0123456789abcdef", alt: "x" }).src, "/images/insights/dpia-for-ai-tools.webp");
});

test("server cover file names: slug, hash, known variants and extensions only", () => {
  const ok = ["a-b-0123456789abcdef.webp", "a-0123456789abcdef-og.jpg", "a-0123456789abcdef-1x1.webp", "a-0123456789abcdef-800.webp"];
  for (const f of ok) assert.ok(SERVER_COVER_FILE.test(f), f);
  const bad = ["a-0123456789abcde.webp", "a-0123456789abcdef.png", "../x-0123456789abcdef.webp", "a-0123456789abcdef-2x.webp", "A-0123456789abcdef.webp"];
  for (const f of bad) assert.ok(!SERVER_COVER_FILE.test(f), f);
  const [, slug, hash, variant] = SERVER_COVER_FILE.exec("my-post-0123456789abcdef-og.jpg");
  assert.deepEqual([slug, hash, variant], ["my-post", "0123456789abcdef", "-og"]);
});
