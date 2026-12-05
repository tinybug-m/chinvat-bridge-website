// Insights cover images (src/lib/insight-covers.ts): `pnpm test:unit`.
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { test } from "node:test";
import { allCoverKeys, coverFor } from "../../src/lib/insight-covers.ts";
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
