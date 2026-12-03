import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isMetaEnabled } from "./meta-settings";

describe("Meta activation", () => {
  it("disables tracking when the administrator switches it off", () => {
    assert.equal(isMetaEnabled("false"), false);
  });
  it("enables tracking when switched back on", () => {
    assert.equal(isMetaEnabled("true"), true);
  });
  it("preserves activation for existing installations", () => {
    assert.equal(isMetaEnabled(null), true);
  });
});