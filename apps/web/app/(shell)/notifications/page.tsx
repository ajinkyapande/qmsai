import { listMyAcknowledgements, listMyTasks } from "@qms/doc";
import { listInbox } from "@qms/kernel";
import { listMyTraining, listVerificationQueue } from "@qms/peo";
import Link from "next/link";
import { rev2 } from "../../../components/ui";
import { asUser, currentUser } from "../../../lib/server";
import { markAllReadAction } from "../../actions";

export const dynamic = "force-dynamic";

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";

export default async function NotificationsPage() {
  const user = await currentUser();
  const { inbox, tasks, training, toVerify, toRead } = await asUser(user, async (c) => ({
    inbox: await listInbox(c, user.userId),
    tasks: await listMyTasks(c, user.userId),
    training: (await listMyTraining(c, user.userId)).filter((t) => t.stage === "to_do"),
    toVerify: await listVerificationQueue(c, user.userId),
    toRead: await listMyAcknowledgements(c, user.userId),
  }));
  const unread = inbox.filter((n) => n.readAt === null).length;
  const waiting = tasks.length + training.length + toVerify.length + toRead.length;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Notifications</h1>
          <p>{unread === 0 ? "No unread notifications." : `${unread} unread`} · {waiting} item{waiting === 1 ? "" : "s"} waiting for your action</p>
        </div>
        {unread > 0 ? (
          <form action={markAllReadAction}>
            <button type="submit" className="ghost">Mark all read</button>
          </form>
        ) : null}
      </div>

      {waiting > 0 ? (
        <div className="card">
          <div className="card-head"><h2>Needs your attention</h2></div>
          <ul className="tasks">
            {tasks.map((t) => (
              <li key={t.revisionId}>
                <Link href={`/documents/${t.revisionId}`} className="task" style={{ textDecoration: "none" }}>
                  <span className="task-main"><span className="docnum">{t.docNumber} · Rev {rev2(t.revisionNo)}</span><span className="task-title">{t.title}</span></span>
                  <span className="task-action">{t.action === "submit" ? "Submit" : t.action === "check" ? "Check" : t.action === "approve" ? "Approve" : "Periodic review"}</span>
                </Link>
              </li>
            ))}
            {toRead.map((a) => (
              <li key={a.revisionId}>
                <Link href={`/documents/${a.revisionId}`} className="task" style={{ textDecoration: "none" }}>
                  <span className="task-main"><span className="docnum">{a.docNumber} · Rev {rev2(a.revisionNo)}</span><span className="task-title">{a.title}</span></span>
                  <span className="task-action">Read and confirm</span>
                </Link>
              </li>
            ))}
            {training.map((t) => (
              <li key={t.assignmentId}>
                <Link href={`/training/${t.assignmentId}`} className="task" style={{ textDecoration: "none" }}>
                  <span className="task-main"><span className="docnum">{t.docNumber} · Rev {rev2(t.revisionNo)}</span><span className="muted small">due {t.dueDate}</span></span>
                  <span className="task-action">Take training</span>
                </Link>
              </li>
            ))}
            {toVerify.map((t) => (
              <li key={t.assignmentId}>
                <Link href="/training" className="task" style={{ textDecoration: "none" }}>
                  <span className="task-main"><span className="docnum">{t.docNumber} · Rev {rev2(t.revisionNo)}</span><span className="task-title">{t.traineeName}</span></span>
                  <span className="task-action">Verify training</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="card">
        <div className="card-head"><h2>All notifications</h2><span className="muted small">newest first · also sent by e-mail</span></div>
        {inbox.length === 0 ? (
          <div className="empty"><div className="big">✓</div>Nothing yet.</div>
        ) : (
          <ul className="notifications">
            {inbox.map((n) => (
              <li key={n.id} className={n.readAt === null ? "unread" : ""}>
                <a href={`/notifications/${n.id}`}>
                  <span className="dot" aria-hidden />
                  <span className="n-main">
                    <span className="n-title">{n.title}</span>
                    <span className="when">{fmt(n.createdAt)}{n.readAt === null ? " · unread" : ""}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
