import { z } from "zod";

// Спільні частини тіл запитів. Самі правила перевіряє домен.
export const PlaidSchema = z.enum(["RED", "BLUE", "GREEN", "AMBER", "TEAL", "PLUM"]);
export const ThemeSchema = z.enum(["TELEGRAM", "LIGHT", "DARK"]);
