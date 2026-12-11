// Public notary for CON Witness. Runs once a day in GitHub Actions (.github/workflows/witness.yml), no packages.
//
//   node notary.mjs [day]          (default: yesterday, UTC)
//
// Fetches the finished day from https://www.centralonet.com/proof/witness?day=<day>, checks it with verify.mjs --witness
// (digest, statement, every signature) and appends "day digest roots signatures" to witness/digests.txt.
// The day must name the digest of the day before as written in that file. A day already written must not change.
// If either fails, nothing is written and the run fails. The git history of this repository then shows CON's
// day digests as they were each day, outside CON's control.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.CON_BASE || "https://www.centralonet.com";
const here = fileURLToPath(new URL(".", import.meta.url));
const FILE = join(here, "witness", "digests.txt");

/** Lines "day digest roots signatures" → { day: digest } */
export const parse = (text) => Object.fromEntries(text.split("\n").filter((l) => /^\d{4}-\d{2}-\d{2} [0-9a-f]{64}\b/.test(l)).map((l) => l.split(" ").slice(0, 2)));

/** What to do with a checked day: { line } to append, { same: true } when already written, { error } when CON contradicts itself. */
export function judge(known, w) {
  const before = new Date(Date.parse(`${w.day}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
  if (known[w.day]) return known[w.day] === w.digest ? { same: true } : { error: `${w.day} was ${known[w.day]}, now ${w.digest}` };
  if (known[before] && known[before] !== (w.prev ?? null)) return { error: `${w.day} names ${w.prev} as the day before, this file has ${known[before]}` };
  return { line: `${w.day} ${w.digest} ${w.roots.length} ${(w.signatures ?? []).length}` };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const day = process.argv[2] || new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const r = await fetch(`${BASE}/proof/witness?day=${day}`);
  if (!r.ok) throw new Error(`${day}: HTTP ${r.status}`);
  const text = await r.text();
  const w = JSON.parse(text);
  const tmp = join(mkdtempSync(join(tmpdir(), "witness-")), "day.json");
  writeFileSync(tmp, text);
  execFileSync(process.execPath, [join(here, "verify.mjs"), "--witness", tmp], { stdio: "inherit" });
  const known = existsSync(FILE) ? parse(readFileSync(FILE, "utf8")) : {};
  const v = judge(known, w);
  if (v.error) {
    console.error(`CONTRADICTION: ${v.error}`);
    process.exit(1);
  }
  if (v.line) appendFileSync(FILE, `${v.line}\n`);
  console.log(v.same ? `${day} already written, unchanged.` : `Written: ${v.line}`);
}
