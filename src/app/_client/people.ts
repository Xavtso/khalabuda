import type { Role } from "./data";

// Telegram не каже, хто жінка, а хто чоловік. Українські жіночі імена майже завжди на -а/-я,
// тож за останньою літерою вгадуємо «Поставила» чи «Поставив». Помилка можлива на Миколі чи Іллі.
export const feminine = (name: string) => /[ая]$/i.test(name.trim());

/** «Отримав» чи «Отримала» за імʼям того, хто діє. */
export const byGender = (name: string, masculine: string, feminineForm: string) => (feminine(name) ? feminineForm : masculine);

const cyrillic = (name: string) => /[а-яіїєґ]$/i.test(name);

/**
 * Знахідний відмінок для «Попросити Олю». Лише прості закінчення; латиницю й незнайоме лишаємо як є,
 * бо краще «Попросити John», ніж зіпсоване імʼя.
 */
export function accusative(raw: string): string {
  const name = raw.trim();
  if (!cyrillic(name)) return name;
  if (/а$/i.test(name)) return name.slice(0, -1) + "у";
  if (/я$/i.test(name)) return name.slice(0, -1) + "ю";
  if (/й$/i.test(name)) return name.slice(0, -1) + "я";
  if (/ь$/i.test(name)) return name.slice(0, -1) + "я";
  if (/о$/i.test(name)) return name.slice(0, -1) + "а";
  if (/[бвгґджзклмнпрстфхцчшщ]$/i.test(name)) return name + "а";
  return name;
}

/** Давальний відмінок для «Запропонувати Олі», «Соломії за помиті вікна». */
export function dative(raw: string): string {
  const name = raw.trim();
  if (!cyrillic(name)) return name;
  if (/[аеєиіїоуюя]я$/i.test(name)) return name.slice(0, -1) + "ї";
  if (/[ая]$/i.test(name)) return name.slice(0, -1) + "і";
  if (/й$/i.test(name)) return name.slice(0, -1) + "ю";
  if (/ь$/i.test(name)) return name.slice(0, -1) + "ю";
  if (/о$/i.test(name)) return name.slice(0, -1) + "ові";
  if (/[бвгґджзклмнпрстфхцчшщ]$/i.test(name)) return name + "ові";
  return name;
}

/** Родовий відмінок для вкладок «Олі», «Тараса»: у жіночих імен він збігається з давальним, у чоловічих — зі знахідним. */
export const genitive = (raw: string) => (feminine(raw) ? dative(raw) : accusative(raw));

/** Орудний відмінок для «Помінятись з Олею», «з Тарасом». */
export function instrumental(raw: string): string {
  const name = raw.trim();
  if (!cyrillic(name)) return name;
  if (/[аеєиіїоуюя]я$/i.test(name)) return name.slice(0, -1) + "єю";
  if (/я$/i.test(name)) return name.slice(0, -1) + "ею";
  if (/[жчшщ]а$/i.test(name)) return name.slice(0, -1) + "ею";
  if (/а$/i.test(name)) return name.slice(0, -1) + "ою";
  if (/й$/i.test(name)) return name.slice(0, -1) + "єм";
  if (/ь$/i.test(name)) return name.slice(0, -1) + "ем";
  if (/о$/i.test(name)) return name.slice(0, -1) + "ом";
  if (/[жчшщц]$/i.test(name)) return name + "ем";
  if (/[бвгґдзклмнпрстфх]$/i.test(name)) return name + "ом";
  return name;
}

/** Підпис під імʼям у «Своїх». */
export function memberNote(member: { displayName: string; role: Role; isMe: boolean }): string | undefined {
  if (member.isMe) return "Це ти";
  if (member.role === "OWNER") return byGender(member.displayName, "Поставив халабуду", "Поставила халабуду");
  if (member.role === "CHILD") return "Дитина";
  return undefined;
}
