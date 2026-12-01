import { documentStats, listMyTasks } from "@qms/doc";
import { listInbox } from "@qms/kernel";
import { listMyChangeTasks, policyAcknowledgements } from "@qms/mgt";
import { listMyQualityTasks } from "@qms/qev";
import { listMyCustomerTasks } from "@qms/cus";
import { listMyTraining, listVerificationQueue } from "@qms/peo";
import Link from "next/link";
import { age, Flash, rev2, StatusBadge } from "../../components/ui";
import { asUser, currentUser } from "../../lib/server";
import { TASK_LABEL } from "./changes/labels";
import { TASK as QUALITY_TASK } from "./quality/labels";
import { CUSTOMER_TASK } from "./complaints/labels";

export const dynamic = "force-dynamic";

const ACTION_LABEL = { submit: "Prepare & submit", check: "Check", approve: "Approve", review: "Periodic review" } as const;

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const user = await currentUser();
  const { tasks, stats, inbox, training, toVerify, changeTasks, policyToConfirm, qualityTasks, customerTasks } = await asUser(user, async (c) => ({
    tasks: await listMyTasks(c, user.userId),
    changeTasks: await listMyChangeTasks(c, user.userId),
    qualityTasks: await listMyQualityTasks(c, user.userId),
    customerTasks: await listMyCustomerTasks(c, user.userId),
    policyToConfirm: (await policyAcknowledgements(c))?.pending.some((p) => p.userId === user.userId) ?? false,
    training: (await listMyTraining(c, user.userId)).filter((t) => t.stage === "to_do"),
    toVerify: await listVerificationQueue(c, user.userId),
    stats: await documentStats(c, { dueWithinDays: 60 }),
    inbox: (await listInbox(c, user.userId)).slice(0, 6),
  }));
  const firstName = user.displayName.split(" ")[1] ?? user.displayName;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Good to see you, {firstName}</h1>
          <p>{(() => {
              const n = tasks.length + training.length + toVerify.length + changeTasks.length + qualityTasks.length + customerTasks.length;
              return n === 0 ? "Nothing is waiting for you." : `${n} item${n === 1 ? "" : "s"} waiting for your action.`;
            })()}</p>
        </div>
        <Link className="btn" href="/documents#new">+ New document</Link>
      </div>
      <Flash error={error} />
      {policyToConfirm ? (
        <div className="alert warn" role="status">A new quality policy has been published. <Link href="/policy">Read and confirm it →</Link></div>
      ) : null}

      <section className="kpis" aria-label="Document status">
        <div className="kpi good"><div className="value">{stats.effective}</div><div className="label">Effective</div></div>
        <div className="kpi"><div className="value">{stats.draft}</div><div className="label">Drafts</div></div>
        <div className="kpi warn"><div className="value">{stats.inReview + stats.pendingApproval}</div><div className="label">In review / approval</div></div>
        <div className="kpi"><div className="value">{stats.approved}</div><div className="label">Approved, not yet effective</div></div>
        <div className="kpi warn"><div className="value">{stats.reviewDueSoon}</div><div className="label">Reviews due in 60 days</div></div>
        <div className={`kpi ${stats.reviewOverdue > 0 ? "bad" : ""}`}><div className="value">{stats.reviewOverdue}</div><div className="label">Reviews overdue</div></div>
      </section>

      <div className="card">
        <div className="card-head">
          <h2>My tasks</h2>
          <span className="muted small">oldest first</span>
        </div>
        {tasks.length === 0 ? (
          <div className="empty">
            <div className="big">✓</div>
            You are all caught up.
          </div>
        ) : (
          <ul className="tasks">
            {tasks.map((t) => (
              <li key={t.revisionId}>
                <Link href={`/documents/${t.revisionId}`} className="task" style={{ textDecoration: "none" }}>
                  <span className="task-main">
                    <span className="docnum">{t.docNumber} · Rev {rev2(t.revisionNo)}</span>
                    <span className="task-title">{t.title}</span>
                    <span className="muted small">
                      <StatusBadge status={t.status} /> waiting {age(t.since)}
                    </span>
                  </span>
                  <span className="task-action">{ACTION_LABEL[t.action]}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      {training.length + toVerify.length > 0 ? (
        <div className="card">
          <div className="card-head">
            <h2>Training</h2>
            <Link href="/training" className="small">All training →</Link>
          </div>
          <ul className="tasks">
            {training.map((t) => (
              <li key={t.assignmentId}>
                <Link href={`/training/${t.assignmentId}`} className="task" style={{ textDecoration: "none" }}>
                  <span className="task-main">
                    <span className="docnum">{t.docNumber} · Rev {rev2(t.revisionNo)}</span>
                    <span className="muted small">due {t.dueDate}{t.overdue ? " · overdue" : ""}</span>
                  </span>
                  <span className="task-action">Take training</span>
                </Link>
              </li>
            ))}
            {toVerify.map((t) => (
              <li key={t.assignmentId}>
                <Link href="/training" className="task" style={{ textDecoration: "none" }}>
                  <span className="task-main">
                    <span className="docnum">{t.docNumber} · Rev {rev2(t.revisionNo)}</span>
                    <span className="task-title">{t.traineeName}</span>
                  </span>
                  <span className="task-action">Verify training</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {customerTasks.length > 0 ? (
        <div className="card">
          <div className="card-head">
            <h2>Complaints &amp; reporting</h2>
            <Link href="/complaints" className="small">All →</Link>
          </div>
          <ul className="tasks">
            {customerTasks.map((t, i) => (
              <li key={`${t.recordId}-${t.task}-${i}`}>
                <Link href={t.kind === "report" ? `/complaints/reports/${t.recordId}` : t.kind === "notice" ? `/notices/${t.recordId}` : `/complaints/${t.recordId}`} className="task" style={{ textDecoration: "none" }}>
                  <span className="task-main"><span className="docnum">{t.number}</span><span className="task-title">{t.detail}</span></span>
                  <span className="task-action">{CUSTOMER_TASK[t.task]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {qualityTasks.length > 0 ? (
        <div className="card">
          <div className="card-head">
            <h2>Nonconformance &amp; CAPA</h2>
            <Link href="/quality" className="small">All →</Link>
          </div>
          <ul className="tasks">
            {qualityTasks.map((t, i) => (
              <li key={`${t.recordId}-${t.task}-${i}`}>
                <Link href={`/quality/${t.kind}/${t.recordId}`} className="task" style={{ textDecoration: "none" }}>
                  <span className="task-main"><span className="docnum">{t.number}</span><span className="task-title">{t.detail}</span></span>
                  <span className="task-action">{QUALITY_TASK[t.task]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {changeTasks.length > 0 ? (
        <div className="card">
          <div className="card-head">
            <h2>Change control</h2>
            <Link href="/changes" className="small">All changes →</Link>
          </div>
          <ul className="tasks">
            {changeTasks.map((t, i) => (
              <li key={`${t.changeId}-${t.task}-${i}`}>
                <Link href={`/changes/${t.changeId}`} className="task" style={{ textDecoration: "none" }}>
                  <span className="task-main">
                    <span className="docnum">{t.number}</span>
                    <span className="task-title">{t.title}</span>
                    {t.detail ? <span className="muted small">{t.detail}</span> : null}
                  </span>
                  <span className="task-action">{TASK_LABEL[t.task]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="card">
        <div className="card-head">
          <h2>Notifications</h2>
          <span className="muted small">reminders and escalations from the daily check</span>
        </div>
        {inbox.length === 0 ? (
          <p className="muted">No notifications.</p>
        ) : (
          <ul className="timeline">
            {inbox.map((n) => (
              <li key={n.id}>
                <a href={`/notifications/${n.id}`} className={n.readAt === null ? "strong" : ""}>{n.title}</a>
                <div className="when">{n.createdAt.toISOString().replace("T", " ").slice(0, 16)} UTC</div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
