import { friendlyError } from "../lib/errors";
import { FieldError } from "./field-error";

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  in_review: "In review",
  pending_approval: "Pending approval",
  approved: "Approved",
  effective: "Effective",
  superseded: "Superseded",
  obsolete: "Obsolete",
  withdrawn: "Withdrawn",
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${status}`}>{STATUS_LABEL[status] ?? status}</span>;
}

/**
 * The result banner after an action. A problem that belongs to one field is shown right under that field (and the
 * field is focused); anything else is a plain, friendly sentence. Internal wording never reaches the screen.
 */
export function Flash({ error, ok }: { error?: string | undefined; ok?: string | undefined }) {
  const problem = error ? friendlyError(error) : null;
  const inline = problem !== null && (problem.field !== undefined || problem.hint !== undefined);
  return (
    <>
      {problem && inline ? <FieldError text={problem.text} field={problem.field} hint={problem.hint} /> : null}
      {problem && !inline ? <div className="alert error" role="alert">{problem.text}</div> : null}
      {ok ? <div className="alert ok" role="status">{ok}</div> : null}
    </>
  );
}

export const rev2 = (n: number) => String(n).padStart(2, "0");

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((p) => p !== "")
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function age(since: Date): string {
  const minutes = Math.max(0, Math.round((Date.now() - since.getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.round(hours / 24)} days`;
}
