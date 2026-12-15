import { notFound } from "next/navigation";
import { appEnv } from "@/server/env";
import { Showcase } from "./showcase";

// APP_ENV читаємо на сервері під час запиту, а не під час збірки: образ той самий для staging і production.
export const dynamic = "force-dynamic";

// Вітрина компонентів для розробки й staging. У production її немає.
export default function UiPage() {
  if (appEnv() === "production") notFound();
  return (
    <div className="grid gap-6 bg-scrim p-6 lg:grid-cols-2">
      <Showcase theme="light" />
      <Showcase theme="dark" />
    </div>
  );
}
