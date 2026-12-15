"use client";

import { Camera, CheckCircle, Gift, LinkSimple, X } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { priceText } from "@/domain/wishes/text";
import { Button } from "@/ui/button";
import { plaidClass, type Plaid } from "@/ui/avatar";
import { Sheet } from "@/ui/sheet";
import { api } from "../_client/api";
import type { WishBoard, WishInput, WishPreview, WishView } from "../_client/data";

/**
 * Фото бажання посеред білої плитки, як товар на вітрині. Немає фото — подарунок-іконка на сірому (розділ 7).
 * Хтось дарує — стрічка в його клітинку навхрест за фото, як на запакованому подарунку.
 */
export function WishImage({
  src,
  giver,
  ribbon = 30,
  photo = 112,
  icon = 44,
  className = "",
  style,
}: {
  src: string | null;
  giver?: Plaid | null;
  ribbon?: number;
  /** Сторона фото: 112 на картці, 230 у самому бажанні. */
  photo?: number;
  icon?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const band = { "--s": ribbon / 40 } as CSSProperties;
  return (
    <div className={`relative flex items-center justify-center overflow-hidden ${src ? "bg-surface" : "bg-fill text-faint"} ${className}`} style={style}>
      {giver && (
        <>
          <span aria-hidden="true" className={`${plaidClass(giver)} absolute inset-y-0 left-1/2`} style={{ ...band, width: ribbon, marginLeft: -ribbon / 2 }} />
          <span aria-hidden="true" className={`${plaidClass(giver)} absolute inset-x-0 top-1/2`} style={{ ...band, height: ribbon, marginTop: -ribbon / 2 }} />
        </>
      )}
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- підписане посилання на свою копію фото
        <img
          src={src}
          alt=""
          className="relative flex-none object-contain"
          style={{ width: photo, height: photo, filter: `drop-shadow(0 ${photo / 16}px ${photo / 12}px color-mix(in srgb, var(--shade) 28%, transparent))` }}
        />
      ) : (
        <Gift size={icon} className="relative" aria-hidden="true" />
      )}
    </div>
  );
}

/** «Подарую» і «Передумав». Відповідь сервера каже, хто дарує насправді: міг устигнути хтось інший. */
export function useGift(spaceId: string | undefined) {
  const client = useQueryClient();
  const settle = () => client.invalidateQueries({ queryKey: [spaceId, "wishes"] });
  const give = useMutation({
    mutationFn: (wishId: string) => api<{ giverId: string }>(`/spaces/${spaceId}/wishes/${wishId}/reservation`, { method: "PUT" }),
    onSettled: settle,
  });
  const drop = useMutation({
    mutationFn: (wishId: string) => api(`/spaces/${spaceId}/wishes/${wishId}/reservation`, { method: "DELETE" }),
    onMutate: async (wishId) => {
      // Кнопка відпускає одразу: чекати сервер тут нема чого, зняти своє бронювання можна завжди.
      await client.cancelQueries({ queryKey: [spaceId, "wishes"] });
      client.setQueryData<WishBoard>([spaceId, "wishes"], (board) =>
        board ? { ...board, theirs: board.theirs.map((w) => (w.id === wishId ? { ...w, giverId: null } : w)) } : board,
      );
    },
    onSettled: settle,
  });
  return { give, drop };
}

const LINK = /^https?:\/\/\S+\.\S+/i;

/** «shop.example» для рядка «Відкрити в магазині». */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

type Photo = { name: string; url: string };

/**
 * «Нове бажання» і «Змінити». Посилання: сервер шукає на сторінці до трьох фото і, якщо порожньо,
 * підставляє назву й ціну. Фото не знайшлось — «Своє фото» лишається, форма працює далі.
 */
export function WishForm({
  spaceId,
  wish,
  onClose,
  onDeleted,
  onProblem,
}: {
  spaceId: string;
  wish?: WishView;
  onClose: () => void;
  onDeleted?: () => void;
  onProblem: (text: string) => void;
}) {
  const client = useQueryClient();
  const editing = !!wish;
  const [id] = useState(() => wish?.id ?? crypto.randomUUID());
  const [link, setLink] = useState(wish?.url ?? "");
  const [title, setTitle] = useState(wish?.title ?? "");
  const [note, setNote] = useState(wish?.note ?? "");
  const [price, setPrice] = useState(wish?.price ?? "");
  const [current] = useState<Photo | null>(() => (wish?.photo && wish.image ? { name: wish.photo, url: wish.image } : null));
  const [found, setFound] = useState<Photo[]>([]);
  const [own, setOwn] = useState<Photo | null>(null);
  const [picked, setPicked] = useState<string | null>(wish?.photo ?? null);
  const [status, setStatus] = useState<"idle" | "loading" | "done">("idle");
  const file = useRef<HTMLInputElement>(null);
  const asked = useRef(wish?.url ?? "");

  // Посилання читаємо, коли людина перестала друкувати: кожна літера не має смикати магазин.
  useEffect(() => {
    const url = link.trim();
    if (!LINK.test(url) || url === asked.current) return;
    const timer = setTimeout(async () => {
      asked.current = url;
      setStatus("loading");
      try {
        const preview = await api<WishPreview>(`/spaces/${spaceId}/wishes/preview`, { method: "POST", body: JSON.stringify({ url }) });
        if (asked.current !== url) return;
        setFound(preview.photos);
        // Перше знайдене фото вибираємо, лише якщо людина ще не вибрала свого.
        if (preview.photos.length) setPicked((now) => now ?? preview.photos[0].name);
        if (preview.title) setTitle((now) => now || preview.title!);
        if (preview.price) setPrice((now) => now || preview.price!);
      } catch {
        if (asked.current === url) setFound([]);
      }
      if (asked.current === url) setStatus("done");
    }, 600);
    return () => clearTimeout(timer);
  }, [link, spaceId]);

  const upload = useMutation({
    mutationFn: async (photo: File) => {
      const form = new FormData();
      form.append("photo", photo);
      form.append("kind", "cover");
      const result = await api<{ photo: string; url: string }>(`/spaces/${spaceId}/photos`, { method: "POST", body: form });
      return { name: result.photo, url: result.url };
    },
    onSuccess: (photo) => {
      setOwn(photo);
      setPicked(photo.name);
    },
    onError: () => onProblem("Фото не вийшло завантажити"),
  });

  const save = useMutation({
    mutationFn: () => {
      const body: WishInput = {
        title: title.trim(),
        url: LINK.test(link.trim()) ? link.trim() : null,
        image: picked,
        price: price.trim() || null,
        note: note.trim() || null,
      };
      return editing
        ? api(`/spaces/${spaceId}/wishes/${id}`, { method: "PATCH", body: JSON.stringify(body) })
        : api(`/spaces/${spaceId}/wishes`, { method: "POST", body: JSON.stringify({ id, ...body }) });
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [spaceId, "wishes"] });
      onClose();
    },
    onError: () => onProblem("Не вийшло зберегти. Спробуй ще раз"),
  });

  const remove = useMutation({
    mutationFn: () => api(`/spaces/${spaceId}/wishes/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [spaceId, "wishes"] });
      (onDeleted ?? onClose)();
    },
    onError: () => onProblem("Не вийшло видалити. Спробуй ще раз"),
  });

  const tiles: Photo[] = [...(current ? [current] : []), ...(own ? [own] : []), ...found];
  const statusText =
    status === "loading"
      ? "Дивимось, що є на сторінці"
      : status === "done" && found.length > 1
        ? `Знайшли ${found.length} фото на сторінці, вибери одне`
        : status === "done" && found.length === 1
          ? "Знайшли фото на сторінці"
          : status === "done"
            ? "На сторінці фото не знайшли, додай своє"
            : "Фото";
  const tile = "relative box-border flex size-[85px] flex-none cursor-pointer items-center justify-center overflow-hidden rounded-[20px] border-0 p-0";

  return (
    <Sheet
      title={editing ? "Змінити" : "Нове бажання"}
      onCancel={onClose}
      footer={
        <div className="flex flex-col gap-2">
          <Button size="lg" className="w-full" disabled={!title.trim() || save.isPending || upload.isPending} onClick={() => save.mutate()}>
            {editing ? "Зберегти" : "Додати у вішліст"}
          </Button>
          {editing && (
            <Button variant="danger" size="lg" className="w-full" disabled={remove.isPending} onClick={() => remove.mutate()}>
              Видалити
            </Button>
          )}
        </div>
      }
    >
      <div className="flex min-h-[58px] flex-none items-center gap-3 rounded-[20px] bg-surface pr-[7px] pl-4">
        <LinkSimple size={24} className="flex-none text-muted" aria-hidden="true" />
        <input
          type="url"
          inputMode="url"
          aria-label="Посилання на товар"
          placeholder="Посилання, якщо є"
          value={link}
          maxLength={500}
          onChange={(e) => setLink(e.target.value)}
          className="box-border w-full min-w-0 rounded-md border-0 bg-transparent p-0 text-[17px] leading-[22px] text-ink outline-offset-4 outline-faint placeholder:text-muted"
        />
        {link ? (
          <button
            type="button"
            aria-label="Прибрати посилання"
            onClick={() => {
              setLink("");
              setFound([]);
              setStatus("idle");
              asked.current = "";
              setPicked((now) => (found.some((p) => p.name === now) ? null : now));
            }}
            className="flex size-11 flex-none cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-muted"
          >
            <X size={18} weight="bold" aria-hidden="true" />
          </button>
        ) : (
          <Button
            variant="secondary"
            className="flex-none px-4!"
            onClick={async () => {
              // Буфер обміну дають не всі клієнти Telegram: тоді просто ставимо курсор у поле.
              const text = await navigator.clipboard?.readText?.().catch(() => "");
              if (text?.trim()) setLink(text.trim());
            }}
          >
            Вставити
          </Button>
        )}
      </div>

      <section className="flex flex-none flex-col gap-2.5">
        <p aria-live="polite" className="t-sub m-0 px-1">
          {statusText}
        </p>
        <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 py-[3px]">
          {tiles.map((photo) => {
            const on = picked === photo.name;
            return (
              <button
                key={photo.name}
                type="button"
                aria-label={photo === current ? "Фото бажання" : photo === own ? "Своє фото" : `Фото ${found.indexOf(photo) + 1} зі сторінки`}
                aria-pressed={on}
                onClick={() => setPicked(on ? null : photo.name)}
                className={`${tile} bg-surface`}
                style={{ boxShadow: `0 0 0 3px ${on ? "var(--ink)" : "transparent"}` }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- підписане посилання на свою копію фото */}
                <img src={photo.url} alt="" className="size-16 object-contain" />
                {on && <Check />}
              </button>
            );
          })}
          {status === "loading" && [0, 1, 2].map((i) => <span key={i} aria-hidden="true" className="size-[85px] flex-none rounded-[20px] bg-fill" />)}
          <button
            type="button"
            onClick={() => file.current?.click()}
            disabled={upload.isPending}
            className={`${tile} flex-col gap-1.5 bg-fill text-center text-[13px] leading-4 font-semibold text-ink ${upload.isPending ? "opacity-50" : ""}`}
          >
            <Camera size={26} aria-hidden="true" />
            Своє фото
          </button>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const photo = e.target.files?.[0];
              if (photo) upload.mutate(photo);
              e.target.value = "";
            }}
          />
        </div>
      </section>

      <div className="flex-none rounded-[22px] bg-surface px-[18px] py-3.5">
        <input
          type="text"
          aria-label="Що хочеш"
          placeholder="Що хочеш?"
          value={title}
          maxLength={80}
          onChange={(e) => setTitle(e.target.value)}
          className="box-border w-full min-w-0 rounded-md border-0 bg-transparent p-0 text-[24px] leading-8 font-bold tracking-[-0.01em] text-ink outline-offset-4 outline-faint placeholder:text-muted"
        />
      </div>

      <section className="flex flex-none flex-col gap-2.5">
        <h2 className="t-head m-0 px-1 text-ink">Деталі для того, хто дарує</h2>
        <div className="rounded-[22px] bg-surface px-[18px] py-3.5">
          <textarea
            aria-label="Деталі"
            placeholder="Розмір, колір, модель, що завгодно"
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
            className="box-border block h-[72px] w-full min-w-0 resize-none rounded-md border-0 bg-transparent p-0 text-[17px] leading-6 text-ink outline-offset-4 outline-faint placeholder:text-muted"
          />
        </div>
      </section>

      <label className="flex min-h-14 flex-none items-center gap-3 rounded-[20px] bg-surface px-[18px]">
        <span className="text-muted">Ціна</span>
        <input
          type="text"
          inputMode="numeric"
          aria-label="Ціна"
          placeholder="приблизно, якщо знаєш"
          value={price}
          maxLength={40}
          onChange={(e) => setPrice(e.target.value)}
          onBlur={() => price.trim() && setPrice(priceText(price.trim()))}
          className="box-border w-full min-w-0 rounded-md border-0 bg-transparent p-0 text-right text-[17px] leading-[22px] text-ink outline-offset-4 outline-faint placeholder:text-muted"
        />
      </label>
    </Sheet>
  );
}

function Check() {
  return (
    <span className="absolute top-1.5 right-1.5 flex rounded-full bg-surface text-ink">
      <CheckCircle size={26} weight="fill" aria-hidden="true" />
    </span>
  );
}
