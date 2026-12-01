import { approvedVendorList } from "@qms/sup";
import { listComplaints, listReports } from "@qms/cus";
import { auditProgramme, listCapas, listNcs } from "@qms/qev";
import type { ReviewInputProvider } from "@qms/mgt";

/**
 * Management review input providers (MGT-REQ-032). The app composes them from each plugin's exported read functions so
 * that MGT never imports another plugin. Each returns short summary lines for the review period.
 */
const inPeriod = (d: string, p: { from: string; to: string }) => d >= p.from && d <= p.to;
const day = (d: Date) => d.toISOString().slice(0, 10);

export const REVIEW_INPUT_PROVIDERS: ReviewInputProvider[] = [
  {
    clause: "a",
    source: "Complaints",
    async collect(client, p) {
      const received = (await listComplaints(client)).filter((c) => inPeriod(c.awareOn, p));
      const byProduct = new Map<string, number>();
      for (const c of received) byProduct.set(c.product, (byProduct.get(c.product) ?? 0) + 1);
      return received.length === 0 ? [] : [`${received.length} complaint(s) received`, ...[...byProduct].map(([product, n]) => `${product}: ${n}`)];
    },
  },
  {
    clause: "b",
    source: "Complaints",
    async collect(client, p) {
      const all = (await listComplaints(client)).filter((c) => inPeriod(c.awareOn, p));
      if (all.length === 0) return [];
      const count = (s: string) => all.filter((c) => c.status === s).length;
      return [`closed ${count("closed")}, open ${count("open") + count("investigated")}, cancelled ${count("cancelled")}`];
    },
  },
  {
    clause: "c",
    source: "Regulatory reports",
    async collect(client, p) {
      const reports = await listReports(client);
      const submitted = reports.filter((r) => r.submittedOn !== null && inPeriod(r.submittedOn, p));
      const late = submitted.filter((r) => (r.submittedOn as string) > r.dueOn).length;
      const overdue = reports.filter((r) => r.overdue).length;
      return submitted.length + overdue === 0 ? [] : [`${submitted.length} report(s) submitted (${late} late)`, ...(overdue > 0 ? [`${overdue} report(s) overdue now`] : [])];
    },
  },
  {
    clause: "d",
    source: "Internal audits",
    async collect(client, p) {
      const years = [...new Set([Number(p.from.slice(0, 4)), Number(p.to.slice(0, 4))])];
      const audits = (await Promise.all(years.map((y) => auditProgramme(client, y)))).flat().filter((a) => inPeriod(a.plannedDate, p));
      return audits.map((a) => `${a.number} ${a.title} (${a.status}): ${a.findings.major_nc} major, ${a.findings.minor_nc} minor, ${a.findings.observation} observations; ${a.openCapas} open CAPA(s)`);
    },
  },
  {
    clause: "e",
    source: "Supplier performance",
    async collect(client) {
      return (await approvedVendorList(client)).map((r) => `${r.supplierName} / ${r.scopeName}: ${r.status}${r.lastEvaluation ? `, last evaluation ${r.lastEvaluation.total}% (${r.lastEvaluation.outcome})` : ""}`);
    },
  },
  {
    clause: "f",
    source: "Nonconformances",
    async collect(client, p) {
      const ncs = (await listNcs(client)).filter((n) => inPeriod(day(n.createdAt), p));
      const bySeverity = new Map<string, number>();
      for (const n of ncs) bySeverity.set(n.severityName, (bySeverity.get(n.severityName) ?? 0) + 1);
      return ncs.length === 0 ? [] : [`${ncs.length} nonconformance(s)`, ...[...bySeverity].map(([s, n]) => `${s}: ${n}`)];
    },
  },
  ...(["corrective", "preventive"] as const).map((kind): ReviewInputProvider => ({
    clause: kind === "corrective" ? "g" : "h",
    source: "CAPA",
    async collect(client) {
      const capas = (await listCapas(client)).filter((c) => c.kind === kind);
      if (capas.length === 0) return [];
      const open = capas.filter((c) => c.status !== "closed" && c.status !== "cancelled");
      return [`${capas.length} ${kind} CAPA(s): ${open.length} open (${open.filter((c) => c.overdue).length} overdue), ${capas.filter((c) => c.status === "closed").length} closed`];
    },
  })),
];
