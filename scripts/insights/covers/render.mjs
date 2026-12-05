#!/usr/bin/env node
/*
 * Renders the Insights cover images into public/images/insights/ (regenerate, never hand-edit):
 *
 *   node scripts/insights/covers/render.mjs            # every article cover and category fallback
 *   node scripts/insights/covers/render.mjs <key>...   # only these (an article slug or a fallback key)
 *
 * Each key gets: <key>.webp (1600×900, the page image), <key>-1200.webp and <key>-800.webp (srcset),
 * <key>-og.jpg (1200×630, Open Graph and X), <key>-4x3.webp (1600×1200) and <key>-1x1.webp (1200×1200),
 * the last two for Article structured data, which asks for 16:9, 4:3 and 1:1.
 * The look is the site's seam: the subject drawn in ink on the left, built in cobalt and saffron on
 * the right. Subjects live in subjects.mjs; alt text in src/data/insight-covers.ts.
 */
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { FALLBACKS, SUBJECTS } from "./subjects.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const out = path.join(root, "public/images/insights");
// Embedded: a page set with setContent() is about:blank, which may not load file:// fonts.
const font = async (f) => `data:font/woff2;base64,${(await readFile(path.join(root, "src/styles/fonts", f))).toString("base64")}`;
const archivo = await font("Archivo-latin-wdth-wght.woff2");
const mono = await font("MartianMono-latin-wght.woff2");
const markSvg = (await readFile(path.join(root, "src/app/icon.svg"), "utf8")).replace(/@media[^{]*\{[^}]*\{[^}]*\}[^}]*\{[^}]*\}\}/, "");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

function html(subject, w, h) {
  const scale = Math.min(w / 1600, h / 900);
  const chrome = Math.max(0.75, Math.min(w, h * 1.6) / 1600);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Archivo;src:url(${archivo}) format("woff2");font-weight:100 900;font-stretch:62% 125%}
@font-face{font-family:Mono;src:url(${mono}) format("woff2");font-weight:100 800}
*{margin:0;box-sizing:border-box}
html,body{width:${w}px;height:${h}px;overflow:hidden;background:#f6f4ef}
body{position:relative;font-family:Archivo,sans-serif;color:#0b1a26;
  background-image:radial-gradient(circle,rgba(11,26,38,.13) 1.2px,transparent 1.6px);background-size:32px 32px;background-position:16px 16px}
.wash{position:absolute;inset:0;background:radial-gradient(ellipse 60% 70% at 75% 55%,rgba(28,142,195,.10),transparent 70%),radial-gradient(ellipse 50% 60% at 20% 40%,rgba(246,244,239,.9),transparent 70%)}
.seam{position:absolute;left:${w / 2 - 1}px;top:0;bottom:0;width:2px;background:repeating-linear-gradient(#0b1a26 0 10px,transparent 10px 20px);opacity:.55}
svg.scene{position:absolute;left:${(w - 1600 * scale) / 2}px;top:${(h - 900 * scale) / 2}px;width:${1600 * scale}px;height:${900 * scale}px;overflow:visible}
.top,.bottom{position:absolute;left:${56 * chrome}px;right:${56 * chrome}px;display:flex;justify-content:space-between;align-items:center}
.top{top:${44 * chrome}px}.bottom{bottom:${44 * chrome}px}
.brand{display:flex;align-items:center;gap:${12 * chrome}px;font-weight:600;font-size:${26 * chrome}px;letter-spacing:-.01em}
.brand svg{width:${40 * chrome}px;height:${40 * chrome}px}
.mono{font-family:Mono,monospace;font-size:${17 * chrome}px;letter-spacing:.16em;text-transform:uppercase;font-weight:500}
.from{color:#5b6872}.to{color:#0f557d;font-weight:700}
.chip{padding:${8 * chrome}px ${16 * chrome}px;border:1.5px solid currentColor;border-radius:999px;background:#f6f4ef}
.to.chip{background:#0f557d;color:#fbfaf7;border-color:#0f557d}
.rail{position:absolute;left:${56 * chrome}px;right:${56 * chrome}px;bottom:${44 * chrome + 15 * chrome - 1}px;height:2px;background:linear-gradient(90deg,rgba(11,26,38,.35) 0 50%,#1c8ec3 50%)}
.chip{position:relative}
.bead{position:absolute;left:${w / 2 - 13}px;bottom:${44 * chrome + 15 * chrome - 13}px;width:26px;height:26px;border-radius:50%;border:3px solid #1c8ec3;background:#f6f4ef;box-shadow:0 0 0 8px rgba(28,142,195,.14)}
/* drawn: ink line work */
.drawn .p,.drawn .c,.drawn .s,.drawn .h,.drawn .k{fill:rgba(246,244,239,.6);stroke:#0b1a26;stroke-width:2;stroke-linejoin:round}
.drawn .s,.drawn .h{stroke-dasharray:8 6}
.drawn .ln,.drawn .cl{fill:none;stroke:#0b1a26;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.drawn .cl{stroke-dasharray:9 7}
.drawn .t,.drawn .tw{fill:#33414c;font-family:Mono}
/* built: the site's materials */
.built{filter:drop-shadow(0 18px 22px rgba(11,26,38,.16))}
.built .p{fill:#fffaf0;stroke:#0b1a26;stroke-width:2.5;stroke-linejoin:round}
.built .h{fill:#dfe4e7;stroke:#0b1a26;stroke-width:2}
.built .k{fill:#0b1a26}
.built .c{fill:url(#gc);stroke:#0b263c;stroke-width:2.5;stroke-linejoin:round}
.built .s{fill:url(#gs);stroke:#7a4e12;stroke-width:2.5;stroke-linejoin:round}
.built .ln{fill:none;stroke:#0b1a26;stroke-width:3.2;stroke-linecap:round;stroke-linejoin:round}
.built .cl{fill:none;stroke:#1c8ec3;stroke-width:5;stroke-linecap:round;stroke-linejoin:round}
.built .t{fill:#0b1a26;font-family:Mono}
.built .tw{fill:#fbfaf7;font-family:Mono}
</style></head><body>
<div class="wash"></div>
<div class="seam"></div>
<svg class="scene" viewBox="0 0 1600 900" xmlns="http://www.w3.org/2000/svg">
<defs>
<linearGradient id="gc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1c8ec3"/><stop offset=".55" stop-color="#155f8c"/><stop offset="1" stop-color="#0b263c"/></linearGradient>
<linearGradient id="gs" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ebc26b"/><stop offset=".6" stop-color="#cf9c48"/><stop offset="1" stop-color="#be8c3f"/></linearGradient>
<clipPath id="L"><rect x="-2000" y="-2000" width="2800" height="5000"/></clipPath>
<clipPath id="R"><rect x="800" y="-2000" width="2800" height="5000"/></clipPath>
</defs>
<g class="drawn" clip-path="url(#L)">${subject.svg}</g>
<g class="built" clip-path="url(#R)">${subject.svg}</g>
</svg>
<div class="bead"></div>
<div class="top"><div class="brand">${markSvg}<span>Chinvat Bridge</span></div><div class="mono from">Insights</div></div>
<div class="rail"></div><div class="bottom"><span class="mono chip from">${esc(subject.from)}</span><span class="mono chip to">${esc(subject.to)}</span></div>
</body></html>`;
}

const FORMATS = [
  { suffix: "", w: 1600, h: 900, outputs: [["", 1600, "webp"], ["-1200", 1200, "webp"], ["-800", 800, "webp"]] },
  { suffix: "-og", w: 1200, h: 630, outputs: [["-og", 1200, "jpg"]] },
  { suffix: "-4x3", w: 1600, h: 1200, outputs: [["-4x3", 1600, "webp"]] },
  { suffix: "-1x1", w: 1200, h: 1200, outputs: [["-1x1", 1200, "webp"]] },
];

const all = { ...SUBJECTS, ...Object.fromEntries(Object.entries(FALLBACKS).map(([k, v]) => [`category-${k}`, v])) };
const wanted = process.argv.slice(2);
const keys = wanted.length ? wanted : Object.keys(all);
for (const k of keys) if (!all[k]) throw new Error(`no subject for "${k}" (keys: ${Object.keys(all).join(", ")})`);

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2 });
for (const key of keys) {
  for (const f of FORMATS) {
    await page.setViewportSize({ width: f.w, height: f.h });
    await page.setContent(html(all[key], f.w, f.h), { waitUntil: "load" });
    await page.evaluate(async () => {
      await Promise.all([document.fonts.load("600 26px Archivo"), document.fonts.load("700 20px Mono"), document.fonts.load("500 20px Mono")]);
      await document.fonts.ready;
      if (![...document.fonts].every((f) => f.status === "loaded")) throw new Error("brand fonts did not load");
    });
    const png = await page.screenshot({ type: "png" });
    for (const [suffix, width, fmt] of f.outputs) {
      const img = sharp(png).resize({ width, kernel: "lanczos3" });
      const file = path.join(out, `${key}${suffix}.${fmt}`);
      await (fmt === "jpg" ? img.jpeg({ quality: 86, mozjpeg: true, chromaSubsampling: "4:4:4" }) : img.webp({ quality: 84, effort: 6 })).toFile(file);
    }
  }
  console.log(`rendered ${key}`);
}
await browser.close();
