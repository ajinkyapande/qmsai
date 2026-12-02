# 5. Hands-on exercises

Do these on the **local demo** (`pnpm local:reset`, then open http://localhost:3000). Passwords are in `apps/web/.demo-credentials.local`. Use two browsers (or one normal and one private window) so you can be two people.

## Exercise 1: The three-person approval (DOC)
1. Sign in as **author**. Create a document from the template and fill the sections. Submit it.
2. Sign in as **checker**. Check it. Notice you are asked for your password: this is an e-signature.
3. Sign in as **approver**. Approve it and give it an effective date.
4. Open the document's **History**. Find your three signatures. *What would an auditor learn from this page?*

## Exercise 2: Training appears by itself (PEO)
1. After exercise 1, sign in as someone who must be trained. Find the new task under **My training**.
2. Take the assessment; fail on purpose, then pass.
3. Sign in as **trainer** and verify it. Try to verify your own training and read the refusal.

## Exercise 3: A hard stop (OPS + EQP)
1. As **controller**, open **Equipment** and note an instrument is calibrated.
2. As **author**, open a batch in **Production**. Record the sealing step using a made-up equipment number such as RGI-EQ-999. Read the refusal.
3. Record it with the real instrument, but enter a temperature outside 165–175. See the **deviation**.
4. Complete the batch. As **approver**, try to release it: it should be blocked. Resolve the deviation, then release.
5. Dispatch to a customer. Open the batch page again: the customer is listed. *Why does a recall need this list?*

## Exercise 4: One problem touches many modules
1. In **NCR & CAPA**, raise an NCR using the lot number of the batch you released. The lot goes on hold: look at the batch page.
2. Raise a **Notice** (recall) with that lot and press **Fill from traceability**.
3. Close the NCR and see the hold lift.

## Exercise 5: Design completion gate (DDV)
1. As **author**, create a design project. Add an input, approve it as **approver**, add an output covering it, approve it, then approve the plan.
2. As **approver**, press Complete. Read each reason in the refusal.
3. Fix them one by one (checker records review, verification, validation; author records transfer) until it completes.

## Exercise 6: Read the code behind a screen
1. Open `apps/web/app/(shell)/design/page.tsx` and match each field to the table in [04-field-reference.md](04-field-reference.md).
2. Follow its form to `apps/web/app/design-actions.ts`, then to `packages/plugins/ddv/src/design.ts`.
3. Find the test that proves the completion gate in `packages/plugins/ddv/test/ddv.test.ts`, and the requirement it is tagged with in `docs/requirements/DDV.md`.

## Questions to test yourself
- Why is the audit trail hash-chained?
- What is the difference between *verification* and *validation*?
- Why can't a plugin import another plugin, and where does cross-module logic live instead?
- Why does a correction create a new version instead of editing?
- What does a lot's *hold* do that its *status* does not?
