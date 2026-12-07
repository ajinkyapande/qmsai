"use client";
import { useEffect, useState } from "react";
import { findForm, recall, restore } from "../lib/form-memory";

/**
 * Shows a problem where it belongs and puts back what the person had typed:
 *  - under the field it is about (named in the address, or found from the words of its label),
 *  - otherwise just above the button of the form they submitted,
 *  - and only when neither is possible, as a banner at the top.
 * The form's values are restored first, so nothing has to be typed again.
 */
export function FieldError({ text, field, hint }: { text: string; field?: string | undefined; hint?: string | undefined }) {
  const [placed, setPlaced] = useState(false);
  useEffect(() => {
    const root = document.querySelector(".content") ?? document.body;
    const memory = recall();
    const form = memory ? findForm(root, memory) : null;
    if (form && memory) restore(form, memory);
    const scope: ParentNode = form ?? root;

    const wanted = [...(new URLSearchParams(window.location.search).get("field")?.split(",") ?? []), ...(field ? [field] : [])].filter(Boolean);
    let target: HTMLElement | null = null;
    for (const name of wanted) {
      target = scope.querySelector<HTMLElement>(`[name="${name}"]`);
      if (target) break;
    }
    if (target === null && hint) {
      const label = [...scope.querySelectorAll<HTMLElement>("label.field")].find((l) => (l.textContent ?? "").toLowerCase().includes(hint.toLowerCase()));
      target = label?.querySelector<HTMLElement>("input, select, textarea") ?? null;
    }

    const note = document.createElement("p");
    note.className = "field-error";
    note.setAttribute("role", "alert");
    note.textContent = text;
    if (target) (target.closest("label") ?? target).insertAdjacentElement("afterend", note);
    else if (form) {
      const button = form.querySelector<HTMLElement>('button[type="submit"]');
      (button ?? form.lastElementChild ?? form).insertAdjacentElement(button ? "beforebegin" : "afterend", note);
    } else return;

    target?.setAttribute("aria-invalid", "true");
    (target ?? form?.querySelector<HTMLElement>("input, select, textarea"))?.focus({ preventScroll: true });
    note.scrollIntoView({ block: "center", behavior: "smooth" });
    const clear = () => {
      target?.removeAttribute("aria-invalid");
      note.remove();
    };
    target?.addEventListener("input", clear, { once: true });
    setPlaced(true);
    return clear;
  }, [text, field, hint]);
  return placed ? null : <div className="alert error" role="alert">{text}</div>;
}
