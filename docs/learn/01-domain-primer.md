# 1. Domain primer: what a QMS is and why this one exists

## The company and the product

**Reach Global India** makes sterilization packaging (reels, pouches, wraps), sterilization indicators, protective clothing (gowns, coveralls) and dental consumables. These are **medical devices** or accessories to them. If a pouch fails, instruments may not stay sterile and a patient may be harmed. That is why making and selling them is regulated.

The software is a **paperless Quality Management System (QMS)**. A QMS is the set of rules, records and checks a company uses to prove it makes safe, consistent products. Today those records are paper and Word files. This product keeps them in a database, with signatures and an unchangeable history.

It is built as a **multi-tenant** product: Reach Global is the first customer, but nothing about it is hard-coded, so other device makers can use it.

## The standard behind it: ISO 13485:2016

ISO 13485 is the international standard for medical-device quality systems. An auditor (or a regulator such as India's CDSCO, or an EU notified body) checks the company against it. The software is organised by its clauses. You will see clause numbers on screens and in the guide.

| Clause | In plain words | Where it lives in the product |
|---|---|---|
| 4.1 | General rules, outsourced processes, software used in the QMS must be validated | Suppliers, Validation |
| 4.1.4 | Plan and control changes to the system | Changes |
| 4.2 | Documents and records are controlled: approved, current, kept | Documents, retention rules |
| 5.3 / 5.4 | Quality policy and measurable objectives | Quality policy, Objectives |
| 5.5 | Responsibilities, authority, internal communication | Organisation, Communication |
| 5.6 | Management review at planned intervals | Management reviews |
| 6.2 | People are competent and trained | Training |
| 6.3 / 6.4 | Equipment and a suitable work environment | Equipment, Environment |
| 7.3 | Design and development | Design |
| 7.4 | Purchasing: approve and monitor suppliers | Suppliers |
| 7.5 | Production: controlled processes, validation, identification, traceability | Production, Validation |
| 7.6 | Calibrated measuring equipment | Equipment |
| 8.2 | Feedback, complaints, reporting to authorities, audits, product checks | Complaints, Audits, Production release |
| 8.3 | Control of nonconforming product, recalls | NCR, Notices and recall |
| 8.5 | Corrective and preventive action | CAPA |

## The big ideas (read these twice)

1. **If it is not recorded, it did not happen.** Auditors want evidence. The audit trail records who did what, when and why.
2. **Controlled documents.** Only the approved, current version of a procedure may be in use. Old versions are kept but marked obsolete. A document goes through *Prepared, Checked, Approved* (three people).
3. **Records are never edited afterwards.** A correction is a new version with a reason. Closed records are locked.
4. **Electronic signature.** Signing means re-entering your password. The system stores who signed, when, and what the signature meant ("Approved", "Released"). Under the rules for electronic records this must be as reliable as ink.
5. **Traceability.** From a finished lot you can find which materials went in, which equipment made it, who checked it and which customers received it. In a recall this answers "who must we tell?".
6. **Independence.** Some checks must be done by someone else: an auditor must not audit their own work, a batch should be released by a person other than the one who made it.
7. **Interlocks (hard stops).** The system refuses certain actions: a batch step with uncalibrated equipment, release while a deviation is open, completing a design with unverified inputs. Only a documented, signed QA override can bypass one.
8. **Risk-based thinking.** Controls are stronger where harm would be greater (supplier classes A/B/C, risk class for software).
9. **Outsourced work still needs control.** Sterilization with ethylene oxide (EtO), microbiology tests, calibration and pest control are done by outside companies. The company is still responsible, so it needs supplier approval and quality agreements.

## How the pieces connect: one example

A customer complains that pouch seals open (**Complaint**). QA logs it and decides it is serious, which opens a **Nonconformance (NCR)** for lot RGI-LOT-0001. The system puts that **lot on hold**, so it cannot be shipped. Investigation finds the sealing temperature drifted: a **CAPA** is raised to fix the cause. The **Equipment** record shows the temperature probe was overdue for calibration, so the **calibration impact assessment** asks which batches it touched. A **Change** request updates the sealing procedure (**Document**); **Training** is assigned automatically to everyone who must read the new revision. If customers must be told, a **Recall notice** is raised and the distribution list is filled from **Production dispatch records**. All of it ends up in the **Management review** as evidence for improvement.

## Glossary

| Term | Meaning |
|---|---|
| **QMS** | Quality Management System: rules + records + checks |
| **SOP** | Standard Operating Procedure: a controlled how-to document |
| **MR** | Management Representative: the person who reports on the QMS to top management |
| **NCR** | Nonconformance Report: a record that something did not meet requirements |
| **CAPA** | Corrective and Preventive Action: fix the cause, not just the symptom |
| **Deviation** | A production value outside its acceptance range |
| **Concession** | Deciding to use a nonconforming product as-is, with justification and regulatory confirmation |
| **Rework** | Reprocessing nonconforming product by an approved procedure |
| **Recall / FSCA** | Taking product back / Field Safety Corrective Action |
| **Advisory notice** | A warning to customers that is not a full recall |
| **AVL** | Approved Vendor List |
| **Quality agreement** | Signed contract defining quality duties between you and a supplier |
| **Lot / batch** | One production run with its own number |
| **Quarantine** | A lot's starting status: not yet released for use |
| **Hold** | A block placed on a lot (for example by an open NCR) |
| **DHR / batch record** | Device History Record: the full record of how a batch was made |
| **IQ / OQ / PQ** | Installation, Operational and Performance Qualification: three steps to prove a process |
| **Validation** | Proving a process or design works for its intended use |
| **Verification** | Proving an output meets its input requirement |
| **Revalidation** | Proving it again after a change or after a set time |
| **Calibration** | Comparing an instrument to a reference and adjusting; gives "as found" and "as left" |
| **Excursion** | A reading outside its limit (for example cleanroom humidity) |
| **ISO 7 cleanroom** | A controlled room class used for reel and pouch making |
| **Design inputs / outputs** | Requirements for a design / the specifications that meet them |
| **DHF** | Design History File: everything recording a design project |
| **Design transfer** | Handing a finished design to production |
| **UDI** | Unique Device Identifier on labels (not built yet) |
| **RACI** | Responsible, Accountable, Consulted, Informed: who does what |
| **Periodic review** | Re-reading a document at its due date (here every 2 years) to confirm it is still right |
| **RLS** | Row-level security: the database refuses to show one company's rows to another |
| **Tenant** | One customer company inside the shared system |
| **Audit trail** | Append-only log of every change, chained so tampering is detectable |
| **Interlock / gate** | A rule that blocks an action until a condition is met |
