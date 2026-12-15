import { expect, test, type Browser, type Page } from "@playwright/test";

// Поза Telegram застосунок входить як ?as=<id>&name=<імʼя> (лише next dev), а запрошення бере з ?startapp=.
async function open(browser: Browser, as: number, name: string, extra = ""): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/?as=${as}&name=${encodeURIComponent(name)}${extra}`);
  return page;
}

test("E1. Новачок за посиланням обирає клітинку, бачить просьбу, погоджується, виконує", async ({ browser }) => {
  // Віталій ставить халабуду й кличе ще когось. Поза Telegram посилання показує prompt.
  const vitalii = await open(browser, 9001, "Віталій");
  await vitalii.getByRole("button", { name: "Залізти всередину" }).click();
  await vitalii.getByRole("link", { name: "Хто в халабуді" }).click();
  const shared = vitalii.waitForEvent("dialog");
  await vitalii.getByRole("button", { name: "Покликати ще когось" }).click();
  const dialog = await shared;
  const token = /startapp=([^&\s]+)/.exec(dialog.defaultValue())?.[1];
  await dialog.dismiss();
  expect(token).toBeTruthy();

  // Тарас відкриває посилання, бере синю клітинку й залазить.
  const taras = await open(browser, 9002, "Тарас", `&startapp=${token}`);
  await expect(taras.getByRole("heading", { name: "Віталій кличе тебе в халабуду" })).toBeVisible();
  await taras.getByRole("button", { name: "Клітинка: синя" }).click();
  await taras.getByRole("button", { name: "Залізти всередину" }).click();
  await expect(taras.getByText("Сьогодні вільно")).toBeVisible();

  // Віталій просить Тараса винести сміття за цьом.
  await vitalii.goBack();
  await vitalii.getByRole("button", { name: "Додати справу" }).click();
  const form = vitalii.getByRole("dialog", { name: "Нова справа" });
  await form.getByPlaceholder("Що зробити?").fill("Винести сміття");
  await form.getByRole("button", { name: /Тарас/ }).click();
  await form.getByRole("button", { name: /Додати нагороду/ }).click();
  await form.getByPlaceholder("Будь-що").fill("цьом");
  await form.getByRole("button", { name: "Попросити Тараса" }).click();
  await expect(vitalii.getByText("чекає відповіді")).toBeVisible();

  // Тарас бачить просьбу, погоджується й робить.
  await expect(taras.getByText("Віталій просить")).toBeVisible();
  await taras.getByRole("button", { name: "Домовились" }).click();
  await taras.getByRole("button", { name: "Зроблено: Винести сміття" }).click();
  await expect(taras.getByRole("button", { name: "Зроблено: Винести сміття" })).toHaveAttribute("aria-pressed", "true");

  // Нагорода від іншої людини: Віталій підтверджує, і цьом стає боргом.
  await expect(vitalii.getByText("Тарас каже, що готово")).toBeVisible();
  await vitalii.getByRole("button", { name: "Підтвердити" }).click();
  await expect(vitalii.getByText("Тарас каже, що готово")).toBeHidden();

  // Після перезапуску в Тараса справа виконана, а Віталій винен йому цьом.
  await taras.goto(`/?as=9002&name=${encodeURIComponent("Тарас")}`);
  await expect(taras.getByRole("button", { name: "Зроблено: Винести сміття" })).toHaveAttribute("aria-pressed", "true");
  await taras.getByRole("link", { name: "Хто в халабуді" }).click();
  await expect(taras.getByText("Тобі винні")).toBeVisible();
  await expect(taras.getByText("за «Винести сміття»")).toBeVisible();
});
