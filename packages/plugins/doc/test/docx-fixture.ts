import { strToU8, zipSync } from "fflate";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const part = (root: string, paragraphs: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?><w:${root} xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
  (root === "document" ? "<w:body>" : "") +
  paragraphs.map((p) => `<w:p><w:r><w:t xml:space="preserve">${esc(p)}</w:t></w:r></w:p>`).join("") +
  (root === "document" ? "</w:body>" : "") +
  `</w:${root}>`;

/** A synthetic SOP .docx in the shape of the company's template (no real company content). */
export function sopDocx(overrides: { header?: string[]; body?: string[] } = {}): Uint8Array {
  const header = overrides.header ?? [
    "Example Co.",
    "Standard Operating Procedure",
    "SOP No.:",
    "EX-SOP-QA-009",
    "Revision No.:",
    "02",
    "Effective Date:",
    "02/01/2026",
    "Revision due on:",
    "01/01/2028",
    "Page No.:",
    "Page 1 of 2",
    "TITLE: Cleanroom Gowning",
  ];
  const body = overrides.body ?? [
    "PURPOSE:",
    "To lay down the procedure for gowning.",
    "SCOPE:",
    "All cleanroom staff.",
    "DEFINITION:",
    "NA",
    "HEALTH & SAFETY:",
    "NA",
    "RESPONSIBILITY:",
    "Responsibility: Production supervisor.",
    "Accountability: QA head.",
    "MATERIAL:",
    "NA",
    "PROCEDURE:",
    "7.1.General Instructions:",
    "7.1.1.Remove jewellery.",
    "7.1.2.Wash hands.",
    "CALIBRATION:",
    "NA",
    "PROCESS MAP(S) OR FLOW CHART:",
    "NA",
    "REFERENCE:",
    "NA",
    "CROSS REFERENCE",
    ":",
    "NA",
    "ANNEXURES:",
    "ANNEXURE I:      Gowning checklist EX-SOP-QA-009-F01-00.",
    "ABBREVIATIONS:",
    "SOP – Standard Operating Procedure.",
    "A stray paragraph before the history.",
    "REVISION HISTORY:",
    "Version No.",
    "Effective date",
    "Reason for Revision",
    "00",
    "04/01/2022",
    "New issuance",
    "01",
    "03/01/2024",
    "No change, Periodic revision",
    "02",
    "02/01/2026",
    "No change, Periodic revision",
  ];
  return zipSync({
    "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
    "word/document.xml": strToU8(part("document", body)),
    "word/header1.xml": strToU8(part("hdr", header)),
  });
}
