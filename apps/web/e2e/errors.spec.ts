import { expect, test } from "@playwright/test";
import { friendlyError } from "../lib/errors";

/** The wording rules for everything people read after a refusal: sentence case, a full stop, nothing internal. */
const INTERNAL = /[a-z]+\.[a-z_]+\.[a-z_]+|permission_denied|not_allowed|gate_failed|refused \(|gate failed|missing permission|ZodError|constraint|violates|relation "|undefined|\bnull\b|kernel\.|[a-z]+_[a-z_]+/;

const RAW: [string, RegExp][] = [
  ['"check" refused (permission_denied): missing permission doc.revision.check', /do not have permission/],
  ["gate failed: mgt.change.disposition", /Every required function must sign/],
  ["gate failed: mgt.change.closure", /Complete or cancel every action/],
  ["gate failed: ops.batch.release, qev.nc.closure", /Resolve every deviation.*Raise the required corrective action/],
  ["gate failed: something.unknown.here", /required condition is not met/],
  ["e-signature rejected: wrong password", /password was not accepted/],
  ['action "approve" needs an e-signature ("Approved")', /type your password/],
  ['action "return" needs a reason', /give a reason/],
  ['action "close" is not allowed in state "in_review"', /not available while the record is in review/],
  ['record is closed (state "closed")', /closed and can no longer be changed/],
  ["instance is at version 4, not 3", /Someone else changed this record/],
  ["segregation of duties: the same user may not check after author", /Another person must do this step/],
  ["no signed-in user", /sign in again/],
  ['duplicate key value violates unique constraint "uq_x"', /already exists/],
  ['relation "kernel.audit_event" does not exist', /Something went wrong/],
  ["TypeError: Cannot read properties of undefined (reading 'x')", /Something went wrong/],
  ["Invalid email or password", /e-mail or password is not correct/],
  ["Sign-in failed: Invalid email or password", /e-mail or password is not correct/],
  ["a name is required", /Please fill in name\./],
  ["a user with e-mail tina.typed.ab12@qms-demo.example already exists", /^A user with e-mail tina\.typed\.ab12@qms-demo\.example already exists\.$/],
  ["deviation(s) not resolved", /Deviation\(s\) not resolved\./],
  ["RGI-EQ-999 is not in the equipment register", /RGI-EQ-999 is not in the equipment register\./],
  ["no effective quality agreement covers this scope", /^No effective quality agreement covers this scope\.$/],
  ["The new passwords do not match.", /^The new passwords do not match\.$/],
];

test.describe("friendly messages", () => {
  for (const [raw, expected] of RAW) {
    test(`"${raw.slice(0, 60)}" becomes a plain sentence`, () => {
      const { text } = friendlyError(raw);
      expect(text).toMatch(expected);
      expect(text).toMatch(/^[A-Z]/);
      expect(text).toMatch(/[.!?]$/);
      expect(text.replace(/\S+@\S+/g, "e-mail")).not.toMatch(INTERNAL);
    });
  }

  test("a validation-library error names the field it is about, in plain words", () => {
    const raw = JSON.stringify([{ code: "too_small", path: ["targetDate"], message: "Too small: expected string to have >=1 characters" }]);
    expect(friendlyError(raw)).toEqual({ text: "Please fill in target date.", field: "targetDate" });
    const bad = JSON.stringify([{ code: "custom", path: ["quantity"], message: "must be positive" }]);
    expect(friendlyError(bad)).toEqual({ text: "Please check quantity.", field: "quantity" });
    expect(friendlyError("[not json").text).toMatch(/Something went wrong/);
  });

  test("password and reason problems point at their fields", () => {
    expect(friendlyError("e-signature rejected: x").field).toBe("password");
    expect(friendlyError('action "close" needs a reason').field).toBe("reason");
    expect(friendlyError("a reason is required").field).toBe("reason");
  });

  test("friendly text passes through unchanged and keeps its field (so translating twice is harmless)", () => {
    for (const raw of ["gate failed: mgt.change.closure", "e-signature rejected: x", 'action "a" needs a reason', "say what needs to change", "a title is required"]) {
      const once = friendlyError(raw);
      expect(friendlyError(once.text)).toEqual({ ...once, ...(once.hint === undefined ? {} : { hint: once.hint }) });
    }
  });

  test("an empty message never reaches the screen empty", () => {
    expect(friendlyError("").text).toMatch(/Something went wrong/);
  });
});
