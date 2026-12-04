# Training and competence

**ISO 13485:** 6.2 (competence, training and awareness)

## What this module is for
People must be trained on the procedures they follow, and the company must show it. When an SOP revision becomes effective, this module **assigns training automatically** to the people the training rules name, lets them take a short assessment, and has a trainer **verify** the result. Each assessment follows the company form: questions with marks, true/false or fill-in-the-blank.

## Who can do what

| Permission | What it lets a person do | Roles that hold it in the demo (and demo users) |
|---|---|---|
| `peo.admin` | Configure training settings and the training matrix | Training administrator (controller) |
| `peo.assessment.author` | Write question banks for revisions | Trainer (trainer) |
| `peo.training.verify` | Verify training as trainer | Trainer (trainer) |

## The flow
1. A revision is approved and becomes effective.
2. The system assigns a training task to each person the training matrix names for that document (by role and department).
3. A trainer writes the **assessment questions** for the revision (once).
4. The trainee opens **My training**, presses **Start**, answers and signs with their password. The attempt is marked at once.
5. A failed attempt can be repeated; every attempt is kept.
6. A passed attempt waits in the **trainer's queue**. The trainer **verifies** it with a signature. A trainer cannot verify their own training.
7. The record is complete and shows who verified it.

> **Open company decisions:** the pass mark, how many retakes are allowed and who may act as trainer are company settings. The demo uses example values.

### My training and the trainer queue

**Where:** menu **Training**

Two lists. **My training** shows documents you must be trained on, their due date, status and number of attempts, with a **Start** button. **Waiting for my verification** (trainers) shows trainees who have passed and need a trainer signature.

**Step by step:**
1. Trainee: press **Start** next to a document.
2. Trainer: read the result and press **Verify**, typing your password.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | your password | No | Your own password. Typing it signs this step electronically with the meaning “Training verified”. The system keeps your name, the time and what you signed. Nobody else can sign for you. |


### The assessment

**Where:** menu **Training**, then **Start**

The test for one document revision. Each question shows its marks. True/false questions are answered with a choice; fill-in-the-blank questions with a word.

**Step by step:**
1. Answer every question.
2. Type your password to sign the attempt.
3. Press the submit button. The result and score appear at once: **passed** or **not passed**.

**Fields:**

| Field | What to enter or choose | Needed? | Meaning |
|---|---|---|---|
| Password (e-signature) | your password | No | Your own password. Typing it signs this step electronically. The system keeps your name, the time and what you signed. Nobody else can sign for you. |
| {q.position} {q.text} ({q.marks} marks) | tick boxes | No | Each question of the test is shown with its marks. Answer true/false or fill in the blank. The system marks it and keeps every attempt. |


## Writing the questions
On the document page, a trainer sees a box **Assessment questions**. Each line is one question in the form `TYPE | text | answer | marks`. For example `TF | Jewellery is removed before gowning. | true | 2` or `FILL | Hands are washed and ____ before gowning. | dried | 2`. Saving replaces the question bank of that revision.

## What the system refuses
- Verification by the trainee themselves.
- A passed result is not final until a trainer signs it.
- Signing an attempt with a wrong password.
