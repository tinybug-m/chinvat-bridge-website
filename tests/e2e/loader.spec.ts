import { expect, test } from "@playwright/test";
import { ONCE } from "./once";

// The loader that opens a full page load (components/site/loader). Automated browsers never see it unless
// the address asks for it with ?loader, so every other spec runs on the bare page.
test.describe("loader", () => {
  test("is never shown to automated browsers", ONCE, async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).not.toHaveAttribute("data-loading");
    await expect(page.locator("[data-loader]")).toBeHidden();
  });

  test("covers the first view, then opens on the page and goes", async ({ page }) => {
    await page.goto("/?loader");
    const loader = page.locator("[data-loader]");
    await expect(loader).toBeVisible();
    // The page is there underneath from the start: the headline is painted, not held back.
    await expect(page.getByRole("heading", { level: 1 })).toBeAttached();
    // It waits for the page (hydration, fonts, the wire's first route), then opens.
    await expect(loader).toBeHidden({ timeout: 12_000 });
    await expect(page.locator("html")).not.toHaveAttribute("data-loading");
    await page.getByRole("link", { name: "Explore services" }).first().click();
    await expect(page).toHaveURL(/#services$/);
  });

  test("covers a slow move between pages, then goes", async ({ page }) => {
    await page.goto("/pricing?loader");
    const loader = page.locator("[data-loader]");
    await expect(loader).toBeHidden({ timeout: 12_000 });
    // The next page's payload, held back.
    await page.route(/_rsc=/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await page.locator('footer a[href="/about"]').first().click();
    await expect(page.locator("html")).toHaveAttribute("data-moving", "");
    await expect(page.locator(".site-loader-mark")).toBeVisible();
    await expect(page.locator(".site-loader-pup-dog")).toBeHidden();
    await expect(page).toHaveURL(/\/about$/);
    await expect(page.locator("html")).not.toHaveAttribute("data-moving");
    await expect(loader).toBeHidden();
    // Going back clears it too.
    await page.goBack();
    await expect(page).toHaveURL(/\/pricing/);
    await expect(page.locator("html")).not.toHaveAttribute("data-moving");
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });
    test("nothing in it moves", ONCE, async ({ page }) => {
      await page.goto("/pricing?loader");
      const tier = page.locator('.site-loader-mark [data-part="right"]');
      await expect(page.locator("[data-loader]")).toBeVisible();
      expect(await tier.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
      await expect(page.locator("[data-loader]")).toBeHidden({ timeout: 12_000 });
    });
  });
  // The homepage is marked for the pup hand-over (loader-runtime.ts, data-intro="pup").
  test.describe("the pup", () => {
    test("opens the homepage, then goes", ONCE, async ({ page }) => {
      await page.goto("/?loader");
      await expect(page.locator("html")).toHaveAttribute("data-intro", "pup");
      await expect(page.locator(".site-loader-pup")).toBeVisible();
      await expect(page.locator("[data-loader]")).toBeHidden({ timeout: 12_000 });
    });

    test("without the loader, the dog is drawn where it will stand", ONCE, async ({ page }) => {
      await page.goto("/");
      await expect(page.locator("[data-pup-target] img").first()).toBeVisible();
    });

    test("other pages show the bridge mark instead", ONCE, async ({ page }) => {
      await page.goto("/pricing?loader");
      await expect(page.locator("html")).not.toHaveAttribute("data-intro");
      await expect(page.locator(".site-loader-mark")).toBeVisible();
      await expect(page.locator(".site-loader-pup-dog")).toBeHidden();
      await expect(page.locator("[data-loader]")).toBeHidden({ timeout: 12_000 });
    });

    test("/windy-pup is the homepage now", ONCE, async ({ page }) => {
      await page.goto("/windy-pup");
      await expect(page).toHaveURL(/\/$/);
    });
  });
});
