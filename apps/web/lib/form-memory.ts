/**
 * Remembers what a person typed when a form is submitted, so that if the server refuses it the same values are put
 * back (nobody types the same thing twice) and the problem can be shown at the right place. Browser only. Passwords and
 * files are never kept, and a remembered form is dropped after two minutes or after a successful save.
 */
export interface Remembered {
  signature: string;
  values: Record<string, string[]>;
  at: number;
}

const KEY = "qms.form-memory";
const MAX_AGE_MS = 2 * 60 * 1000;

const named = (form: HTMLFormElement) =>
  [...form.elements].filter((e): e is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement => {
    const el = e as HTMLInputElement;
    return Boolean(el.name) && !el.name.startsWith("$ACTION") && el.type !== "password" && el.type !== "file" && el.type !== "hidden" && el.type !== "submit" && el.type !== "button";
  });

/** What identifies a form: the names of its fields (the same form always has the same ones). */
export function signatureOf(form: HTMLFormElement): string {
  return [...new Set(named(form).map((e) => e.name))].sort().join("|");
}

/** Keeps the values of a form that is being submitted. */
export function remember(form: HTMLFormElement): void {
  try {
    const values: Record<string, string[]> = {};
    for (const el of named(form)) {
      const box = el as HTMLInputElement;
      if (box.type === "checkbox" || box.type === "radio") {
        values[el.name] ??= [];
        if (box.checked) (values[el.name] as string[]).push(box.value);
      } else (values[el.name] ??= []).push(el.value);
    }
    if (Object.keys(values).length === 0) return;
    sessionStorage.setItem(KEY, JSON.stringify({ signature: signatureOf(form), values, at: Date.now() } satisfies Remembered));
  } catch {
    // storage may be blocked: the form then simply starts empty again
  }
}

/** Drops the remembered form (after a successful save). */
export function forget(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing to forget
  }
}

/**
 * The remembered form, if it is recent. It is not removed when read (the page may read it twice, and a reload should
 * keep the values too); a newer submit replaces it, a successful save or two minutes remove it.
 */
export function recall(): Remembered | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw === null) return null;
    const m = JSON.parse(raw) as Remembered;
    return Date.now() - m.at <= MAX_AGE_MS ? m : null;
  } catch {
    return null;
  }
}

/** Finds the form on this page that the memory belongs to. */
export function findForm(root: ParentNode, memory: Remembered): HTMLFormElement | null {
  return [...root.querySelectorAll<HTMLFormElement>("form")].find((f) => signatureOf(f) === memory.signature) ?? null;
}

/** Puts the remembered values back into the form. */
export function restore(form: HTMLFormElement, memory: Remembered): void {
  const used: Record<string, number> = {};
  for (const el of named(form)) {
    const saved = memory.values[el.name];
    if (saved === undefined) continue;
    const box = el as HTMLInputElement;
    if (box.type === "checkbox" || box.type === "radio") box.checked = saved.includes(box.value);
    else {
      const i = used[el.name] ?? 0;
      used[el.name] = i + 1;
      el.value = saved[i] ?? saved[0] ?? "";
    }
  }
}
