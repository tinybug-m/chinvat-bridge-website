// Captures the hero dog's stills from the dev-only /windy-pup-capture page (a dev server must be running):
//   public/windy-pop/duo/stand-ink.webp     the dog wholly in ink (drawn), for the in-place intro and the loader
//   public/windy-pop/duo/stand-colour.webp  the same pose in colour (built)
//   and a 680 px wide `-680` of each, for phones (src/components/windy-pop/stills.ts)
// Both on transparency (the hero dog stands on the page), framed like duo.module.css .windowPoster, so they sit exactly where the live dog stands.
//
// In the homepage's look (DEFAULT_LOOK in looks.ts) unless --look says otherwise. Uses the GPU (EGL).
//
// node scripts/windy-pop/capture-stills.mjs [--base http://localhost:3000] [--h 350] [--look hologram]
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";

const argv = process.argv.slice(2);
const arg = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
const base = arg("--base", "http://localhost:3000");
const h = Number(arg("--h", "350"));
const look = arg("--look", "");
const width = Math.round(h * 1.8);
const height = Math.round(h * 1.3);

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=gl-egl", "--ignore-gpu-blocklist"] });
// The ink drawing is fine speckle that weighs a lot at full size; at 3/4 it is still sharper than the loader shows it.
// Quality is as low as it goes before the speckle visibly smears: the ink still is the homepage's largest paint.
for (const [ink, name, scale, quality, small] of [
  ["1", "stand-ink", 0.75, 0.64, 0.6],
  ["0", "stand-colour", 1, 0.8, 0.66],
]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  await page.goto(`${base}/windy-pup-capture?ink=${ink}&h=${h}${look ? `&look=${look}` : ""}`, { waitUntil: "load", timeout: 120000 });
  await page.waitForSelector('[data-capture="ready"]', { state: "attached", timeout: 120000 });
  // Let it settle into its idle pose.
  await page.waitForTimeout(2500);
  const png = await page.screenshot({ omitBackground: true });
  // Encoded to WebP by the browser itself (no image library in the project).
  for (const [file, w, q] of [
    [name, Math.round(width * 2 * scale), quality],
    [`${name}-680`, 680, small],
  ]) {
    const webp = await page.evaluate(
      async ([data, w, q]) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = Object.assign(document.createElement("canvas"), { width: w, height: Math.round((image.height * w) / image.width) });
        const g = canvas.getContext("2d");
        g.imageSmoothingQuality = "high";
        g.drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/webp", q).split(",")[1];
      },
      [png.toString("base64"), w, q],
    );
    writeFileSync(`public/windy-pop/duo/${file}.webp`, Buffer.from(webp, "base64"));
    console.log(`saved public/windy-pop/duo/${file}.webp (${w} px wide)`);
  }
  await page.close();
}
await browser.close();
