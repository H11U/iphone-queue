import { expect, test } from "@playwright/test";

test("starts the PWA shell", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "ライブラリ" })).toBeVisible();
  await expect(page.getByLabel("メイン画面")).toBeVisible();
});
