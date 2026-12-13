import assert from "node:assert/strict";
import { test } from "node:test";
import { mcFull } from "../functions/_utils/mc-users.js";
test("only the named Minecraft logins get full rights, whatever the capitals", () => {
  assert.equal(mcFull("Aaron"), true); assert.equal(mcFull(" aaron "), true); assert.equal(mcFull("AARON"), true);
  assert.equal(mcFull("Sam"), false); assert.equal(mcFull(""), false); assert.equal(mcFull(undefined), false); assert.equal(mcFull("aaron2"), false);
});
