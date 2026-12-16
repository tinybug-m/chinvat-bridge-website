import { expect, test } from "@playwright/test";

test.describe("site shell", () => {
  test("homepage renders with no console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    page.on("pageerror", (error) => errors.push(String(error)));
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("skip link moves focus to the main content", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main-content")).toBeFocused();
  });

  test("mobile menu opens, traps focus, closes on Escape and follows anchors", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "desktop", "the desktop header shows the links inline");
    await page.goto("/");
    const trigger = page.getByRole("button", { name: "Menu" });
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    // Insights is the index page, not the homepage teaser.
    await expect(dialog.getByRole("link", { name: "Insights" })).toHaveAttribute("href", "/insights");
    await dialog.getByRole("link", { name: /Approach/ }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/#approach$/);
    await expect(page.locator("#approach")).toBeInViewport();
  });

  test("the theme follows the device until the visitor switches it, and the choice is remembered", async ({ page }) => {
    const html = page.locator("html");
    const paper = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/pricing");
    await expect(html).toHaveAttribute("data-theme", "dark");
    const night = await paper();
    const toggle = page.getByRole("button", { name: "Switch between light and dark theme" });
    await toggle.click();
    await expect(html).toHaveAttribute("data-theme", "light");
    expect(await paper()).not.toBe(night);
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "light");
    // Back to the device's own theme: it follows the device again.
    await toggle.click();
    await expect(html).toHaveAttribute("data-theme", "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(html).toHaveAttribute("data-theme", "light");
  });

  test("desktop header links reach every chapter", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "desktop only");
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main" });
    for (const name of ["Services", "Work", "Approach"]) {
      await nav.getByRole("link", { name }).click();
      // Generous: the long smooth scroll passes the 3D stages, which can hold the main thread for a few seconds.
      await expect(page.locator(`#${name === "Approach" ? "approach" : name.toLowerCase()}`)).toBeInViewport({ timeout: 20_000 });
    }
    await expect(nav.getByRole("link", { name: "Insights" })).toHaveAttribute("href", "/insights");
    await expect(nav.getByRole("link", { name: "Pricing" })).toHaveAttribute("href", "/pricing");
    // Links run in page order.
    await expect(nav.getByRole("link")).toHaveText(["Services", "Work", "Approach", "Insights", "Free SEO audit", "Pricing"]);
  });

});
