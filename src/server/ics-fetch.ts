import type { IcsFetch, Sealer } from "@/domain/phone-calendars";
import { fetchChecked } from "./safe-fetch";
import { seal, unseal } from "./secrets";

// Великий календар за кілька років — сотні кілобайтів; 5 МБ із запасом.
const ICS_MAX_BYTES = 5 * 1024 * 1024;
// Сервери календарів не завжди кажуть text/calendar: буває text/plain, octet-stream або нічого.
const ICS_TYPES = /^$|text\/(calendar|plain)|application\/(octet-stream|ics|x-ics|calendar)/i;

/** Адресу дає людина, тож ідемо туди лише через safe-fetch: у внутрішню мережу не пустить. */
export const fetchIcs: IcsFetch = async (url) => {
  const result = await fetchChecked(url, { maxBytes: ICS_MAX_BYTES, accept: ICS_TYPES });
  return "body" in result ? { text: result.body.toString("utf8") } : result;
};

export const sealer: Sealer = { seal, unseal };
