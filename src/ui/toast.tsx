"use client";

import { useEffect } from "react";

// Досить, щоб помітити й натиснути «Повернути», і не так довго, щоб заважати.
const SHOW_MS = 5000;

/** Тост над вкладками: що сталося і «Повернути». Зникає сам. inline — у потоці сторінки, як на вітрині /ui. */
export function Toast({ text, onUndo, onClose, inline }: { text: string; onUndo?: () => void; onClose: () => void; inline?: boolean }) {
  useEffect(() => {
    const timer = setTimeout(onClose, SHOW_MS);
    return () => clearTimeout(timer);
  }, [text, onClose]);

  return (
    <div
      role="status"
      className={`${inline ? "" : "fixed inset-x-4 z-10"} flex min-h-[52px] items-center gap-3 rounded-[26px] bg-toast pr-2 pl-5 text-[15px] text-white`}
      style={inline ? undefined : { bottom: "calc(94px + var(--inset-bottom))" }}
    >
      <span className="flex-1">{text}</span>
      {onUndo && (
        <button
          type="button"
          onClick={() => {
            onUndo();
            onClose();
          }}
          className="min-h-11 cursor-pointer border-0 bg-transparent px-3 text-[15px] font-semibold text-gold"
        >
          Повернути
        </button>
      )}
    </div>
  );
}
