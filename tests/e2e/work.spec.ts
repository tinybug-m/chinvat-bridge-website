import { expect, test } from "@playwright/test";

const PROJECTS = [
  { slug: "scornik", name: "Scornik Gerstein LLP", label: "Client project" },
  { slug: "jax", name: "JAX Exports", label: "Unofficial concept, not commissioned" },
  { slug: "benedict", name: "Benedict Funeral Directors", label: "Unofficial concept, not commissioned" },
  { slug: "naturaglow", name: "NATURAGLOW", label: "Unofficial concept, not commissioned" },
];

test.describe("work section", () => {
  test("the reel shows each project, labelled, with a link to its page", async ({ page }) => {
    await page.goto("/");
    const work = page.locator("#work");
    await work.scrollIntoViewIfNeeded();
    const picks = work.getByRole("listitem").getByRole("button");
    await expect(picks).toHaveCount(PROJECTS.length);
    for (const [i, p] of PROJECTS.entries()) {
      await picks.nth(i).click();
      await expect(picks.nth(i)).toHaveAttribute("aria-pressed", "true");
      await expect(work.getByText(p.label, { exact: true })).toBeVisible();
      await expect(work.getByRole("link", { name: new RegExp(p.name) })).toHaveAttribute("href", `/work/${p.slug}`);
    }
  });

  test("choosing a project stops the reel, and it can be played again", async ({ page }) => {
    await page.goto("/");
    const work = page.locator("#work");
    await work.scrollIntoViewIfNeeded();
    await work.getByRole("button", { name: "Pause the reel" }).click();
    await expect(work.getByRole("button", { name: "Play the reel" })).toBeVisible();
  });

  test("the next project is loaded before its turn", async ({ page }) => {
    await page.goto("/");
    await page.locator("#work").scrollIntoViewIfNeeded();
    const next = page.locator("#work [data-screen]").nth(1);
    await expect.poll(() => next.locator("img").first().evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    await expect.poll(() => next.locator("video").evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
    await expect(next).toBeHidden();
  });

  test("case study pages render, and unknown ones are 404s", async ({ page }) => {
    for (const p of PROJECTS) {
      const res = await page.goto(`/work/${p.slug}`);
      expect(res?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
    const missing = await page.goto("/work/not-a-project");
    expect(missing?.status()).toBe(404);
  });

  test("footage plays on screen, from a light file", async ({ page }) => {
    await page.goto("/work/scornik");
    const film = page.locator("[data-screen] video").first();
    await expect.poll(() => film.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0)).toBe(true);
    const small = (page.viewportSize()?.width ?? 0) < 1024;
    expect(await film.evaluate((v: HTMLVideoElement) => v.currentSrc.includes("-small"))).toBe(small);
  });

  test("data saver gets the still, and no footage", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true } }));
    const films: string[] = [];
    page.on("request", (r) => r.url().endsWith(".mp4") && films.push(r.url()));
    await page.goto("/work/scornik");
    await expect(page.locator("[data-screen] img").nth(1)).toHaveCSS("opacity", "1");
    expect(films).toEqual([]);
  });
});
