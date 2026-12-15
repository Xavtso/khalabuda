"use client";

import { ArrowsClockwise, GearSix, PlusCircle, Repeat } from "@phosphor-icons/react";
import { useCallback, useState, type ReactNode } from "react";
import { Avatar, AvatarStack, PLAIDS, PlaidStripe, PlaidSwatch, type Plaid } from "@/ui/avatar";
import { Button, IconButton } from "@/ui/button";
import { Canopy } from "@/ui/canopy";
import { Card, Row, RowCard, SectionTitle } from "@/ui/card";
import { Chip, ChipRow, Segmented, Stepper, ToggleRow } from "@/ui/controls";
import { Field, RewardField } from "@/ui/field";
import { Skeleton, SkeletonRows } from "@/ui/skeleton";
import { Sheet } from "@/ui/sheet";
import { RewardTicket } from "@/ui/ticket";
import { Toast } from "@/ui/toast";

const NAMES: Record<Plaid, string> = { RED: "Оля", BLUE: "Тарас", GREEN: "Соломія", AMBER: "Андрій", TEAL: "Ірина", PLUM: "Марко" };

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <p className="t-foot m-0 px-1">{title}</p>
      {children}
    </section>
  );
}

/** Усі спільні компоненти в одній темі. Тема задається атрибутом, тож обидві видно поруч. */
export function Showcase({ theme }: { theme: "light" | "dark" }) {
  const [mode, setMode] = useState<"once" | "repeat">("once");
  const [when, setWhen] = useState("Сьогодні");
  const [count, setCount] = useState(2);
  const [rotate, setRotate] = useState(true);
  const [done, setDone] = useState(false);
  const [toast, setToast] = useState(true);
  const [sheet, setSheet] = useState(false);
  const closeToast = useCallback(() => setToast(false), []);
  const closeSheet = useCallback(() => setSheet(false), []);

  return (
    <div data-theme={theme} className="overflow-hidden rounded-[48px] bg-ground text-ink">
      <div className="relative h-[230px]">
        <Canopy plaids={["RED", "BLUE", "GREEN"]} />
        <div className="absolute inset-x-5 top-[150px] flex items-center justify-between">
          <h1 className="t-large m-0">Халабуда</h1>
          <div className="flex items-center gap-2.5">
            <AvatarStack people={(["RED", "BLUE", "GREEN"] as Plaid[]).map((p) => ({ plaid: p, name: NAMES[p] }))} />
            <IconButton label="Налаштування">
              <GearSix size={24} />
            </IconButton>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-7 px-4 pb-8">
        <Block title="Клітинки й аватарки">
          <div className="flex flex-wrap items-center gap-3">
            {PLAIDS.map((p) => (
              <Avatar key={p} plaid={p} name={NAMES[p]} />
            ))}
            <Avatar plaid="BLUE" name="Тарас" size={56} />
          </div>
          <div className="flex flex-wrap gap-3">
            {PLAIDS.map((p, i) => (
              <PlaidSwatch key={p} plaid={p} label={`Клітинка ${NAMES[p]}`} selected={i === 1} />
            ))}
          </div>
        </Block>

        <Block title="Картка з рядками, квиток нагороди">
          <SectionTitle>Сьогодні</SectionTitle>
          <RowCard
            footer={
              <button type="button" className="flex min-h-[54px] w-full items-center gap-3.5 px-4 font-semibold text-ink">
                <PlusCircle size={26} weight="fill" />
                Додати справу
              </button>
            }
          >
            <Row
              onClick={() => setDone(!done)}
              leading={
                <span
                  className={`box-border flex size-[26px] flex-none rounded-full border-2 ${done ? "border-toggle bg-toggle" : "border-faint"}`}
                />
              }
              title={<span className={done ? "text-muted line-through" : ""}>Полагодити кран</span>}
              trailing={<RewardTicket>сирники</RewardTicket>}
            />
            <Row
              leading={<span className="box-border flex size-[26px] flex-none rounded-full border-2 border-faint" />}
              title="Полити квіти"
              subtitle="твоя черга"
              trailing={<Repeat size={22} className="text-faint" />}
            />
            <Row leading={<PlaidStripe plaids={["RED"]} />} title="Манікюр в Олі" trailing={<span className="t-sub">14:00</span>} />
          </RowCard>
        </Block>

        <Block title="Кнопки">
          <div className="flex gap-2">
            <Button className="flex-1">Домовились</Button>
            <Button variant="secondary" className="px-5">
              Торгуватись
            </Button>
          </div>
          <Card className="flex items-center gap-3 py-2 pr-2 pl-4">
            <span className="flex-1">Пропилососити</span>
            <Button variant="secondary" size="sm">
              Беру
            </Button>
          </Card>
          <Button size="lg">Попросити Олю</Button>
        </Block>

        <Block title="Поле, перемикач сегментів, чипи">
          <Field label="Що зробити" look="title" placeholder="Що зробити?" />
          <Segmented
            label="Коли"
            value={mode}
            onChange={setMode}
            options={[
              { value: "once", label: "Один раз" },
              { value: "repeat", label: "Повторювати" },
            ]}
          />
          <ChipRow>
            {["Сьогодні", "Завтра", "Субота"].map((t) => (
              <Chip key={t} selected={when === t} onClick={() => setWhen(t)}>
                {t}
              </Chip>
            ))}
          </ChipRow>
          <ChipRow>
            {["Винести сміття", "Помити посуд", "Полити квіти"].map((t) => (
              <Chip key={t} suggestion>
                {t}
              </Chip>
            ))}
          </ChipRow>
        </Block>

        <Block title="Степер, тумблер, поле нагороди">
          <Stepper value={count} onChange={setCount} />
          <Card>
            <ToggleRow
              on={rotate}
              onChange={setRotate}
              title="По черзі"
              subtitle="щоразу хтось інший"
              icon={<ArrowsClockwise size={24} />}
            />
          </Card>
          <RewardField placeholder="Будь-що" defaultValue="цьом" />
        </Block>

        <Block title="Скелетон">
          <Skeleton className="h-10 w-2/3" />
          <SkeletonRows rows={2} />
        </Block>

        <Block title="Тост із «Повернути»">
          {toast ? (
            <Toast inline text="Молоко: закінчилось" onUndo={() => {}} onClose={closeToast} />
          ) : (
            <Button variant="secondary" size="sm" className="self-start" onClick={() => setToast(true)}>
              Показати тост
            </Button>
          )}
        </Block>

        <Block title="Аркуш">
          <Button variant="secondary" size="sm" className="self-start" onClick={() => setSheet(true)}>
            Відкрити аркуш
          </Button>
          {sheet && (
            <Sheet title="Нова справа" onCancel={closeSheet} footer={<Button size="lg" className="w-full">Додати собі</Button>}>
              <Field label="Що зробити" look="title" placeholder="Що зробити?" />
              <ChipRow>
                {["Сьогодні", "Завтра", "Субота"].map((t) => (
                  <Chip key={t} selected={when === t} onClick={() => setWhen(t)}>
                    {t}
                  </Chip>
                ))}
              </ChipRow>
            </Sheet>
          )}
        </Block>
      </div>
    </div>
  );
}
