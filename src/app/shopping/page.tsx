"use client";

import { Check, Plus } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState, type ReactNode } from "react";
import { itemDetails } from "@/domain/products/amount";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card, SectionTitle } from "@/ui/card";
import { Chip, ChipRow } from "@/ui/controls";
import { Skeleton } from "@/ui/skeleton";
import { TabBar } from "@/ui/tabs";
import { Toast } from "@/ui/toast";
import { api } from "../_client/api";
import { useBought } from "../_client/bought";
import { useCurrentSpaceId, useShopping, useSpace, type ProductHint, type ShoppingItemView } from "../_client/data";
import { ItemForm, ProductPicture } from "../_screens/item-form";

/** «Покупки»: «Треба», «Хочеться», «У кошику» і «часто берете». */
export default function ShoppingPage() {
  const spaceId = useCurrentSpaceId();
  const space = useSpace(spaceId);
  const list = useShopping(spaceId);
  const client = useQueryClient();
  // undefined — форма закрита, null — нова покупка, рядок — «Змінити».
  const [editing, setEditing] = useState<string | null | undefined>(undefined);
  const [toast, setToast] = useState<string | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const { marks, toggle } = useBought(spaceId, setToast);
  const me = space.data?.me.id;

  const addUsual = useMutation({
    mutationFn: (name: string) =>
      api<{ id: string; existed: boolean; name: string }>(`/spaces/${spaceId}/shopping`, {
        method: "POST",
        body: JSON.stringify({ id: crypto.randomUUID(), name, amount: null, unit: null, details: null, brand: null, priority: "NEED" }),
      }),
    onSuccess: (result) => {
      if (result.existed) setToast(`«${result.name}» уже є в списку`);
    },
    onSettled: () => client.invalidateQueries({ queryKey: [spaceId, "shopping"] }),
    onError: () => setToast("Не вийшло додати. Спробуй ще раз"),
  });

  const data = list.data;
  // Своя позначка поверх даних сервера, доки запит у дорозі: рядок одразу їде в кошик і назад.
  const all = data ? [...data.need, ...data.want, ...data.cart] : [];
  const inCart = new Set(data?.cart.map((i) => i.id));
  const bought = (item: ShoppingItemView) => marks[item.id] ?? inCart.has(item.id);
  const need = all.filter((i) => !bought(i) && i.priority === "NEED");
  const want = all.filter((i) => !bought(i) && i.priority === "WANT");
  const cart = [...(data?.cart ?? []), ...all.filter((i) => !inCart.has(i.id))].filter(bought);
  const usual = (data?.usual ?? []).filter((u) => !(addUsual.isPending && addUsual.variables === u.name));
  const open = typeof editing === "string" ? all.find((i) => i.id === editing) : undefined;

  return (
    <div className="relative flex min-h-dvh flex-col">
      <header className="flex min-h-11 flex-none items-center justify-between gap-3 px-5 pb-3" style={{ paddingTop: "calc(12px + var(--inset-top))" }}>
        <h1 className="t-large m-0 text-ink">Покупки</h1>
      </header>
      <main className="flex flex-1 flex-col gap-[22px] px-4" style={{ paddingBottom: "calc(120px + var(--inset-bottom))" }}>
        <div className="flex flex-none flex-col gap-2.5">
          <Button size="lg" className="w-full" disabled={!spaceId} onClick={() => setEditing(null)}>
            <Plus size={20} weight="bold" aria-hidden="true" />
            Додати покупку
          </Button>
          {usual.length > 0 && <Usual items={usual} onPick={(name) => addUsual.mutate(name)} />}
        </div>

        {!data || !me ? (
          <Skeleton className="h-[186px] rounded-[22px]" />
        ) : (
          <>
            {need.length === 0 && want.length === 0 && (
              <Card>
                <p className="t-head m-0 flex min-h-14 items-center px-4">Усе купили</p>
              </Card>
            )}
            {need.length > 0 && (
              <Section title={<SectionTitle>Треба</SectionTitle>}>
                {need.map((i) => (
                  <ItemRow key={i.id} item={i} me={me} bought={false} onToggle={() => toggle(i, true)} onOpen={() => setEditing(i.id)} />
                ))}
              </Section>
            )}
            {want.length > 0 && (
              <Section title={<SectionTitle>Хочеться</SectionTitle>}>
                {want.map((i) => (
                  <ItemRow key={i.id} item={i} me={me} bought={false} onToggle={() => toggle(i, true)} onOpen={() => setEditing(i.id)} />
                ))}
              </Section>
            )}
            {cart.length > 0 && (
              <Section title={<h2 className="t-2 m-0 px-1 text-muted">У кошику {cart.length}</h2>}>
                {cart.map((i) => (
                  <ItemRow key={i.id} item={i} me={me} bought onToggle={() => toggle(i, false)} />
                ))}
              </Section>
            )}
          </>
        )}
      </main>
      <TabBar />
      {toast && <Toast text={toast} onClose={closeToast} />}
      {spaceId && (editing === null || open) && (
        <ItemForm
          key={editing ?? "new"}
          spaceId={spaceId}
          item={open}
          onClose={() => setEditing(undefined)}
          onExisting={(id, name) => {
            setToast(`«${name}» уже є в списку`);
            setEditing(id);
          }}
          onProblem={setToast}
        />
      )}
    </div>
  );
}

function Usual({ items, onPick }: { items: ProductHint[]; onPick: (name: string) => void }) {
  return (
    <ChipRow>
      {items.map((u) => (
        <Chip key={u.name} suggestion icon={<ProductPicture src={u.picture} size={24} />} onClick={() => onPick(u.name)}>
          {u.name}
        </Chip>
      ))}
    </ChipRow>
  );
}

function Section({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      {title}
      <Card>
        <ul className="m-0 list-none p-0">{children}</ul>
      </Card>
    </section>
  );
}

/**
 * Рядок покупки: кружечок «Куплено», картинка, назва з деталями й клаптик того, хто додав (свої без клаптика).
 * Куплене в кошику не відкривається: спершу «Повернути».
 */
function ItemRow({
  item,
  me,
  bought,
  onToggle,
  onOpen,
}: {
  item: ShoppingItemView;
  me: string;
  bought: boolean;
  onToggle: () => void;
  onOpen?: () => void;
}) {
  const details = itemDetails(item);
  const body = (
    <>
      <ProductPicture src={item.picture} size={36} dim={bought} />
      <span className="min-w-0 flex-1">
        <span className={`block ${bought ? "text-muted line-through" : "text-ink"}`}>{item.name}</span>
        {details && <span className="t-sub block">{details}</span>}
      </span>
      {item.addedBy.id !== me && <Avatar plaid={item.addedBy.plaid} name={item.addedBy.name} size={24} />}
    </>
  );
  const layout = "box-border flex min-h-[62px] min-w-0 flex-1 items-center gap-3 py-2 pr-4 pl-0 text-left";
  return (
    <li className="flex min-h-[62px] items-center shadow-[0_1px_0_var(--line)]">
      <button
        type="button"
        aria-label={`Куплено: ${item.name}`}
        aria-pressed={bought}
        onClick={onToggle}
        className="flex h-[62px] w-[54px] flex-none cursor-pointer items-center justify-center border-0 bg-transparent p-0"
      >
        <span
          className={`box-border flex size-[26px] items-center justify-center rounded-full border-2 text-white ${bought ? "border-toggle bg-toggle" : "border-faint bg-transparent"}`}
        >
          {bought && <Check size={15} weight="bold" aria-hidden="true" />}
        </span>
      </button>
      {onOpen ? (
        <button type="button" onClick={onOpen} className={`${layout} cursor-pointer border-0 bg-transparent text-[17px] leading-[22px]`}>
          {body}
        </button>
      ) : (
        <div className={layout}>{body}</div>
      )}
    </li>
  );
}
