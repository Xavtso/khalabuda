import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser } from "@playwright/test";
import { open } from "./people";

const ROWS = readFileSync(path.resolve(import.meta.dirname, "../fixtures/atb-receipt.txt"), "utf8").trim().split("\n");
/** «Дата 15.12.2026 18:42:10» — зараз у Києві: чек мусить бути пізнішим за молоко в списку. */
function kyivNow(): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("uk-UA", {
      timeZone: "Europe/Kyiv",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value]),
  );
  return `${parts.day}.${parts.month}.${parts.year} ${parts.hour}:${parts.minute}:${parts.second}`;
}

/** PDF, як із застосунку магазину: текст, а не картинка. Друкує сам Chromium. */
async function receiptPdf(browser: Browser): Promise<Buffer> {
  const page = await browser.newPage();
  const rows = ROWS.map((row) => (row.startsWith("Дата ") ? `Дата ${kyivNow()}` : row));
  const html = rows.map((row) => `<div>${row.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</div>`).join("");
  await page.setContent(`<body style="font: 11px/16px monospace; margin: 0">${html}</body>`);
  const pdf = await page.pdf({ width: "80mm", height: "400mm" });
  await page.close();
  return pdf;
}

test("E3. Чек до кінця: PDF, перевірка, запаси поповнились, молоко зникло з покупок, один похід", async ({ browser }) => {
  const olya = await open(browser, 9301, "Оля");
  await olya.getByRole("button", { name: "Залізти всередину" }).click();
  await expect(olya.getByText("Сьогодні вільно")).toBeVisible();

  // У списку молоко й сіль. Сіль Оля викреслила біля полиці, молоко — ні.
  await olya.getByRole("link", { name: "Покупки" }).click();
  for (const name of ["Молоко", "Сіль"]) {
    await olya.getByRole("button", { name: "Додати покупку" }).click();
    const form = olya.getByRole("dialog", { name: "Що купити" });
    await form.getByLabel("Назва").fill(name);
    await form.getByRole("button", { name: "Додати в покупки" }).click();
    await expect(olya.getByRole("button", { name: `Куплено: ${name}` })).toBeVisible();
  }
  await olya.getByRole("button", { name: "Куплено: Сіль" }).click();
  await expect(olya.getByText("У кошику 1")).toBeVisible();

  await olya.getByRole("link", { name: "Кухня" }).click();
  await olya.getByRole("button", { name: "Запаси" }).click();
  await olya.getByRole("button", { name: "Поповнити запаси" }).click();
  const chooser = olya.waitForEvent("filechooser");
  await olya.getByRole("button", { name: "Або вибрати PDF тут" }).click();
  await (await chooser).setFiles({ name: "atb.pdf", mimeType: "application/pdf", buffer: await receiptPdf(browser) });

  const question = olya.getByRole("region", { name: "Що таке «СИР К/М»?" });
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Сир", exact: true }).click();
  await expect(olya.getByRole("button", { name: /^Молоко/ })).toHaveAttribute("aria-pressed", "true");
  await expect(olya.getByRole("button", { name: "Не в запаси: 3" })).toBeVisible();
  await olya.getByRole("button", { name: "Покласти вдома без «БРЩ НАБ»" }).click();

  await expect(olya.getByRole("heading", { name: "Халабуду поповнено" })).toBeVisible();
  await olya.getByRole("link", { name: "До запасів" }).click();
  for (const name of ["Молоко", "Сир", "Яйця", "Помідори", "Хліб"]) await expect(olya.getByText(name, { exact: true }).first()).toBeVisible();

  await olya.getByRole("link", { name: "Покупки" }).click();
  await expect(olya.getByText("Усе купили")).toBeVisible();
  await expect(olya.getByRole("button", { name: "Куплено: Молоко" })).toHaveAttribute("aria-pressed", "true");

  // Сіль біля полиці й чек — один похід, а не два.
  await olya.getByRole("link", { name: "Дім" }).click();
  await olya.getByRole("link", { name: "Хто в халабуді" }).click();
  await olya.getByRole("link", { name: /Хто скільки зробив/ }).click();
  const shop = olya.getByRole("region", { name: "Ходить у магазин" });
  await expect(shop.getByRole("img", { name: "Ти: 1" })).toBeVisible();
});
