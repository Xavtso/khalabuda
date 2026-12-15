import { dayWhen } from "@/domain/time";
import type { TaskView } from "./data";

/** Хвіст рядка «Оля просить…» на «Домі»: «до 19:00» сьогодні, «, у суботу» в інший день. */
export function dueOnCard(task: Pick<TaskView, "dueDate" | "dueTime">, today: string): string {
  if (!task.dueDate) return "";
  if (task.dueDate === today) return task.dueTime ? ` до ${task.dueTime}` : "";
  return `, ${dayWhen(task.dueDate, today)}`;
}

/** Хвіст на екрані просьби: «, сьогодні до 19:00». */
export function dueOnPage(task: Pick<TaskView, "dueDate" | "dueTime">, today: string): string {
  if (!task.dueDate) return "";
  return `, ${dayWhen(task.dueDate, today)}${task.dueTime ? ` до ${task.dueTime}` : ""}`;
}

/** Нагорода, яку справді обіцяли: собі ніхто не винен. */
export function promised(task: TaskView): string | null {
  return task.reward && task.author.id !== task.assignee?.id ? task.reward : null;
}
