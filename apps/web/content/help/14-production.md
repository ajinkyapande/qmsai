# Production and traceability

**ISO 13485:** 7.5.1 (control of production), 7.5.8 (identification), 7.5.9 (traceability), 8.2.6 (monitoring and measurement of product)

## What this module is for
It is the **batch record** (Device History Record): for each batch it shows what was made, by which steps, with which equipment and materials, who did it, whether it met its limits, who released it, and **which customers received it**. A batch cannot be released while something is wrong, and a lot with an open problem cannot be shipped.

## Key ideas
- **Product and route:** a product has a **route**: ordered steps, each with parameters and **acceptance ranges**, whether equipment is required, and an optional validated process. The demo product is a sterilization pouch with a sealing step and a seal-strength check; the limits are "(demo)".
- **Batch:** one production run. It gets a **lot number** (RGI-LOT-…).
- **Lot status:** every lot is *quarantine* (starting state), *released* or *rejected*. A **hold** (for example from an NCR) blocks release and shipping while it is active. Lot status is shared by all modules.
- **Deviation:** a value outside its acceptance range. QA must resolve each one.
- **Traceability:** which material lots went in, and which customers received the lot.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `ops.admin` | Configure batch numbering, products and routes | Production administrator (controller) |
| `ops.batch.open` | Open batches (planning / production supervisor) | Production (open, record) (author) |
| `ops.batch.record` | Record batch steps, materials and completion (production) | Production (open, record) (author) |
| `ops.deviation.resolve` | Resolve batch deviations (QA) | QA (deviations, batch release) (approver) |
| `ops.dispatch` | Record dispatches (warehouse) | Production (open, record) (author) |
| `ops.release` | Release or reject batches (QA) | QA (deviations, batch release) (approver) |

## Statuses of a batch
`in progress` → `completed` → `released` or `rejected` (final), or `cancelled`.

## The flow
1. **Open a batch** (planner): choose the product, planned quantity and unit. The lot starts in **quarantine**.
2. **Record steps** in order (operator, signed). For each step type the values and the **equipment used**. The system **refuses** the step if the equipment is not registered, is overdue for calibration or is out of service, or if the step's process is not validated.
3. **Deviations:** a value outside its range is saved and flagged, and QA is told. The step is still recorded.
4. **Materials:** record each material lot used (lot, item, quantity, unit).
5. **Complete** (operator): enter the quantity **produced** and **rejected**.
6. **QA release** (signed) or **reject**. Release is **refused while a deviation is open or the lot is on hold**. QA first **resolves** each deviation with a decision and an NCR number.
7. **Dispatch** (warehouse): record customer, quantity, date and invoice. Only **released** lots can be shipped, and never more than was produced. The page lists every **customer who received the lot**.
8. **Cancel** an unfinished batch with a reason.

### Production: batches and lots

**Where:** menu **Production**

Lists batches with steps done and open deviations, and all lots with their status and holds.

**Step by step:**
1. Press **+ Open batch**, choose the product, enter the quantity and unit, and save.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Product | choose: {p.name} | No | The product to make. Its route defines the steps. |
| Planned quantity | number | Yes | How many units this batch should produce. |
| Unit | text | Yes | The unit of measure (pcs, kg). |


### One batch record (device history record)

**Where:** menu **Production**, then open a batch

The full record: each step with its values against the acceptance range, equipment, operator and time; deviations; materials; completion; release; dispatches and consignees. The forms offered depend on the status and your permissions.

**Step by step:**
1. Operator: enter the values for the next step, the equipment, and sign.
2. Record materials.
3. Complete the batch with produced and rejected quantities.
4. QA: resolve deviations, then release and sign (or reject with a reason).
5. Warehouse: record dispatches.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Equipment used | text | Yes | The register number of the machine or instrument used (for example RGI-EQ-001). Must be registered, calibrated and in service. |
| Notes | text | No | Any remark about the step. |
| Material lot | text | Yes | The supplier’s lot number of a raw material used in the batch. |
| Item | text | Yes | The name of the raw material. |
| Quantity | number | Yes | How much material or product, in the unit. |
| Unit | text | Yes | The unit of measure (kg, pcs). |
| Produced () | number | Yes | Number of units produced in the batch. |
| Rejected () | number | Yes | Number of units rejected in the batch. |
| Reason | text | Yes | Why you reject or cancel; required. |
| Customer | text | Yes | The customer that received the shipment. Appears in recall lists. |
| Shipped on | date | Yes | The date the goods left. |
| Invoice / delivery note | text | No | Document number proving what was shipped to the customer. |


## What the system refuses
- A step with unregistered, overdue or out-of-service equipment (*not in the equipment register*), or an unvalidated process.
- Releasing while a deviation is open (*deviation(s) not resolved*) or while the lot is on hold.
- Shipping a lot that is not released, or more than was produced.
- Release by anyone without the QA release permission (the operator has no release form).

## Links to other modules
- An **NCR** on this lot puts it on hold; closing it lifts the hold.
- A **recall notice** can fill its customer list from this batch's dispatches.
- A **complaint** whose lot matches a batch links to its batch record.
