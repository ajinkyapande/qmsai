// Daily job (Vercel Cron): reminders/escalations and activation of revisions whose effective date has come.
// Vercel sends "Authorization: Bearer <CRON_SECRET>"; anything else is refused. Both jobs are idempotent.
import { activateDueRevisions } from "@qms/doc";
import { runDueScan } from "@qms/kernel";
import { qms } from "../../../../lib/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const { appPool, tenantId, gates } = qms();
  const activation = await activateDueRevisions(appPool, tenantId, { gates });
  const due = await runDueScan(appPool, tenantId);
  return Response.json({ ok: true, activation, due });
}
