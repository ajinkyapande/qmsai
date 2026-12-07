# Administration

These screens are for **administrators** and the **document controller**. Everyone else who opens them is sent to the dashboard with an explanation.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `doc.admin` | Administer document types, templates and settings | Document controller (controller) |
| `kernel.user.admin` | Invite users, assign roles, disable and enable users (administrator) | Administrator (admin) |

## Creating a user with a temporary password (no e-mail needed)
This is the normal way to add someone. The administrator gives the person a **temporary password**; the person must replace it the first time they sign in.

1. Open **Users**. In the card **Create a user** fill the fields below and press **Create user**.
2. A green box shows the **temporary password** (the one you typed, or one the system made). **Share it with the user now** (in person, by phone or any channel you trust). It is shown **only once** and is not stored anywhere readable; if you lose it, issue a new one.
3. The user signs in with their e-mail and the temporary password. They are taken to **Set your password**, and **nothing else in the system opens** until they choose their own password.
4. After that, the user works normally. They can change their password later on **My profile**. The user list stops showing **Must choose own password** for them.
5. If a user forgets their password or is locked out, open **Manage** on their row and press **Issue new temporary password**. The old password stops working at once, their sessions end, and they must choose their own again at the next sign-in.

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Name | text | Yes | The person's full name as it should appear on screens and signatures. |
| E-mail | e-mail address | Yes | Their sign-in name. It must be unique; an address that already exists is refused. It does not have to receive e-mail. |
| Temporary password (optional: leave empty and the system makes one) | text, at least 12 characters | No | The password you give the person. Leave it empty and the system generates a readable one such as `Hq7nK-m3Wvd-Xs9bT`. |
| Roles | tick boxes | No | What the person may do. Tick every role they need; you can change roles later with a reason. A person with no role can sign in but can do almost nothing. |

### Choosing roles: grouped by area, with select all
Wherever you choose roles (Create a user, Invite by e-mail, and **Manage** on a user) the roles are **grouped by area** in the order of the quality system: Administration, Documents, Training, Change control, Quality system, Quality events, Complaints and notices, Suppliers, Equipment, Validation, Production, Design. Hover a role to see the permissions it holds.
- **Select all roles** ticks every role; **Clear all** unticks them all.
- Each area has its own **select all** and **clear**, to give or take away everything in that area at once.
- A person normally needs only a few roles. Ticking everything gives full rights, so use it with care.

### Deleting a user
Open **Manage** on a user, then **Delete this user**, give a **Reason for deleting** and press **Delete user permanently**.
- It works only for a user who **never did anything** in the system: no signature, no record, no audit entry and no task or training assigned to them. Their sign-in is deleted too and the e-mail address can be used again. The deletion itself is recorded in the audit trail.
- Anyone **with history** cannot be deleted, because what they did must stay attributable. The message says so; use **Disable user** instead, which stops them signing in but keeps their record.
- You cannot delete your own account.

### The Set your password screen (for the new user)

| Field | What to enter | Needed? | Meaning |
|---|---|---|---|
| Temporary password (the one you were given) | your temporary password | Yes | Proves it is you. A wrong one is refused. |
| New password (at least 12 characters) | your own new password | Yes | Must be at least 12 characters and **different from the temporary one**. |
| Repeat the new password | the same again | Yes | Must be identical, to avoid typing errors. |

After saving, you are asked to sign in with the new password. The temporary password no longer works.

### Users

**Where:** menu **Users** (administrators)

Invite employees, give them roles, and disable or enable them. Every change is recorded in the audit trail.

**Step by step:**
1. **Invite by e-mail instead** (the collapsed card under Create a user): enter the **Name** and **E-mail**, tick the **Roles**, press **Send invitation**. The user receives an e-mail with a link to choose a password (valid 72 hours). If e-mail is not connected, a notice at the top says the link is only printed in the server log.
2. **Manage** (on a user’s row): change the **Roles** (a **Reason** is required), press **Send invitation again** to send a new link, or **Disable user** to stop them signing in. **Enable user** brings them back.
3. You cannot disable yourself.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Name | text | Yes | The person’s full name as it should appear on signatures. |
| E-mail | text | Yes | E-mail address used to sign in and to receive notifications. |
| Reason for the change | text | Yes | Why the roles are changed; kept in the audit trail. |
| Roles | tick boxes | No | The roles the user holds. Each role is a set of permissions (see Roles and permissions). |


### Document access

**Where:** menu **Document access** (document controller)

Limits a role’s document permissions to certain **document types and departments**. An empty list means all documents. For example a role may author only SOPs of the QA department.

**Step by step:**
1. Find the role, enter its **Scope** as `TYPE/DEPARTMENT` pairs (for example `SOP/QA`, or `*/SCM` for every type in SCM), and save. The change is audited.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Scope | text | No | Which document types and departments the role’s document permissions apply to. Format TYPE/DEPARTMENT, for example SOP/QA or */SCM. Empty means all. |


### Retention rules

**Where:** menu **Retention**

How long old revisions are kept. Revisions are **never deleted**; disposal after the period is a **signed record**. A document type with no rule is kept indefinitely.

**Step by step:**
1. Choose the **Document type**, enter **Keep (years)**, say what the period is **Counted from**, give the **Reason** (for example the Quality Manual clause) and sign.
2. The lower part lists old revisions with their "keep until" date.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Document type | choose: {t.code} — {t.name} | No | The kind of document the rule applies to. |
| Keep (years) | number | Yes | How many years records of this type are kept. |
| Counted from | choose: when it stops being current, the effective date | No | The event the keep-period starts at (for example when the revision was superseded, or the device’s end of life). |
| Reason (e.g. Quality Manual clause, device lifetime) | text | Yes | Why this keep-period applies, for example the Quality Manual clause. |
| Password (e-signature) | your password | No | Your own password. Typing it signs this step electronically with the meaning “Retention rule approved”. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| Reason | text | Yes | Why this period applies; kept with your signature. |
| Password (e-signature) | your password | No | Your own password. Typing it signs this step electronically with the meaning “Disposed”. The system keeps your name, the time and what you signed. Nobody else can sign for you. |


### Import existing documents

**Where:** menu **Import**

Brings an existing Word SOP into the system with its revision history. **First check it, then import it** with a signed migration record that says where the original signed approval can be found.

**Step by step:**
1. Choose the **Word file (.docx)** (and optionally the scan of the signed legacy copy).
2. Fill in anything the file does not contain (**Document type**, **number**, **department**, **title**).
3. Press **Check**. The system reads the sections and lists problems. Accept known, harmless problems one per line as `code: reason`.
4. Describe **how legacy approval is evidenced** and sign to import.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Word file (.docx) | text | Yes | The Word file to import. |
| Signed legacy copy (PDF, optional) | text | No | A scan of the old signed approval page. |
| Document type | choose: {t.code} — {t.name} | No | SOP, form, manual or other. Each type can have its own numbering and approval. |
| Document number (if not in the header) | text | No | Document number to use when the imported file does not contain one. |
| Department (if not in the number) | text | No | Department of the document when its number does not already show it. |
| Title (if not in the header) | text | No | Title to use when the imported file does not contain one. |
| Accepted issues — one per line, code: reason | long text | No | Known problems found while importing old documents that you decide to accept. One line each: a short code, a colon, and why it is acceptable. |
| How legacy approval is evidenced (reason) | text | No | When importing an old, already-approved document: where the original signed approval can be found. |
| Password (e-signature) | your password | No | Your own password. Typing it signs this step electronically with the meaning “Migrated — legacy approval evidence verified”. The system keeps your name, the time and what you signed. Nobody else can sign for you. |


### QMS scope

**Where:** menu **QMS scope**

The official statement of what the quality system covers, the company’s regulatory roles per country, which ISO clauses apply (with the reason for any exclusion) and the Quality Manual reference. Each version is signed and kept.

**Step by step:**
1. Enter the **Scope statement**, the **Regulatory roles** (one per line as `jurisdiction: role`) and the **Clauses** (one per line as `7.3 | applicable` or `7.5.3 | not applicable | justification`).
2. In the box **Clauses — one per line, 7.3 | applicable or 7.5.3 | not applicable | justification**, give the clause number, then `applicable` or `not applicable`, and for an exclusion the justification.
3. Give the **Reason** for this version and sign.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Scope statement | long text | Yes | The official sentence describing what the quality system covers. |
| Regulatory roles — one per line, jurisdiction: role | long text | No | Your regulatory role per country, one per line (for example 'EU: manufacturer'). |
| Clauses — one per line, 7.3 / applicable or 7.5.3 / not applicable / justification | long text | No | Which ISO clauses apply to the company. One line per clause: number, 'applicable' or 'not applicable', and the reason if excluded. |
| Quality Manual | choose: —, {m.label} | No | The Quality Manual (top-level description of the system). |
| Reason | text | Yes | Why. The system keeps the reason in the audit trail. |
| Password (e-signature) | your password | No | Your own password. Typing it signs this step electronically with the meaning “QMS scope approved”. The system keeps your name, the time and what you signed. Nobody else can sign for you. |


## What the system refuses
- Anyone but an administrator managing users (*Only administrators can manage users*).
- Disabling your own account.
- Signing a scope, retention rule or import with a wrong password.
