# Equipment, calibration and maintenance

**ISO 13485:** 6.3 (infrastructure), 7.6 (control of monitoring and measuring equipment)

## What this module is for
Machines must be maintained and measuring instruments must be **calibrated** against a reference, or their readings cannot be trusted. This module registers each item, schedules calibration and maintenance, records them with signatures, and tells other modules whether an item is **usable today**. If an instrument is found out of tolerance, QA must assess **which products it measured** before it returns to service.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `eqp.calibrate` | Record signed calibrations (QC / metrology) | QC / metrology (calibration) (checker) |
| `eqp.equipment.manage` | Register equipment, set intervals, take out of service, return to service, retire (Engineering) | Engineering / maintenance (reviewer) |
| `eqp.impact.assess` | Sign impact assessments of out-of-tolerance or overdue equipment (QA) | QA (equipment impact assessment, excursion disposition) (approver) |
| `eqp.maintain` | Record preventive maintenance and breakdowns (Maintenance) | Engineering / maintenance (reviewer) |

## Statuses
`in service` ↔ `out of service` → `retired` (final).

## The flow
1. **Register** (engineering): name, **kind** (for example measuring instrument), location, responsible person, manufacturer, model, serial number, range and required accuracy, traceability, the **calibration interval** and first due date, the **maintenance interval** and first due date. The item gets an RGI-EQ number.
2. **Calibrate** (metrology, signed): date, provider, **certificate reference**, **as found** (is the reading within tolerance before adjustment?) and **as left**. The **next due date** is set from the interval.
3. **Out of tolerance:** if *as found* is "no", the item goes **out of service** automatically.
4. **Impact assessment** (QA, signed): the period measured with the instrument, the **products and lots affected**, and the **conclusion** on earlier results. An NCR number is added if needed.
5. **Return to service** (engineering, signed): **refused until QA has signed the impact assessment.**
6. **Maintenance:** record preventive maintenance (with checklist) or a **breakdown** (root cause and impact on product). Reminders are sent before due dates.
7. **Take out of service / retire** with a reason.

### Equipment register

**Where:** menu **Equipment**

Lists every item with status and the next calibration or maintenance due, colour-coded. Engineering can register a new item.

**Step by step:**
1. Press **+ Register equipment**, fill the form and save.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Name | text | Yes | What the item is called (for example "Seal strength tester"). |
| Kind | choose: {v} | No | Measuring instrument, production machine or other. Instruments need calibration. |
| Location | text | Yes | Where the equipment or area is. |
| Responsible | choose: {u.name} | No | The person accountable for the item. |
| Manufacturer | text | No | Maker of the equipment. |
| Model | text | No | Model name or number of the equipment. |
| Serial number | text | No | Manufacturer's serial number of the equipment. |
| Range (instruments) | text | No | The span the instrument can measure. |
| Required accuracy (instruments) | text | No | How accurate the instrument must be. |
| Traceability | text | No | Whether the record links back to its source. |
| Calibration every (months) | number | No | How often the instrument must be calibrated. The next due date is calculated from this. |
| First calibration due | date | No | Date the first calibration is due for a newly registered instrument. |
| Maintenance every (months) | number | No | How often preventive maintenance is due. |
| First maintenance due | date | No | Date the first maintenance is due for a newly registered machine. |


### One machine or instrument

**Where:** menu **Equipment**, then open an item

Shows details, status, due dates, calibration and maintenance history, impact assessments, and the forms that apply.

**Step by step:**
1. Metrology: record a **calibration** and sign.
2. QA: record the **impact assessment** and sign.
3. Engineering: **Return to service** and sign.
4. Record **maintenance** or a **breakdown**.
5. Take out of service or retire, with a reason.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Calibration every (months) | number | No | How often the instrument must be calibrated. The next due date is calculated from this. |
| Next calibration due | date | No | Date the next calibration is due. |
| Maintenance every (months) | number | No | How often preventive maintenance is due. |
| Next maintenance due | date | No | Date the next maintenance is due. |
| Reason | text | Yes | Why you take it out of service or retire it; required. |
| Period from | date | Yes | First day of the period covered. |
| Period to | date | Yes | Last day of the period covered. |
| NCR number | text | No | Number of the nonconformance report (NCR) that records a problem. |
| Product / lots affected | long text | Yes | Which products and lots are involved. |
| Conclusion on earlier results | long text | Yes | Your judgement on whether results measured with the instrument since its last good calibration can still be trusted. |
| Date | date | Yes | The day the calibration or work was done. |
| Provider (lab or in-house) | text | Yes | Who did the test or calibration. |
| Certificate reference | text | Yes | Number of the calibration certificate from the lab. Proof that calibration was done. |
| As found | choose: Within tolerance, Out of tolerance | No | The instrument's reading BEFORE any adjustment during calibration. Shows how far it had drifted. |
| As left (result after adjustment) | text | Yes | The instrument's reading AFTER adjustment. Shows it is back within tolerance. |
| Notes | text | No | Remarks on the calibration. |
| Kind | choose: Preventive maintenance, Breakdown | No | Type of maintenance record: preventive or breakdown. |
| Work done / what happened | long text | Yes | What was done during maintenance or what occurred. |
| Root cause (breakdown) | text | No | The underlying reason the equipment broke down. |
| Impact on product (breakdown) | text | No | How the equipment breakdown affects products made or measured. |
| Reason to take out of service | text | Yes | Why the equipment is retired. |


## What the system refuses
- Returning an instrument to service before QA signs the impact assessment (*impact assessment*).
- Use of equipment in a batch step when it is unregistered, overdue or out of service (see Production).
- Signing with a wrong password.
