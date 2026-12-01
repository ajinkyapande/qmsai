# EQP — Equipment, Calibration & Environment: Requirements (part 1: equipment, calibration, maintenance)

**Plugin:** EQP · **Version of this file:** 0.1 (draft) · **Status:** Draft for review, 2026-12-01. Not approved.
**Build status:** see docs/validation/RTM.md (generated).
**Sources:** ISO 13485:2016 6.3, 7.6; brief M-09 (equipment master, calibration frequency, tolerance, certificates,
PM checklist, alerts 30/15/0 days before due, breakdown → root cause → impact assessment, colour-coded status, history)
and M-19 (M&M instruments with range, accuracy, traceability; overdue instrument blocked for product decisions with an
impact assessment); D1 gap rows 6.3, 7.6 ("assess validity of previous results"); D2 (EQP owns equipment, maintenance,
calibration incl. outsourced certificates, environment monitoring; `EquipmentStatusProvider`).

**Open questions:** Q-014 software validation of M&M equipment (VAL, later). Calibration is outsourced at RGI (QM
p47, Universal Calibration): the provider is recorded per calibration. Reminder days are a tenant setting (the brief's
30/15/0 is used for the demo).

**Later:** environment monitoring (part 2, M-10); certificate file upload; batch-record blocking (OPS consumes the
status through a gate).

| ID | Requirement | ISO / source | Priority |
|---|---|---|---|
| EQP-REQ-001 | An EQP admin sets the equipment numbering and the reminder days before calibration and maintenance due dates. Audited | 6.3, 7.6; brief M-09 | M |
| EQP-REQ-002 | Equipment is registered with number, name, kind (process, measuring instrument, utility, facility), location, manufacturer / model / serial, responsible person and, for measuring instruments, range, required accuracy and traceability; it starts in service | 6.3, 7.6 a–c; brief M-09, M-19 | M |
| EQP-REQ-003 | Each piece of equipment can have a calibration interval and a maintenance interval in months; the next due dates follow from the last record, with reminders to the responsible person; a register shows each item's status (in service, calibration due soon, calibration overdue, out of service, retired) | 6.3, 7.6 a; brief M-09 | M |
| EQP-REQ-004 | A calibration record (date, provider, certificate reference, as-found within tolerance yes/no, as-left result, notes) is e-signed by `eqp.calibrate` and sets the next due date. An as-found result out of tolerance takes the equipment out of service and opens an impact assessment | 7.6 d; brief M-09, M-19 | M |
| EQP-REQ-005 | QA (`eqp.impact.assess`) signs the impact assessment of an out-of-tolerance or overdue instrument: period affected, product / lots affected, conclusion on the validity of previous results, related NCR number | 7.6 (validity of previous results); brief M-19 | M |
| EQP-REQ-006 | Maintenance records (preventive maintenance with checklist, or breakdown with root cause and impact on product) are recorded by `eqp.maintain`; a breakdown takes the equipment out of service | 6.3; brief M-09 | M |
| EQP-REQ-007 | Equipment status changes run on a versioned workflow: out of service (reason), return to service (signed; blocked while calibration is overdue or an impact assessment is open), retire (reason). `equipmentStatus` answers whether equipment is usable on a date, for other modules | 6.3, 7.6; D2 EquipmentStatusProvider | M |
| EQP-REQ-008 | History per equipment (calibrations, maintenance, assessments, status changes); register filters; tenant isolation | 6.3, 7.6, 4.2.5; brief M-09 | M |
