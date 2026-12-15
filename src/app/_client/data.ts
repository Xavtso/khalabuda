"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Plaid } from "@/ui/avatar";
import { api, ApiError } from "./api";
import type { ThemePreference } from "./theme";

export type Role = "OWNER" | "ADULT" | "CHILD";

export interface Me {
  user: { id: string; displayName: string; theme: ThemePreference };
  spaces: { id: string; name: string; timezone: string; role: Role; plaid: Plaid }[];
  /** Імʼя бота без @; порожнє, якщо бота не налаштовано. */
  bot: string;
}

export interface SpaceView {
  space: { id: string; name: string; timezone: string; statsEnabled: boolean };
  me: { id: string; role: Role; plaid: Plaid };
  members: { id: string; displayName: string; plaid: Plaid; role: Role; isMe: boolean }[];
  freePlaids: Plaid[];
}

export interface InvitePreview {
  spaceId: string;
  spaceName: string;
  inviterName: string;
  alreadyMember: boolean;
  members: { name: string; plaid: Plaid }[];
  freePlaids: Plaid[];
}

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/me") });
}

/** Халабуда, яку показуємо: та, куди людина зайшла останньою (сервер віддає її першою). */
export function useCurrentSpaceId(): string | undefined {
  return useMe().data?.spaces[0]?.id;
}

// Ключ даних халабуди завжди починається зі spaceId: зміна скидає лише свої ключі.
export function useSpace(spaceId: string | undefined) {
  return useQuery({
    queryKey: [spaceId, "space"],
    queryFn: () => api<SpaceView>(`/spaces/${spaceId}`),
    enabled: !!spaceId,
  });
}

export function useInvite(token: string) {
  return useQuery({
    queryKey: ["invite", token],
    queryFn: () => api<InvitePreview>(`/invites/${encodeURIComponent(token)}`),
    enabled: !!token,
    // Прострочене не оживе від повтору, а 10-секундне опитування тут лише показувало б нові клаптики.
    retry: (count, error) => !(error instanceof ApiError) && count < 2,
  });
}

export type TaskStatus = "OPEN" | "REQUESTED" | "COUNTERED" | "ACCEPTED" | "DECLINED" | "SUBMITTED" | "DONE" | "CANCELLED";

export interface Person {
  id: string;
  name: string;
  plaid: Plaid | null;
}

export interface TaskView {
  id: string;
  title: string;
  note: string | null;
  status: TaskStatus;
  reward: string | null;
  counterReward: string | null;
  counterDue: string | null;
  dueDate: string | null;
  dueTime: string | null;
  completedAt: string | null;
  rewardGivenAt: string | null;
  author: Person;
  assignee: Person | null;
  /** Справа з черги: рядок веде на екран черги. */
  seriesId: string | null;
}

export interface QueueInvite {
  seriesId: string;
  title: string;
  schedule: string;
  reward: string | null;
  author: Person;
}

export interface SwapAsk {
  taskId: string;
  seriesId: string;
  title: string;
  from: Person;
  /** Мій день, який я беру, і його день, який віддаю: «сьогодні», «пт 18». */
  take: string;
  give: string | null;
}

export interface HomeTasks {
  today: string;
  asks: TaskView[];
  invites: QueueInvite[];
  swaps: SwapAsk[];
  queueNext: Record<string, { id: string | null; name: string; when: string }>;
  mine: TaskView[];
  later: TaskView[];
  requests: TaskView[];
  open: TaskView[];
  suggestions: { titles: string[]; rewards: string[] };
}

export interface RewardTicket {
  taskId: string;
  reward: string;
  title: string;
  person: Person;
}

export function useHomeTasks(spaceId: string | undefined) {
  return useQuery({
    queryKey: [spaceId, "tasks"],
    queryFn: () => api<HomeTasks>(`/spaces/${spaceId}/tasks`),
    enabled: !!spaceId,
  });
}

export function useTask(spaceId: string | undefined, taskId: string) {
  return useQuery({
    queryKey: [spaceId, "task", taskId],
    queryFn: () => api<{ today: string; task: TaskView }>(`/spaces/${spaceId}/tasks/${taskId}`),
    enabled: !!spaceId,
    retry: (count, error) => !(error instanceof ApiError) && count < 2,
  });
}

export function useRewards(spaceId: string | undefined) {
  return useQuery({
    queryKey: [spaceId, "rewards"],
    queryFn: () => api<{ owedToMe: RewardTicket[]; iOwe: RewardTicket[] }>(`/spaces/${spaceId}/rewards`),
    enabled: !!spaceId,
  });
}

export type StatsPeriod = "week" | "month" | "half" | "year";
export type StatsMetric = "shop" | "requests" | "cooking" | "plans";

export interface StatsView {
  period: StatsPeriod;
  title: string;
  total: number;
  people: { id: string; name: string; plaid: Plaid | null; isMe: boolean; total: number; counts: Record<StatsMetric, number> }[];
  prize: { text: string; times: number } | null;
}

export function useStats(spaceId: string | undefined, period: StatsPeriod, enabled = true) {
  return useQuery({
    queryKey: [spaceId, "stats", period],
    queryFn: () => api<StatsView>(`/spaces/${spaceId}/stats?period=${period}`),
    enabled: !!spaceId && enabled,
    // Інший період показуємо поверх старих цифр, а не через порожню картку.
    placeholderData: keepPreviousData,
  });
}

export type TaskAction =
  | "take"
  | "accept"
  | "counter"
  | "acceptTerms"
  | "propose"
  | "decline"
  | "done"
  | "confirm"
  | "reject"
  | "cancel"
  | "rewardGiven";

/** Крок із таблиці 4.2. Після нього скидаємо всі дані цієї халабуди: справа могла переїхати між розділами. */
export function useTaskAction(spaceId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, action, reward, due }: { taskId: string; action: TaskAction; reward?: string | null; due?: string | null }) =>
      api(`/spaces/${spaceId}/tasks/${taskId}/actions`, { method: "POST", body: JSON.stringify({ action, reward, due }) }),
    onSettled: () => client.invalidateQueries({ queryKey: [spaceId] }),
  });
}

// ---------- Черги ----------

export type RepeatFreq = "DAILY" | "WEEKLY" | "MONTHLY";

export interface SeriesView {
  today: string;
  id: string;
  title: string;
  reward: string | null;
  schedule: string;
  freq: RepeatFreq;
  weekdays: number[];
  archived: boolean;
  swapping: boolean;
  author: Person;
  members: { person: Person; accepted: boolean }[];
  invited: boolean;
  open: { id: string; dueDate: string | null; assignee: Person | null; swapTo: Person | null; status: TaskStatus } | null;
  upcoming: { date: string; label: string; person: Person | null }[];
  history: { person: Person | null; date: string }[];
  justDone: { taskId: string; date: string } | null;
}

export interface SeriesInput {
  title: string;
  freq: RepeatFreq;
  weekdays: number[];
  reward: string | null;
  queue: string[];
}

export function useSeries(spaceId: string | undefined, seriesId: string) {
  return useQuery({
    queryKey: [spaceId, "series", seriesId],
    queryFn: () => api<SeriesView>(`/spaces/${spaceId}/series/${seriesId}`),
    enabled: !!spaceId,
    retry: (count, error) => !(error instanceof ApiError) && count < 2,
  });
}

export type QueueAction = "askSwap" | "agreeSwap" | "declineSwap" | "cancelSwap" | "undo";

/** Обмін днем і «Повернути». Після них скидаємо дані халабуди: справа могла перейти до іншої людини. */
export function useQueueAction(spaceId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, action }: { taskId: string; action: QueueAction }) =>
      api(`/spaces/${spaceId}/tasks/${taskId}/queue`, { method: "POST", body: JSON.stringify({ action }) }),
    onSettled: () => client.invalidateQueries({ queryKey: [spaceId] }),
  });
}

/** «Домовились» чи «Не можу» на запрошення в чергу. */
export function useSeriesAnswer(spaceId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ seriesId, agree }: { seriesId: string; agree: boolean }) =>
      api(`/spaces/${spaceId}/series/${seriesId}/answer`, { method: "POST", body: JSON.stringify({ agree }) }),
    onSettled: () => client.invalidateQueries({ queryKey: [spaceId] }),
  });
}

// ---------- Календар ----------

export type EventRepeat = "NONE" | "WEEKLY" | "MONTHLY" | "YEARLY";
export type EventRemind = "DAY" | "HOUR" | "NONE";
export type EditScope = "one" | "following";

interface OccurrenceBase {
  id: string;
  /** Первісний початок повтору: за ним змінюють саме цей раз. */
  at: string;
  date: string;
  start: string | null;
  end: string | null;
  allDay: boolean;
}

/** Чужий сюрприз: лише час. */
export interface BusyOccurrence extends OccurrenceBase {
  busy: true;
}

export interface OpenOccurrence extends OccurrenceBase {
  busy: false;
  title: string;
  place: string | null;
  who: string;
  people: Person[];
  repeats: boolean;
  surprise: boolean;
  mine: boolean;
  /** Блок з календаря телефона: не відкривається. */
  external?: boolean;
}

export type Occurrence = BusyOccurrence | OpenOccurrence;

export interface PhoneCalendars {
  links: { id: string; label: string; provider: string; shareMode: "TITLES" | "BUSY"; broken: boolean }[];
  apple: boolean;
  onlyMine: boolean;
}

export function usePhoneCalendars(spaceId: string | undefined) {
  return useQuery({
    queryKey: [spaceId, "calendars"],
    queryFn: () => api<PhoneCalendars>(`/spaces/${spaceId}/calendars`),
    enabled: !!spaceId,
  });
}

export interface CalendarDays {
  today: string;
  digestAt: string | null;
  days: { date: string; events: Occurrence[] }[];
}

export interface EventEdit {
  date: string;
  start: string | null;
  minutes: number | null;
  repeat: EventRepeat;
  remind: EventRemind;
  surprise: boolean;
  members: string[];
  first: boolean;
}

export interface EventInput {
  title: string;
  date: string;
  start: string | null;
  minutes: number | null;
  repeat: EventRepeat;
  remind: EventRemind;
  surprise: boolean;
  members: string[];
}

/** Дні календаря від from (без нього — від сьогодні). */
export function useCalendar(spaceId: string | undefined, from: string | null, days: number) {
  return useQuery({
    queryKey: [spaceId, "calendar", from, days],
    queryFn: () => api<CalendarDays>(`/spaces/${spaceId}/calendar?${from ? `from=${from}&` : ""}days=${days}`),
    enabled: !!spaceId,
  });
}

export function useEvent(spaceId: string | undefined, eventId: string | null, at: string | null) {
  return useQuery({
    queryKey: [spaceId, "event", eventId, at],
    queryFn: () => api<OpenOccurrence & { edit?: EventEdit }>(`/spaces/${spaceId}/events/${eventId}${at ? `?at=${encodeURIComponent(at)}` : ""}`),
    enabled: !!spaceId && !!eventId,
    retry: (count, error) => !(error instanceof ApiError) && count < 2,
  });
}

// ---------- Покупки ----------

export type ItemPriority = "NEED" | "WANT";

export interface ShoppingItemView {
  id: string;
  name: string;
  amount: number | null;
  unit: string | null;
  details: string | null;
  brand: string | null;
  priority: ItemPriority;
  picture: string | null;
  addedBy: Person;
  boughtBy: Person | null;
}

export type ProductKind = "MEAT" | "FISH" | "COOKED" | "BREAD" | "DAIRY" | "PRODUCE" | "HARD_CHEESE" | "EGGS" | "STABLE" | "OTHER" | "NOT_FOOD";

export interface ProductHint {
  name: string;
  picture: string | null;
  /** Лише в підказках назви: для «часто берете» тип і полиця не потрібні. */
  kind?: ProductKind;
  place?: Place;
}

export interface ShoppingList {
  need: ShoppingItemView[];
  want: ShoppingItemView[];
  cart: ShoppingItemView[];
  usual: ProductHint[];
}

export interface ItemInput {
  name: string;
  amount: number | null;
  unit: string | null;
  details: string | null;
  brand: string | null;
  priority: ItemPriority;
  photo?: string | null;
}

export type BoughtResult = { state: "bought" } | { state: "already"; by: Person | null } | { state: "returned" };

export function useShopping(spaceId: string | undefined) {
  return useQuery({
    queryKey: [spaceId, "shopping"],
    queryFn: () => api<ShoppingList>(`/spaces/${spaceId}/shopping`),
    enabled: !!spaceId,
  });
}

/** Назви для підказок у формі. Міняються лише тоді, коли хтось додає новий продукт. */
export function useProductHints(spaceId: string | undefined) {
  return useQuery({
    queryKey: [spaceId, "products"],
    queryFn: () => api<ProductHint[]>(`/spaces/${spaceId}/products`),
    enabled: !!spaceId,
    staleTime: 5 * 60_000,
    refetchInterval: false,
  });
}

// ---------- Кухня ----------

export type StockLevel = "HAVE" | "LOW" | "OUT";
export type Place = "FRIDGE" | "SHELF" | "FREEZER";
export type TrackedKind = "MEAT" | "FISH" | "COOKED" | "BREAD" | "DAIRY" | "PRODUCE" | "HARD_CHEESE" | "EGGS";

export interface PantryProduct {
  productId: string;
  name: string;
  picture: string | null;
  level: StockLevel;
}

export interface PantryView {
  soon: { productId: string; name: string; picture: string | null; label: string; urgent: boolean }[];
  low: PantryProduct[];
  lowListed: boolean;
  shelves: { place: Place; items: PantryProduct[] }[];
  eatDays: { name: string; days: number }[];
  kindDays: Record<TrackedKind, number>;
}

export interface LevelsResult {
  before: { productId: string; level: StockLevel }[];
  added: string[];
  names: string[];
}

export function usePantry(spaceId: string | undefined) {
  return useQuery({
    queryKey: [spaceId, "pantry"],
    queryFn: () => api<PantryView>(`/spaces/${spaceId}/pantry`),
    enabled: !!spaceId,
  });
}

export function useShelfLife(spaceId: string | undefined) {
  return useQuery({
    queryKey: [spaceId, "shelf-life"],
    queryFn: () => api<{ kinds: { kind: TrackedKind; days: number }[] }>(`/spaces/${spaceId}/shelf-life`),
    enabled: !!spaceId,
  });
}

export interface IngredientLine {
  name: string;
  amount: number | null;
  unit: string | null;
  optional: boolean;
}

export interface RecipeCard {
  id: string;
  title: string;
  minutes: number | null;
  origin: string | null;
  cover: string | null;
  haveAll: boolean;
  missing: { name: string; picture: string | null }[];
  products: string[];
}

export interface RecipeInput {
  title: string;
  minutes: number | null;
  origin: string | null;
  steps: string | null;
  servings: number | null;
  ingredients: IngredientLine[];
  cover: string | null;
  photos: string[];
  sourceUrl: string | null;
}

export interface RecipeEdit extends Omit<RecipeInput, "steps"> {
  steps: string;
}

export interface RecipeView {
  id: string;
  title: string;
  minutes: number | null;
  origin: string | null;
  source: string | null;
  cover: string | null;
  photos: string[];
  steps: string[];
  servings: number;
  ingredients: (IngredientLine & { productId: string; picture: string | null; level: StockLevel | null; missing: boolean; listed: boolean })[];
  edit: RecipeEdit;
}

/** Чернетка з посилання: ще не збережена, людина перевіряє її у формі. */
export interface RecipeDraft {
  title: string;
  minutes: number | null;
  servings: number | null;
  ingredients: IngredientLine[];
  steps: string;
  cover: string | null;
  coverUrl: string | null;
  sourceUrl: string;
}

export function useRecipes(spaceId: string | undefined) {
  return useQuery({
    queryKey: [spaceId, "recipes"],
    queryFn: () => api<RecipeCard[]>(`/spaces/${spaceId}/recipes`),
    enabled: !!spaceId,
  });
}

export function useRecipe(spaceId: string | undefined, recipeId: string) {
  return useQuery({
    queryKey: [spaceId, "recipe", recipeId],
    queryFn: () => api<RecipeView>(`/spaces/${spaceId}/recipes/${recipeId}`),
    enabled: !!spaceId,
    retry: (count, error) => !(error instanceof ApiError) && count < 2,
  });
}

// ---------- Меню ----------

export type Meal = "BREAKFAST" | "LUNCH" | "DINNER";
export type PlanKind = "RECIPE" | "TEXT" | "ORDER" | "LEFTOVERS" | "ASK";

export interface DishState {
  id: string;
  title: string;
  cover: string | null;
  haveAll: boolean;
  missing: number;
  listed: string[];
  soon: { text: string; left: number } | null;
}

export interface PlanView {
  id: string;
  date: string;
  meal: Meal;
  kind: PlanKind;
  dish: DishState | null;
  cookId: string | null;
  cooked: boolean;
}

export interface MenuDay {
  today: string;
  meals: { meal: Meal; plan: PlanView | null; choices: (DishState & { people: string[] })[] }[];
  week: { date: string; plan: PlanView | null }[];
  ask: { date: string; show: boolean; people: string[] };
}

export interface NeedRow {
  productId: string;
  name: string;
  picture: string | null;
  amount: number | null;
  unit: string | null;
  uses: { recipeId: string; title: string; date: string }[];
}

export interface MenuWeek {
  today: string;
  days: { date: string; plan: PlanView | null; wishes: { title: string; cover: string | null }[] }[];
  need: NeedRow[];
}

export interface MealAskView {
  date: string;
  meals: { meal: Meal; mine: string | null; options: { id: string; title: string; cover: string | null; people: string[] }[] }[];
}

export interface WheelSpinView {
  attempt: number;
  winnerId: string | null;
  participantIds: string[];
  includeOrder: boolean;
}

export function useMenu(spaceId: string | undefined) {
  return useQuery({ queryKey: [spaceId, "menu", "day"], queryFn: () => api<MenuDay>(`/spaces/${spaceId}/menu`), enabled: !!spaceId });
}

export function useMenuWeek(spaceId: string | undefined, meal: Meal) {
  return useQuery({
    queryKey: [spaceId, "menu", "week", meal],
    queryFn: () => api<MenuWeek>(`/spaces/${spaceId}/menu/week?meal=${meal}`),
    enabled: !!spaceId,
  });
}

export function useMenuOptions(spaceId: string | undefined) {
  return useQuery({ queryKey: [spaceId, "menu", "options"], queryFn: () => api<DishState[]>(`/spaces/${spaceId}/menu/options`), enabled: !!spaceId });
}

export function useMealAsk(spaceId: string | undefined) {
  return useQuery({ queryKey: [spaceId, "menu", "ask"], queryFn: () => api<MealAskView>(`/spaces/${spaceId}/menu/wishes`), enabled: !!spaceId });
}

export function useWheel(spaceId: string | undefined, date: string, meal: Meal) {
  return useQuery({
    queryKey: [spaceId, "menu", "wheel", date, meal],
    queryFn: () => api<{ latest: WheelSpinView | null }>(`/spaces/${spaceId}/menu/wheel?date=${date}&meal=${meal}`),
    enabled: !!spaceId && !!date,
    // Результат колеса на екрані не міняємо посеред анімації: оновлюємо лише після «Перекрутити».
    refetchInterval: false,
  });
}

// ---------- Вішліст ----------

export interface WishView {
  id: string;
  ownerId: string;
  title: string;
  note: string | null;
  price: string | null;
  url: string | null;
  /** Імʼя файлу фото, image — підписане посилання на нього. */
  photo: string | null;
  image: string | null;
}

/** Чуже бажання. Свої приходять без giverId зовсім: сервер його не віддає (4.6). */
export interface TheirWish extends WishView {
  giverId: string | null;
}

export interface WishBoard {
  mine: WishView[];
  theirs: TheirWish[];
}

export interface WishInput {
  title: string;
  url: string | null;
  image: string | null;
  price: string | null;
  note: string | null;
}

export interface WishPreview {
  photos: { name: string; url: string }[];
  title: string | null;
  price: string | null;
}

export function useWishes(spaceId: string | undefined) {
  return useQuery({ queryKey: [spaceId, "wishes"], queryFn: () => api<WishBoard>(`/spaces/${spaceId}/wishes`), enabled: !!spaceId });
}

// ---------- Чеки ----------

export interface ReceiptGuess {
  name: string;
  picture: string | null;
}

export interface ReceiptView {
  id: string;
  title: string;
  applied: boolean;
  complete: boolean;
  questions: { lineId: string; printed: string; guesses: ReceiptGuess[] }[];
  home: { lineId: string; name: string; quantity: string | null; picture: string | null }[];
  other: string[];
}

export type AddReceiptResult = { state: "review"; receiptId: string } | { state: "already" } | { state: "unreadable" };

export function useReceipt(spaceId: string | undefined, receiptId: string) {
  return useQuery({
    queryKey: [spaceId, "receipt", receiptId],
    queryFn: () => api<ReceiptView>(`/spaces/${spaceId}/receipts/${receiptId}`),
    enabled: !!spaceId,
    // Чек бачить лише той, хто його завантажив, і поки він перевіряє, ніхто інший його не змінить.
    refetchInterval: false,
  });
}
