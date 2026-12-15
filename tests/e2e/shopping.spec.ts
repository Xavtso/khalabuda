import { expect, test } from "@playwright/test";
import { household } from "./people";

test("E2. Два телефони: одна покупка в обох, і кошик в обох", async ({ browser }) => {
  const [olya, taras] = await household(browser, { as: 9201, name: "Оля" }, { as: 9202, name: "Тарас" });

  // Тарас уже стоїть у «Покупках» і сторінку не оновлює.
  await taras.getByRole("link", { name: "Покупки" }).click();
  await expect(taras.getByText("Усе купили")).toBeVisible();

  await olya.getByRole("link", { name: "Покупки" }).click();
  await olya.getByRole("button", { name: "Додати покупку" }).click();
  const form = olya.getByRole("dialog", { name: "Що купити" });
  await form.getByLabel("Назва").fill("Масло");
  await form.getByRole("button", { name: "Більше" }).click();
  await form.getByRole("button", { name: "пачки" }).click();
  await form.getByLabel("Деталі").fill("72%, по 400 г");
  await form.getByRole("button", { name: "Додати в покупки" }).click();
  await expect(olya.getByText("2 пачки, 72%, по 400 г")).toBeVisible();

  await expect(taras.getByText("2 пачки, 72%, по 400 г")).toBeVisible();
  await taras.getByRole("button", { name: "Куплено: Масло" }).click();

  await expect(olya.getByText("У кошику 1")).toBeVisible();
  await expect(olya.getByRole("button", { name: "Куплено: Масло" })).toHaveAttribute("aria-pressed", "true");
});
