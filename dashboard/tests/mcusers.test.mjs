import assert from "node:assert/strict";
import { test } from "node:test";
import { mcFull } from "../functions/_utils/mc-users.js";
test("only the named Minecraft logins get full rights, whatever the capitals", () => {
  assert.equal(mcFull("Aaron"), true); assert.equal(mcFull(" aaron "), true); assert.equal(mcFull("AARON"), true);
  assert.equal(mcFull("Sam"), false); assert.equal(mcFull(""), false); assert.equal(mcFull(undefined), false); assert.equal(mcFull("aaron2"), false);
});

import { grabKey } from "../functions/_utils/autopilot.js";
test("a release title matches however the indexer or queue spells it", () => {
  assert.equal(grabKey("avengers.doomsday.2026.1080p.hdcam.x264-clean"), grabKey("Avengers Doomsday 2026 1080p HDCAM x264-clean"));
  assert.notEqual(grabKey("a.b.720p"), grabKey("a.b.1080p")); assert.equal(grabKey(undefined), "");
});
