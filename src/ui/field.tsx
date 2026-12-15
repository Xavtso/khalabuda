import type { ComponentProps } from "react";

const input =
  "box-border w-full min-w-0 rounded-md border-0 bg-transparent p-0 text-ink outline-offset-4 outline-faint";

/**
 * Поле в картці. look="title" — велика назва («Що зробити?»), "body" — звичайний текст.
 * Підпис для читалки екрана обовʼязковий: у макетах видимого підпису немає.
 */
export function Field({
  label,
  look = "body",
  className = "",
  ...rest
}: ComponentProps<"input"> & { label: string; look?: "title" | "body" }) {
  const text = look === "title" ? "text-[22px] leading-7 font-[650]" : "text-[17px] leading-[22px]";
  return (
    <div className={`flex-none overflow-hidden rounded-[22px] bg-surface px-[18px] py-4 ${className}`}>
      <input type="text" aria-label={label} className={`${input} ${text}`} {...rest} />
    </div>
  );
}

/** Поле нагороди на золотому квитку: «Будь-що». */
export function RewardField({ label = "Нагорода", ...rest }: ComponentProps<"input"> & { label?: string }) {
  return (
    <label className="flex h-16 items-center rounded-[14px] bg-gold px-[26px]">
      <input
        type="text"
        aria-label={label}
        className={`${input} text-[22px] leading-7 font-bold text-goldink placeholder:text-goldink/60`}
        {...rest}
      />
    </label>
  );
}
