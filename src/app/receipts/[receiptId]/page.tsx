"use client";

import { CaretDown, Check } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { use, useCallback, useState } from "react";
import { Button, ButtonLink } from "@/ui/button";
import { Sheet } from "@/ui/sheet";
import { Skeleton } from "@/ui/skeleton";
import { Toast } from "@/ui/toast";
import { api } from "../../_client/api";
import { useCurrentSpaceId, useReceipt, type ReceiptView } from "../../_client/data";
import { ProductPicture } from "../../_screens/item-form";

const PANTRY = "/kitchen?tab=pantry";
// Картинки «Не їжа» й поповненої халабуди з довідника: своїх у цих місць немає.
const NOT_FOOD_PICTURE = "/pictures/bag.webp";
const FILLED = [
  { src: "/pictures/bread.webp", size: 72 },
  { src: "/pictures/milk.webp", size: 92 },
  { src: "/pictures/cheese.webp", size: 80 },
];

/** «Гель для прання, губки, пакет»: перше слово з великої, решта як у реченні. */
const sentence = (names: string[]) => names.map((n, i) => (i ? n.charAt(0).toLocaleLowerCase("uk") + n.slice(1) : n)).join(", ");

export default function ReceiptPage({ params }: { params: Promise<{ receiptId: string }> }) {
  const { receiptId } = use(params);
  const router = useRouter();
  const spaceId = useCurrentSpaceId();
  const receipt = useReceipt(spaceId, receiptId);
  // «Назад» не видаляє чернетку: чек можна дочитати пізніше з тієї ж кнопки в боті.
  const back = useCallback(() => router.push(PANTRY), [router]);

  const cancel = useCallback(() => {
    if (spaceId && receipt.data && !receipt.data.applied) {
      void api(`/spaces/${spaceId}/receipts/${receiptId}`, { method: "DELETE" }).catch(() => undefined);
    }
    router.push(PANTRY);
  }, [router, spaceId, receiptId, receipt.data]);

  if (receipt.isError) {
    return (
      <Sheet title="Чек" onCancel={back} cancelLabel="Закрити">
        <h2 className="t-2 m-0 px-1 text-ink">Цього чека вже немає</h2>
      </Sheet>
    );
  }
  if (!receipt.data || !spaceId) {
    return (
      <Sheet title="Чек" onCancel={back}>
        <Skeleton className="h-[190px] rounded-[22px]" />
        <Skeleton className="h-[290px] rounded-[22px]" />
      </Sheet>
    );
  }
  return <Review key={receipt.data.id} spaceId={spaceId} receipt={receipt.data} onCancel={cancel} onBack={back} />;
}

function Review({ spaceId, receipt, onCancel, onBack }: { spaceId: string; receipt: ReceiptView; onCancel: () => void; onBack: () => void }) {
  const client = useQueryClient();
  // Відповіді живуть на екрані до «Покласти вдома»: null — «Не їжа», немає ключа — ще не відповіли.
  const [answers, setAnswers] = useState<Record<string, string | null>>({});
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [more, setMore] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const closeToast = useCallback(() => setToast(null), []);

  const apply = useMutation({
    mutationFn: () =>
      api<{ state: "applied" }>(`/spaces/${spaceId}/receipts/${receipt.id}/apply`, {
        method: "POST",
        body: JSON.stringify({
          off: Object.keys(off).filter((id) => off[id]),
          answers: Object.entries(answers).map(([lineId, name]) => ({ lineId, name })),
        }),
      }),
    onError: () => setToast("Не вийшло зберегти, спробуй ще раз"),
    onSettled: () => client.invalidateQueries({ queryKey: [spaceId] }),
  });

  if (receipt.applied || apply.isSuccess) return <Saved title={receipt.title} onBack={onBack} />;

  const unanswered = receipt.questions.filter((q) => !(q.lineId in answers));
  const count = receipt.home.filter((l) => !off[l.lineId]).length + Object.values(answers).filter((a) => a !== null).length;
  const cta = unanswered.length === 1 ? `Покласти вдома без «${unanswered[0].printed}»` : `Покласти вдома: ${count}`;

  return (
    <Sheet
      title={receipt.title}
      onCancel={onCancel}
      footer={
        <Button size="lg" className="w-full" disabled={apply.isPending} onClick={() => apply.mutate()}>
          {cta}
        </Button>
      }
    >
      <div className="flex flex-col gap-[22px]">
        {!receipt.complete && (
          <p className="t-sub m-0 rounded-[22px] bg-surface px-4 py-3.5 text-muted">Сума не зійшлась: якийсь рядок могли не прочитати</p>
        )}

        {receipt.questions.map((q) => (
          <section key={q.lineId} aria-label={`Що таке «${q.printed}»?`} className="flex flex-none flex-col gap-3.5 overflow-hidden rounded-[22px] bg-surface px-4 pt-[18px] pb-4">
            <div>
              <h2 className="t-2 m-0 text-ink">Що таке «{q.printed}»?</h2>
              <p className="t-sub m-0 mt-0.5 text-muted">Запамʼятаємо й більше не питатимемо</p>
            </div>
            <div className="flex gap-2">
              {[...q.guesses, { name: "Не їжа", picture: NOT_FOOD_PICTURE, notFood: true }].map((g) => {
                const value = "notFood" in g ? null : g.name;
                const on = q.lineId in answers && answers[q.lineId] === value;
                return (
                  <button
                    key={g.name}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setAnswers((all) => {
                        const next = { ...all };
                        if (on) delete next[q.lineId];
                        else next[q.lineId] = value;
                        return next;
                      })
                    }
                    className={`flex min-h-[104px] min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[18px] border-0 px-1.5 py-2.5 text-center text-[14px] leading-[17px] font-semibold ${on ? "bg-ink text-inv" : "bg-fill text-ink"}`}
                  >
                    <ProductPicture src={g.picture} size={42} />
                    {g.name}
                  </button>
                );
              })}
            </div>
          </section>
        ))}

        {receipt.home.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <h2 className="t-2 m-0 px-1 text-ink">Покладемо вдома</h2>
            <ul className="m-0 flex-none list-none overflow-hidden rounded-[22px] bg-surface p-0">
              {receipt.home.map((line) => {
                const on = !off[line.lineId];
                return (
                  <li key={line.lineId} className="shadow-[0_1px_0_var(--line)]">
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => setOff((all) => ({ ...all, [line.lineId]: on }))}
                      className="box-border flex min-h-[58px] w-full cursor-pointer items-center gap-3 border-0 bg-transparent pr-4 pl-3 text-left text-[17px] leading-[22px]"
                    >
                      <ProductPicture src={line.picture} size={36} dim={!on} />
                      <span className={`flex-1 ${on ? "text-ink" : "text-muted"}`}>{line.name}</span>
                      {line.quantity && <span className="t-sub text-muted">{line.quantity}</span>}
                      <span
                        className={`box-border flex size-[26px] flex-none items-center justify-center rounded-full border-2 border-solid text-white ${on ? "border-toggle bg-toggle" : "border-faint bg-transparent"}`}
                      >
                        {on && <Check size={15} weight="bold" aria-hidden="true" />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {receipt.other.length > 0 && (
          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore((m) => !m)}
            className="flex min-h-11 flex-none cursor-pointer items-center justify-between gap-3 border-0 bg-transparent px-1 text-left text-[17px] leading-[22px] text-muted"
          >
            <span>{more ? sentence(receipt.other) : `Не в запаси: ${receipt.other.length}`}</span>
            <CaretDown size={18} weight="bold" aria-hidden="true" className={`flex-none ${more ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
      {toast && <Toast text={toast} onClose={closeToast} />}
    </Sheet>
  );
}

function Saved({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <Sheet
      title={title}
      onCancel={onBack}
      footer={
        <div className="flex flex-col gap-2">
          <ButtonLink href="/kitchen?tab=recipes" size="lg">
            Що з цього приготувати
          </ButtonLink>
          <ButtonLink href={PANTRY} variant="secondary">
            До запасів
          </ButtonLink>
        </div>
      }
    >
      <div className="flex flex-1 flex-col items-center gap-2.5 px-1 pt-[52px] text-center">
        <div aria-hidden="true" className="mb-3.5 flex items-end gap-0.5">
          {FILLED.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element -- статична картинка довідника, уже webp
            <img key={p.src} src={p.src} alt="" className="flex-none object-contain" style={{ width: p.size, height: p.size }} />
          ))}
        </div>
        <h2 className="t-large m-0 text-ink">Халабуду поповнено</h2>
        <p className="m-0 max-w-[300px] text-[17px] leading-6 text-muted">Куплене викреслено зі списку, а файл чека видалено.</p>
      </div>
    </Sheet>
  );
}
