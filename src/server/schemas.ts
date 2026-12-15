import { z } from "zod";
import { NAME_MAX } from "@/domain/products/amount";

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
  recipeId: z.string().max(64).nullable().optional(),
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

const Id = z.string().max(64);
const PhotoName = z.string().max(64);

export const LevelsSchema = z.object({ productIds: z.array(Id).min(1).max(100), level: z.enum(["HAVE", "LOW", "OUT"]) });

export const UndoLevelsSchema = z.object({
  before: z.array(z.object({ productId: Id, level: z.enum(["HAVE", "LOW", "OUT"]) })).min(1).max(100),
  added: z.array(Id).max(100),
});

export const PutProductSchema = z.object({
  name: Text,
  place: z.enum(["FRIDGE", "SHELF", "FREEZER"]),
  level: z.enum(["HAVE", "LOW"]),
  eatDays: z.number().int().nullable(),
  note: Text.nullable(),
  photo: PhotoName.nullable().optional(),
});

export const ShelfLifeSchema = z.object({ kind: z.string().max(20), days: z.number().int() });

export const RecipeSchema = z.object({
  title: Text,
  minutes: z.number().int().nullable(),
  origin: z.string().max(20).nullable(),
  steps: z.string().max(5000).nullable(),
  servings: z.number().int().nullable(),
  ingredients: z
    .array(z.object({ name: Text, amount: z.number().nullable(), unit: z.string().max(20).nullable(), optional: z.boolean() }))
    .max(60),
  cover: PhotoName.nullable(),
  photos: z.array(PhotoName).max(6),
  sourceUrl: Text.nullable(),
});

export const RecipeBuySchema = z.object({ servings: z.number().int(), productIds: z.array(Id).max(60) });
export const RecipeCookedSchema = z.object({ ranOut: z.array(Id).max(60) });
export const RecipeImportSchema = z.object({ url: Text });

// ---------- Меню ----------

const MealSchema = z.enum(["BREAKFAST", "LUNCH", "DINNER"]);
const Date10 = z.string().max(10);

export const PlanSchema = z.object({ date: Date10, meal: MealSchema, kind: z.enum(["RECIPE", "ORDER", "LEFTOVERS", "ASK"]), recipeId: Id.nullable() });
export const CookSchema = z.object({ date: Date10, meal: MealSchema, cookId: Id.nullable(), via: z.literal("REQUEST").optional() });
export const MoveSchema = z.object({ date: Date10, meal: MealSchema, to: Date10 });
export const FillSchema = z.object({ meal: MealSchema });
export const UndoFillSchema = z.object({ filled: z.array(z.object({ id: Id, recipeId: Id })).max(7) });
export const WeekBuySchema = z.object({ productIds: z.array(Id).max(200) });
export const WishesSchema = z.object({ date: Date10, choices: z.array(z.object({ meal: MealSchema, choice: Id.nullable() })).max(3) });
export const SpinSchema = z.object({
  date: Date10,
  meal: MealSchema,
  attempt: z.number().int(),
  participantIds: z.array(Id).max(6),
  includeOrder: z.boolean(),
});

export const WishSchema = z.object({
  title: Text,
  url: Text.nullable(),
  image: PhotoName.nullable(),
  price: z.string().max(60).nullable(),
  note: z.string().max(1200).nullable(),
});
export const NewWishSchema = WishSchema.extend({ id: z.string().max(64) });
export const WishPreviewSchema = z.object({ url: Text });

// Чек: на сотню рядків вистачить і найбільшої закупівлі.
export const ApplyReceiptSchema = z.object({
  off: z.array(Id).max(300),
  answers: z.array(z.object({ lineId: Id, name: z.string().trim().min(1).max(NAME_MAX).nullable() })).max(300),
});
