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

export const SeriesSchema = z.object({
  title: Text,
  freq: z.enum(["DAILY", "WEEKLY", "MONTHLY"]),
  weekdays: z.array(z.number().int()).max(7),
  reward: Text.nullable(),
  queue: z.array(z.string().max(64)).max(12),
});

export const AgreeSchema = z.object({ agree: z.boolean() });

export const QueueActionSchema = z.object({ action: z.enum(["askSwap", "agreeSwap", "declineSwap", "cancelSwap", "undo"]) });

export const EventSchema = z.object({
  title: Text,
  date: z.string().max(10),
  start: z.string().max(5).nullable(),
  minutes: z.number().int().nullable(),
  repeat: z.enum(["NONE", "WEEKLY", "MONTHLY", "YEARLY"]),
  remind: z.enum(["DAY", "HOUR", "NONE"]),
  surprise: z.boolean(),
  members: z.array(z.string().max(64)).max(12),
});

export const EditScopeSchema = z.enum(["one", "following"]);
