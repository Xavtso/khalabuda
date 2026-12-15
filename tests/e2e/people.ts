import { expect, type Browser, type Page } from "@playwright/test";

// Поза Telegram застосунок входить як ?as=<id>&name=<імʼя> (лише next dev), а запрошення бере з ?startapp=.
export async function open(browser: Browser, as: number, name: string, extra = ""): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/?as=${as}&name=${encodeURIComponent(name)}${extra}`);
  return page;
}

/** Перша людина ставить халабуду, друга заходить за її посиланням із синьою клітинкою. Обоє на «Домі». */
export async function household(browser: Browser, first: { as: number; name: string }, second: { as: number; name: string }) {
  const a = await open(browser, first.as, first.name);
  await a.getByRole("button", { name: "Залізти всередину" }).click();
  await a.getByRole("link", { name: "Хто в халабуді" }).click();
  const shared = a.waitForEvent("dialog");
  await a.getByRole("button", { name: "Покликати ще когось" }).click();
  const dialog = await shared;
  const token = /startapp=([^&\s]+)/.exec(dialog.defaultValue())?.[1];
  await dialog.dismiss();
  expect(token).toBeTruthy();
  await a.goBack();

  const b = await open(browser, second.as, second.name, `&startapp=${token}`);
  await b.getByRole("button", { name: "Клітинка: синя" }).click();
  await b.getByRole("button", { name: "Залізти всередину" }).click();
  await expect(b.getByText("Сьогодні вільно")).toBeVisible();
  return [a, b] as const;
}
