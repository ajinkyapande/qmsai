# Work environment monitoring

**ISO 13485:** 6.4 (work environment and contamination control)

## What this module is for
Clean rooms (for example the ISO 7 room where reels and pouches are made) must stay within limits for temperature, humidity, pressure and particles. Readings are recorded; a reading beyond a limit opens an **excursion** that QA must assess. People entering a controlled area are checked against a **checklist** (gowning, health, jewellery).

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `eqp.excursion.disposition` | Sign environment excursion dispositions (QA Head) | QA (equipment impact assessment, excursion disposition) (approver) |
| `eqp.monitor` | Record environment readings and entry checks (monitoring team) | Environment monitoring team (reviewer) |

## Key ideas
- **Area** and **parameter:** for example *Cleanroom 1 — Differential pressure*, with a unit and **alert** and **action** limits (low and/or high). Limits shown as "(demo)" are examples.
- **Alert limit:** early warning. **Action limit:** something must be done.
- **Excursion:** a reading beyond a limit, with its level (alert or action), the cause, the impact and the disposition.

## The flow
1. **Record a reading** (monitoring team): choose the parameter, enter the value and the time. The result says "within limits" or opens an excursion.
2. **Excursion** (QA Head, signed disposition): record the **impact on product**, the **batches affected** (time window) and the **actions taken**. For an **action-limit** excursion an **NCR number is required**, and the form will not submit without it.
3. **Entry check:** enter the person and answer each checklist question. A single "no" **refuses entry** and the refusal is recorded.
4. **Trend:** choose a parameter and period to see the readings over time and how many were beyond a limit.

### Work environment

**Where:** menu **Environment**

Shows each area with its parameters and the latest readings, the form to record a reading, and the entry-check form.

**Step by step:**
1. Choose the **Parameter**, enter the **Value** and **Time**, and save.
2. For entry checks, enter the **Person entering** and answer each question yes or no.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Parameter | choose: {p.name} | No | The monitored quantity in an area (temperature, pressure, particle count). |
| Value | number | Yes | The reading, in the parameter’s unit. |
| Time | text | Yes | When the reading was taken. |
| Lab report / logger (optional) | text | No | Reference to the lab report or data-logger file with the readings. |
| Person entering | text | Yes | Who is entering the area (checked against open excursions). |


### One excursion

**Where:** open the excursion that a reading created

Shows the reading, the limit it crossed and the level, and the disposition form.

**Step by step:**
1. QA Head: describe the **impact**, the **batches affected** and the **actions taken**, add the **NCR number** (required for action limits) and sign.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Impact on product | long text | Yes | How the problem or change affects the product. |
| Batches affected (time window), or "none" | text | Yes | Which production batches may be affected, or 'none'. Used to decide how far the problem reaches. |
| Actions taken | long text | Yes | What was done in response. Used to show the problem was dealt with. |
| NCR number | text | Yes | The NCR that records the excursion as a nonconformance. Required for action-limit excursions. |
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically with the meaning “Excursion dispositioned”. The system keeps your name, the time and what you signed. Nobody else can sign for you. |


### Trend

**Where:** menu **Environment**, link **Trend**

A chart and table of readings of one parameter over a period.

**Step by step:**
1. Choose the parameter and the **From** and **To** dates, then show.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| From | date | No | Start of the period or the sender. |
| To | date | No | End of the period or the recipient. |


## What the system refuses
- An excursion disposition without an NCR number when the action limit was exceeded.
- Entry into an area when any checklist answer is "no".
