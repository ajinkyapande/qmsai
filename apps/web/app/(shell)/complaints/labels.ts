/** Display labels for complaints and regulatory reports (PROTOTYPE UI). */
export const CHANNEL: Record<string, string> = { email: "E-mail", phone: "Phone", portal: "Portal", distributor: "Distributor", visit: "Visit", other: "Other" };
export const COMPLAINT_STATUS: Record<string, string> = { open: "Open", investigated: "Investigated", closed: "Closed", cancelled: "Cancelled" };
export const REPORT_STATUS: Record<string, string> = { draft: "To submit", submitted: "Submitted", acknowledged: "Acknowledged", closed: "Closed" };
export const CUSTOMER_TASK: Record<string, string> = { investigate: "Investigate", decide_reportability: "Decide reportability", respond: "Record response", close: "Close complaint", submit_report: "Submit report", approve_notice: "Approve notice", issue_notice: "Issue notice", follow_up_notice: "Follow up notice" };
export const badge = (s: string) => (s === "closed" ? "rag-green" : s === "cancelled" ? "draft" : "rag-amber");
