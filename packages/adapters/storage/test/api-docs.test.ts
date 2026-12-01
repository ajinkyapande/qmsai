import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as api from "../src/index";

const reference = readFileSync(new URL("../../../../docs/api/storage.md", import.meta.url), "utf8");

describe('@req("KER-REQ-004") every export is documented', () => {
  it("has a section for each exported function and constant in storage.md", () => {
    const undocumented = Object.keys(api).filter((name) => !reference.includes(`### \`${name}\``));
    expect(undocumented).toEqual([]);
  });
});
