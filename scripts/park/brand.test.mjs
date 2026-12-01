import assert from "node:assert/strict";
import test from "node:test";
import { brandIcon, brandKind } from "../../src/lib/brand.ts";

test("weekend icon shows on Saturday and Sunday in Seoul time", () => {
  // 2026-12-05 is a Saturday, 2026-12-06 a Sunday, 2026-12-07 a Monday (KST).
  assert.equal(brandKind(new Date("2026-12-05T00:30:00+09:00")), "weekend");
  assert.equal(brandKind(new Date("2026-12-06T23:59:00+09:00")), "weekend");
  assert.equal(brandKind(new Date("2026-12-07T00:00:00+09:00")), "weekday");
  // Friday 23:30 UTC is already Saturday in Seoul.
  assert.equal(brandKind(new Date("2026-12-04T23:30:00Z")), "weekend");
  assert.equal(brandKind(new Date("2026-12-01T12:00:00+09:00")), "weekday");
});

test("icon paths point at the generated brand files", () => {
  assert.equal(brandIcon("weekend", 48), "/brand/weekend-48.png");
  assert.equal(brandIcon("weekday", 180), "/brand/weekday-180.png");
});
