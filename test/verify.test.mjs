import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../verify.mjs", import.meta.url));
const sample = fileURLToPath(new URL("./fixtures/day-sample.jsonl", import.meta.url));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });

function tampered(edit) {
  const lines = readFileSync(sample, "utf8").trim().split("\n");
  edit(lines);
  const file = join(mkdtempSync(join(tmpdir(), "proof-")), "day.jsonl");
  writeFileSync(file, lines.join("\n") + "\n");
  return file;
}

test("an intact day verifies", () => {
  const r = run(sample);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^OK: 200 ratings, entries 0 to 199\./);
});

test("a changed rating is caught", () => {
  const file = tampered((l) => {
    const e = JSON.parse(l[50]);
    e.risk = e.risk === "high" ? "low" : "high";
    l[50] = JSON.stringify(e);
  });
  const r = run(file);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /line 51: its hash does not match/);
});

test("a removed rating is caught", () => {
  const file = tampered((l) => l.splice(100, 1));
  const r = run(file);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /line 101: does not link/);
});

test("a wrong previous-day hash is caught", () => {
  const r = run(sample, "f".repeat(64));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /line 1: does not link/);
});
