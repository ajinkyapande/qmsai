import type { FormSchema } from "@qms/kernel";
import { setFormSchemaAction } from "../../../actions";

/** One field per line: key | label | type | required? | options (choice fields, separated by ;). */
export function schemaToLines(schema: FormSchema | null): string {
  return (schema?.fields ?? [])
    .map((f) => [f.key, f.label, f.type, f.required ? "required" : "", f.type === "select" ? f.options.join("; ") : ""].join(" | ").replace(/( \| )+$/, ""))
    .join("\n");
}

const TYPE_LABEL: Record<string, string> = { text: "Text", textarea: "Long text", number: "Number", date: "Date", boolean: "Yes / no", select: "Choice" };

/** DOC-REQ-071: the field schema of a form revision; editable by authors while the revision is a draft. */
export function FormSchemaCard({ rev, canEdit }: { rev: { revisionId: string; status: string; formSchema: FormSchema | null }; canEdit: boolean }) {
  const fields = rev.formSchema?.fields ?? [];
  return (
    <div className="card" id="form-schema">
      <div className="card-head">
        <h2>Form fields</h2>
        <span className="muted small">controlled with this revision · only the effective revision is used for new records</span>
      </div>
      {fields.length === 0 ? (
        <p className="muted">No fields defined{rev.status === "draft" ? " yet" : ""}.</p>
      ) : (
        <div className="scroll-region"><table className="table">
          <thead><tr><th>Key</th><th>Label</th><th>Type</th><th>Required</th><th>Options</th></tr></thead>
          <tbody>
            {fields.map((f) => (
              <tr key={f.key}>
                <td data-label="Key"><code>{f.key}</code></td>
                <td data-label="Label">{f.label}</td>
                <td data-label="Type">{TYPE_LABEL[f.type]}</td>
                <td data-label="Required">{f.required ? "Yes" : "No"}</td>
                <td data-label="Options">{f.type === "select" ? f.options.join(", ") : ""}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {rev.status === "draft" && canEdit ? (
        <form action={setFormSchemaAction} className="form">
          <input type="hidden" name="revisionId" value={rev.revisionId} />
          <label className="field">
            Fields — one per line: <code>key | label | type | required | options</code> (types: text, textarea, number, date, boolean, select; options separated by ;)
            <textarea name="fields" rows={6} defaultValue={schemaToLines(rev.formSchema)} placeholder={"vendor_name | Vendor name | text | required\nrating | Rating | select | required | A; B; C"} />
          </label>
          <button type="submit">Save fields</button>
        </form>
      ) : null}
    </div>
  );
}
