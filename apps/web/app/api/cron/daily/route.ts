// Daily job (Vercel Cron): event delivery, missing training assignments, activation of revisions whose effective
// date has come (and whose training gate now passes), reminders/escalations.
// Vercel sends "Authorization: Bearer <CRON_SECRET>"; anything else is refused. Both jobs are idempotent.
import { activateDueRevisions } from "@qms/doc";
import { deliverNotifications, dispatchEvents, runDueScan } from "@qms/kernel";
import { reconcileAssignments } from "@qms/peo";
import { qms, SUBSCRIBERS } from "../../../../lib/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const { appPool, tenantId, gates } = qms();
  const events = await dispatchEvents(appPool, tenantId, SUBSCRIBERS);
  const training = await reconcileAssignments(appPool, tenantId);
  const activation = await activateDueRevisions(appPool, tenantId, { gates });
  // Activation publishes events (e.g. superseded): deliver them in the same run.
  const events2 = await dispatchEvents(appPool, tenantId, SUBSCRIBERS);
  const due = await runDueScan(appPool, tenantId);
  const mail = await deliverNotifications(appPool, tenantId, qms().notifier);
  return Response.json({ ok: true, mail, events: { delivered: events.delivered + events2.delivered, failed: events.failed + events2.failed }, training, activation, due });
}
