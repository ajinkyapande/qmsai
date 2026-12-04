# Quality policy and quality objectives

**ISO 13485:** 5.3 (quality policy), 5.4.1 (quality objectives)

## What this module is for
Top management states the company's **quality policy** and every employee must **understand** it. **Quality objectives** are measurable goals (for example "on-time delivery at least 95%") with an owner, a target and a regular value, so management can see whether the system is working.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `mgt.objective.manage` | Define quality objectives and their settings (Management Representative) | Management Representative (objectives) (controller) |
| `mgt.policy.approve` | Publish the quality policy (top management) | Top management (quality policy) (approver) |

## Quality policy: the flow
1. **Publish** (top management, signed): write the **Policy statement**, optionally set a **review due** date. Each publication is a new **version**; older versions are kept.
2. **Confirm:** everyone sees a prompt on the dashboard ("A new quality policy has been published") and presses **confirm** to record that they have read and understood it.
3. The page lists every confirmation with name and date, so management can see who has not yet confirmed.

### Quality policy

**Where:** menu **Quality policy**

Shows the current policy and version, the confirm button for you, and the list of confirmations. Top management also sees the form to publish a new version.

**Step by step:**
1. Top management: type the **Policy statement** and sign to publish.
2. Everyone else: press the confirmation button after reading.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Policy statement | long text | Yes | The text of the quality policy approved by top management. |
| Review due (optional) | date | No | Date the next review is due. |
| Password (e-signature) | your password | Yes | Your own password. Typing it signs this step electronically with the meaning “Quality policy approved”. The system keeps your name, the time and what you signed. Nobody else can sign for you. |


## Quality objectives: the flow
1. **Define** (Management Representative): reference (for example QO-2027-01), statement, the **metric** and unit, **direction** (higher is better or lower is better), the **target**, the **owner**, the period type (for example monthly) and the start and end dates. Optional: the **amber band** (how close to target counts as warning) and an **alert** after N red periods in a row to holders of a chosen permission.
2. **Record values** (owner): for each period enter the **actual** value. The system colours it **green** (on target), **amber** (within the amber band) or **red** (off target).
3. **Correct** a value: entering a second value for the same period needs a **reason** (corrections only); the old value stays in the history.
4. **Change** or close an objective with a reason.

### Quality objectives

**Where:** menu **Objectives**

Lists objectives with their latest colour and owner. The Management Representative defines new ones.

**Step by step:**
1. Press **+ New objective**, fill the form and save.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Reference (e.g. QO-2027-01) | text | Yes | Your code for the objective. |
| Amber band (% of target) | number | No | How close to target counts as 'amber' (warning). Below this percentage the objective is red. |
| Alert after N red periods in a row | number | No | How many consecutive red (off-target) periods trigger an alert to the people named below. |
| Alert holders of permission | text | No | The system permission whose holders get the alert (for example everyone who can approve). |


### The objective form (new objective, and changing one)

The same fields are used to define an objective and to change it later.

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Objective | text | Yes | The goal in words, for example "On-time delivery". |
| KPI metric | text | Yes | What is measured, for example "Orders delivered on time". |
| Unit | text | No | The unit of the metric (%, days, count). |
| Better is | choose: Higher, Lower | Yes | Whether a higher or a lower value is better. This decides whether a value is on target. |
| Target | number | Yes | The value to reach. |
| Owner | choose a person | Yes | The person who records the values and answers for the result. |
| Department | text | No | The department the objective belongs to. |
| Period | choose: monthly and others | Yes | How often a value is recorded. |
| From | date | Yes | The first day the objective applies. |
| To | date | Yes | The last day the objective applies. |

### One objective

**Where:** menu **Objectives**, then open an objective

Shows the target, the values recorded per period with their colour, and the forms to record or correct a value.

**Step by step:**
1. Owner: choose the **Period (first day)**, enter the value and an optional comment.
2. To change an existing period’s value, also give the **Reason (corrections only)**.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Period (first day) | date | Yes | The first day of the period the value belongs to (for example 2027-01-01 for January). |
| Value () | number | Yes | The measured value, in the unit shown. |
| Comment | text | No | Free-text remark. |
| Reason (corrections only) | text | No | Required only when correcting an earlier record; explains the correction. |
| Status | choose: Active, Retired | No | Active, achieved or closed. |
| Reason for the change | text | Yes | Why you change the objective; required. |


## What the system refuses
- Publishing a policy with a wrong password.
- A second value for the same period without a reason.
