import type { GateRegistry } from "@qms/kernel";
import { registerNoticeGates } from "./notices";

/** CUS's interlocks: complaint closure (CUS-REQ-006) and the notice gates (CUS-REQ-012, 014). Mandatory. */
export function registerCusGates(gates: GateRegistry): void {
  gates.register("cus.complaint.closure", {
    id: "cus.complaint_ready_to_close",
    plugin: "cus",
    mandatory: true,
    async check(client, context) {
      const { rows } = await client.query<{ reportable: boolean | null; unsent: number; response_on: string | null }>(
        `SELECT c.reportable, (SELECT count(*)::int FROM cus.report r WHERE r.complaint_id = c.id AND r.status = 'draft') AS unsent, c.response_on
           FROM cus.complaint c WHERE c.id = $1`,
        [String(context.complaintId)],
      );
      const r = rows[0];
      if (r === undefined) return { outcome: "fail", reason: "unknown complaint" };
      if (r.reportable === null) return { outcome: "fail", reason: "the reportability decision is missing" };
      if (r.unsent > 0) return { outcome: "fail", reason: `${r.unsent} regulatory report(s) not submitted yet` };
      if (r.response_on === null) return { outcome: "fail", reason: "record the response to the customer" };
      return { outcome: "pass" };
    },
  });
  registerNoticeGates(gates);
}
