import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "plain" | "danger";
type Size = "md" | "lg" | "sm";

const VARIANT: Record<Variant, string> = {
  primary: "bg-ink text-inv",
  secondary: "bg-fill text-ink",
  plain: "bg-transparent text-ink",
  danger: "bg-transparent text-danger",
};

// md: кнопки в картках (50), lg: головна дія внизу аркуша (54), sm: «Беру» в рядку (44).
const SIZE: Record<Size, string> = {
  md: "min-h-[50px] rounded-[25px] px-[22px] text-[17px] leading-[22px]",
  lg: "min-h-[54px] rounded-[27px] px-[22px] text-[17px] leading-[22px]",
  sm: "min-h-[44px] rounded-[22px] px-[18px] text-[15px] leading-[20px]",
};

const base =
  "box-border inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap border-0 font-semibold no-underline disabled:cursor-default disabled:opacity-50";

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra = "") {
  return `${base} ${VARIANT[variant]} ${SIZE[size]} ${extra}`;
}

type ButtonProps = ComponentProps<"button"> & { variant?: Variant; size?: Size };

export function Button({ variant = "primary", size = "md", className = "", type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, size, className)} {...rest} />;
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className = "",
  ...rest
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...rest} />;
}

/** Кругла кнопка 44 з іконкою: налаштування, «назад» у макетах. */
export function IconButton({
  label,
  children,
  className = "",
  ...rest
}: ComponentProps<"button"> & { label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`box-border flex size-11 flex-none cursor-pointer items-center justify-center rounded-full border-0 bg-surface p-0 text-ink ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
