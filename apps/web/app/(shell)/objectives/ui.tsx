import type { Rating } from "@qms/mgt";

/** Display helpers for quality objectives (PROTOTYPE UI). */
export const RATING_LABEL: Record<Rating, string> = { green: "On target", amber: "Near target", red: "Off target" };
export const PERIOD_LABEL: Record<string, string> = { monthly: "Monthly", quarterly: "Quarterly", half_yearly: "Half-yearly", yearly: "Yearly" };

export function RatingBadge({ rating }: { rating: Rating | null }) {
  return rating === null ? <span className="badge draft">No value yet</span> : <span className={`badge rag-${rating}`}>{RATING_LABEL[rating]}</span>;
}

export function ObjectiveFieldInputs({ users, value }: { users: { id: string; name: string }[]; value?: { statement: string; metric: string; unit: string; direction: string; target: number; ownerUserId: string; department: string | null; period: string; startDate: string; endDate: string } }) {
  return (
    <>
      <label className="field">Objective<input name="statement" required defaultValue={value?.statement} /></label>
      <div className="form-row">
        <label className="field">KPI metric<input name="metric" required defaultValue={value?.metric} /></label>
        <label className="field">Unit<input name="unit" defaultValue={value?.unit} /></label>
        <label className="field">Better is
          <select name="direction" defaultValue={value?.direction ?? "higher"}><option value="higher">Higher</option><option value="lower">Lower</option></select>
        </label>
        <label className="field">Target<input name="target" type="number" step="any" required defaultValue={value?.target} /></label>
      </div>
      <div className="form-row">
        <label className="field">Owner
          <select name="ownerUserId" defaultValue={value?.ownerUserId}>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        </label>
        <label className="field">Department<input name="department" defaultValue={value?.department ?? ""} /></label>
        <label className="field">Period
          <select name="period" defaultValue={value?.period ?? "monthly"}>{Object.entries(PERIOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="field">From<input type="date" name="startDate" required defaultValue={value?.startDate} /></label>
        <label className="field">To<input type="date" name="endDate" required defaultValue={value?.endDate} /></label>
      </div>
    </>
  );
}
