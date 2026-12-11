import { test } from "node:test";
import assert from "node:assert/strict";
import { judge, parse } from "../notary.mjs";

const A = "a".repeat(64), B = "b".repeat(64), C = "c".repeat(64);
const day = (d, digest, prev) => ({ day: d, digest, prev, roots: [A], signatures: [] });

test("new day that links to the file is written", () => {
  const known = parse(`2026-12-09 ${A} 1 0\n`);
  assert.deepEqual(judge(known, day("2026-12-10", B, A)), { line: `2026-12-10 ${B} 1 0` });
});

test("a day written before must not change", () => {
  const known = parse(`2026-12-10 ${B} 1 0\n`);
  assert.deepEqual(judge(known, day("2026-12-10", B, A)), { same: true });
  assert.match(judge(known, day("2026-12-10", C, A)).error, /was b+, now c+/);
});

test("a day naming another day before is a contradiction", () => {
  const known = parse(`2026-12-09 ${A} 1 0\n`);
  assert.match(judge(known, day("2026-12-10", B, C)).error, /names c+ as the day before/);
});

test("first day without history is written", () => {
  assert.ok(judge({}, day("2026-12-10", B, A)).line);
});
