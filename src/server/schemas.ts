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

export const ShoppingItemSchema = z.object({
  name: Text,
  amount: z.number().nullable(),
  unit: z.string().max(20).nullable(),
  details: Text.nullable(),
  brand: Text.nullable(),
  priority: z.enum(["NEED", "WANT"]),
  photo: z.string().max(64).nullable().optional(),
});

export const BoughtSchema = z.object({ bought: z.boolean() });
