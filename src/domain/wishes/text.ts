// Тексти вішліста, спільні для сервера й екранів.

/** «1800» → «1 800 грн»; написане словами лишаємо як є. Нерозривний пробіл, щоб ціна не ламалась у рядку. */
export function priceText(raw: string): string {
  const digits = raw.replace(/\s/g, "");
  if (!/^\d+$/.test(digits)) return raw;
  return `${digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ")} грн`;
}

/**
 * Підпис на картці: перше речення деталей з малої літери, як «38 розмір» у макеті.
 * Решту видно в самому бажанні.
 */
export function wishSubtitle(note: string | null): string | null {
  const first = note?.split(/(?<=[.!?])\s+|\n/)[0]?.replace(/[.!]$/, "").trim();
  if (!first) return null;
  // «ATB» чи «iPhone» лишаємо як є: малою робимо лише звичайне слово з великої.
  return /^\p{Lu}\p{Ll}/u.test(first) ? first.charAt(0).toLocaleLowerCase("uk") + first.slice(1) : first;
}
