"use client";
import { useEffect, useState } from "react";

/**
 * Shows a problem right under the field it is about, marks the field and moves to it. Until that is done (and if the
 * field cannot be found on the page) the same sentence is shown as a banner, so the message is never lost.
 */
export function FieldError({ text, field, hint }: { text: string; field?: string | undefined; hint?: string | undefined }) {
  const [placed, setPlaced] = useState(false);
  useEffect(() => {
    const root = document.querySelector(".content") ?? document.body;
    let target: HTMLElement | null = field ? root.querySelector<HTMLElement>(`[name="${field}"]`) : null;
    if (target === null && hint) {
      const label = [...root.querySelectorAll<HTMLElement>("label.field")].find((l) => (l.textContent ?? "").toLowerCase().includes(hint.toLowerCase()));
      target = label?.querySelector<HTMLElement>("input, select, textarea") ?? null;
    }
    if (target === null) return;
    const note = document.createElement("p");
    note.className = "field-error";
    note.setAttribute("role", "alert");
    note.textContent = text;
    (target.closest("label") ?? target).insertAdjacentElement("afterend", note);
    target.setAttribute("aria-invalid", "true");
    target.focus({ preventScroll: true });
    note.scrollIntoView({ block: "center", behavior: "smooth" });
    const clear = () => {
      target?.removeAttribute("aria-invalid");
      note.remove();
    };
    target.addEventListener("input", clear, { once: true });
    setPlaced(true);
    return clear;
  }, [text, field, hint]);
  return placed ? null : <div className="alert error" role="alert">{text}</div>;
}
