import type { Role } from "./data";

// Telegram не каже, хто жінка, а хто чоловік. Українські жіночі імена майже завжди на -а/-я,
// тож за останньою літерою вгадуємо «Поставила» чи «Поставив». Помилка можлива на Миколі чи Іллі.
const feminine = (name: string) => /[ая]$/i.test(name.trim());

/** Підпис під імʼям у «Своїх». */
export function memberNote(member: { displayName: string; role: Role; isMe: boolean }): string | undefined {
  if (member.isMe) return "Це ти";
  if (member.role === "OWNER") return feminine(member.displayName) ? "Поставила халабуду" : "Поставив халабуду";
  if (member.role === "CHILD") return "Дитина";
  return undefined;
}
