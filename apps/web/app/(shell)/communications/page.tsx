import { listCommunications } from "@qms/mgt";
import { hasPermission } from "@qms/kernel";
import { Flash } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { recordCommunicationAction } from "../../organisation-actions";

export const dynamic = "force-dynamic";

const KIND = { meeting: "Meeting", notice: "Notice", other: "Other" } as const;

/** MGT-REQ-024: internal communication and meeting minutes, append-only. */
export default async function CommunicationsPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string; correct?: string }> }) {
  const { error, ok, correct } = await searchParams;
  const user = await currentUser();
  const d = await asUser(user, async (c) => ({
    log: await listCommunications(c),
    mayLog: await hasPermission(c, user.userId, "mgt.comm.log"),
    users: (await c.query<{ id: string; name: string }>(`SELECT id, display_name AS name FROM kernel.app_user WHERE status = 'active' ORDER BY display_name`)).rows,
  }));
  const fixing = d.log.find((e) => e.id === correct);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Internal communication</h1>
          <p>Meetings, notices and their decisions on the effectiveness of the QMS (ISO 13485 5.5.3). Entries cannot be edited; corrections are new entries.</p>
        </div>
        {d.mayLog ? <a className="btn" href="#record">+ New entry</a> : null}
      </div>
      <Flash error={error} ok={ok} />
      <div className="card">
        {d.log.length === 0 ? <p className="muted">No entries yet.</p> : (
          <ul className="timeline">
            {d.log.map((e) => (
              <li key={e.id} id={`c-${e.id}`} className={e.correctedById ? "muted" : ""}>
                <strong>{e.occurredOn} · {KIND[e.kind]}: {e.subject}</strong>
                {e.correctedById ? <span className="badge draft">corrected</span> : null}
                {e.correctionReason ? <div className="small">Correction: {e.correctionReason}</div> : null}
                <div style={{ whiteSpace: "pre-wrap" }}>{e.summary}</div>
                {e.decisions ? <div className="small"><strong>Decisions:</strong> {e.decisions}</div> : null}
                <div className="when">
                  {e.participants.length > 0 ? `Participants: ${e.participants.join(", ")} · ` : ""}recorded by {e.recordedByName}, {e.recordedAt.toISOString().slice(0, 10)}
                  {d.mayLog && !e.correctedById ? <> · <a href={`/communications?correct=${e.id}#record`}>correct</a></> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {d.mayLog ? (
        <form action={recordCommunicationAction} className="card form" id="record">
          <div className="card-head"><h2>{fixing ? `Correct “${fixing.subject}”` : "New entry"}</h2></div>
          {fixing ? <input type="hidden" name="correctsId" value={fixing.id} /> : null}
          <div className="form-row">
            <label className="field">Date<input type="date" name="occurredOn" required defaultValue={fixing?.occurredOn} /></label>
            <label className="field">Kind<select name="kind" defaultValue={fixing?.kind ?? "meeting"}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="field">Subject<input name="subject" required defaultValue={fixing?.subject} /></label>
          </div>
          <fieldset className="field"><legend>Participants</legend>
            <div className="chips">{d.users.map((u) => <label key={u.id} className="chip"><input type="checkbox" name="participantIds" value={u.id} /> {u.name}</label>)}</div>
          </fieldset>
          <label className="field">Summary / minutes<textarea name="summary" rows={4} required defaultValue={fixing?.summary} /></label>
          <label className="field">Decisions<textarea name="decisions" rows={2} defaultValue={fixing?.decisions ?? ""} /></label>
          {fixing ? <label className="field">Reason for the correction<input name="correctionReason" required /></label> : null}
          <button type="submit">{fixing ? "Record correction" : "Record entry"}</button>
        </form>
      ) : null}
    </>
  );
}
