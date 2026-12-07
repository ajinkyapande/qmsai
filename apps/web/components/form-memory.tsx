"use client";
import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { forget, remember } from "../lib/form-memory";

/** Remembers every submitted form of the page (see lib/form-memory.ts); the error note puts the values back if needed. */
export function FormMemory() {
  const params = useSearchParams();
  // A saved form needs no memory: forget it, so old values are never put into a later form.
  useEffect(() => {
    if (params.get("ok")) forget();
  }, [params]);
  useEffect(() => {
    const onSubmit = (event: Event) => {
      const form = event.target;
      if (form instanceof HTMLFormElement) remember(form);
    };
    document.addEventListener("submit", onSubmit, true);
    return () => document.removeEventListener("submit", onSubmit, true);
  }, []);
  return null;
}
