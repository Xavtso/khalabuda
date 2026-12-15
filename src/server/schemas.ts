import { z } from "zod";

// Спільні частини тіл запитів. Самі правила перевіряє домен.
export const PlaidSchema = z.enum(["RED", "BLUE", "GREEN", "AMBER", "TEAL", "PLUM"]);
export const ThemeSchema = z.enum(["TELEGRAM", "LIGHT", "DARK"]);

const Text = z.string().max(500);
const Day = z.string().max(10).nullable();

export const TaskInputSchema = z.object({
  title: Text,
  dueDate: Day,
  assigneeId: z.string().max(64).nullable(),
  reward: Text.nullable(),
});

export const TaskActionSchema = z.object({
  action: z.enum(["take", "accept", "counter", "acceptTerms", "propose", "decline", "done", "confirm", "reject", "cancel", "rewardGiven"]),
  reward: Text.nullable().optional(),
  due: Day.optional(),
});
