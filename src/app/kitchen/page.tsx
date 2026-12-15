"use client";

import { Camera, LinkSimple, PencilSimple, Plus } from "@phosphor-icons/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useRef, useState } from "react";
import { ActionRow, ActionSheet } from "@/ui/action-sheet";
import { IconButton } from "@/ui/button";
import { Toast } from "@/ui/toast";
import { api } from "../_client/api";
import { useCurrentSpaceId, usePantry } from "../_client/data";
import { MenuPane } from "../_screens/menu";
import { PantryPane } from "../_screens/pantry";
import { ProductForm } from "../_screens/product-form";
import { LinkSheet, RecipeForm, type RecipeStart } from "../_screens/recipe-form";
import { RecipesPane } from "../_screens/recipes";

type Pane = "menu" | "recipes" | "pantry";
const PANES: { key: Pane; label: string }[] = [
  { key: "menu", label: "Меню" },
  { key: "recipes", label: "Рецепти" },
  { key: "pantry", label: "Запаси" },
];

type Open = null | "addRecipe" | "link" | "addReceipt" | "product" | { recipe: RecipeStart };

export default function KitchenPage() {
  return (
    <Suspense>
      <KitchenScreen />
    </Suspense>
  );
}

function KitchenScreen() {
  const search = useSearchParams();
  const router = useRouter();
  const spaceId = useCurrentSpaceId();
  const tab = search.get("tab");
  const pane: Pane = tab === "pantry" || tab === "recipes" ? tab : "menu";
  const pantry = usePantry(pane === "pantry" ? spaceId : undefined);
  const [open, setOpen] = useState<Open>(null);
  const [toast, setToast] = useState<string | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const close = useCallback(() => setOpen(null), []);
  const notebook = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const readNotebook = async (picked: File) => {
    if (!spaceId) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("photo", picked);
      form.append("kind", "notebook");
      const result = await api<{ photo: string; url: string }>(`/spaces/${spaceId}/photos`, { method: "POST", body: form });
      setOpen({ recipe: { photos: [{ name: result.photo, url: result.url }] } });
    } catch {
      setToast("Фото не вийшло завантажити");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col">
      <header className="flex min-h-11 flex-none items-center justify-between gap-3 px-5 pb-3" style={{ paddingTop: "calc(12px + var(--inset-top))" }}>
        <h1 className="t-large m-0 text-ink">Кухня</h1>
        {pane !== "menu" && (
          <IconButton
            label={pane === "pantry" ? "Поповнити запаси" : "Додати рецепт"}
            disabled={!spaceId}
            onClick={() => setOpen(pane === "pantry" ? "addReceipt" : "addRecipe")}
          >
            <Plus size={22} weight="bold" aria-hidden="true" />
          </IconButton>
        )}
      </header>

      <nav aria-label="Розділи кухні" className="mx-4 mb-4 flex flex-none rounded-[25px] bg-fill p-[3px]">
        {PANES.map((p) => (
          <button
            key={p.key}
            type="button"
            aria-current={p.key === pane ? "page" : undefined}
            onClick={() => router.replace(p.key === "menu" ? "/kitchen" : `/kitchen?tab=${p.key}`)}
            className={`min-h-11 flex-1 cursor-pointer rounded-[22px] border-0 text-[15px] font-semibold ${p.key === pane ? "bg-segsel text-ink" : "bg-transparent text-muted"}`}
          >
            {p.label}
          </button>
        ))}
      </nav>

      {pane === "pantry" ? <PantryPane spaceId={spaceId} /> : pane === "recipes" ? <RecipesPane spaceId={spaceId} /> : <MenuPane spaceId={spaceId} />}

      <input
        ref={notebook}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) void readNotebook(picked);
          e.target.value = "";
        }}
      />

      {open === "addRecipe" && (
        <ActionSheet title="Новий рецепт" onClose={close}>
          <ActionRow
            icon={<Camera size={26} aria-hidden="true" />}
            title="Сфотографувати зошит"
            subtitle="Розберемо продукти й кроки, ти перевіриш"
            disabled={uploading}
            onClick={() => notebook.current?.click()}
          />
          <ActionRow
            icon={<LinkSimple size={26} aria-hidden="true" />}
            title="Вставити посилання"
            subtitle="Заберемо рецепт зі сторінки без реклами"
            onClick={() => setOpen("link")}
          />
          <ActionRow
            icon={<PencilSimple size={26} aria-hidden="true" />}
            title="Написати самому"
            subtitle="Вистачить назви й кількох продуктів"
            onClick={() => setOpen({ recipe: {} })}
          />
        </ActionSheet>
      )}
      {open === "addReceipt" && (
        <ActionSheet title="Поповнити запаси" onClose={close}>
          <ActionRow
            icon={<PencilSimple size={26} aria-hidden="true" />}
            title="Додати вручну"
            subtitle="Один продукт, без чека"
            onClick={() => setOpen("product")}
          />
        </ActionSheet>
      )}
      {open === "link" && spaceId && <LinkSheet spaceId={spaceId} onClose={close} onDraft={(recipe) => setOpen({ recipe })} />}
      {open === "product" && spaceId && pantry.data && <ProductForm spaceId={spaceId} pantry={pantry.data} onClose={close} onProblem={setToast} />}
      {open && typeof open === "object" && spaceId && <RecipeForm spaceId={spaceId} start={open.recipe} onClose={close} onProblem={setToast} />}
      {toast && <Toast text={toast} onClose={closeToast} />}
    </div>
  );
}
