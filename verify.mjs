// Check one day of the CON rating log yourself. Node 18 or newer, no packages.
//
//   node verify.mjs proof-2026-11-02.jsonl [closing hash of the day before] [--seal seal-2026-11-02.json]
//
// Every entry's hash is the SHA-256 of prev|i|t|mint|risk|rule|mc0 (a missing value is empty text), and every entry
// carries the hash of the one before it. The script recomputes each hash, checks the links and the numbering, and prints
// the day's last hash. It has to match the closing hash published on https://centralonet.com/proof.
//
// With --seal (from https://www.centralonet.com/proof/seal/<day>.json) it also checks the Trace Seal: the Ed25519 signature
// of "CON-SEAL v1 <day> <last hash> <count>" by the seal wallet, and that hash and count match this file. The same line is
// written to Solana as a memo by that wallet; the transaction link is printed, so the time can be checked on any explorer.
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const sealAt = args.indexOf("--seal");
const sealFile = sealAt >= 0 ? args.splice(sealAt, 2)[1] : null;
const [file, before] = args;
if (!file) {
  console.error("Usage: node verify.mjs <day file .jsonl> [closing hash of the day before] [--seal <seal .json>]");
  process.exit(2);
}

const hashOf = (e) => createHash("sha256").update([e.prev, e.i, e.t, e.mint, e.risk, e.rule, e.mc0].join("|")).digest("hex");
const lines = readFileSync(file, "utf8").split("\n").filter((l) => l.trim());

let prev = before ?? null;
let i = null;
for (const [n, line] of lines.entries()) {
  let e;
  try {
    e = JSON.parse(line);
  } catch {
    fail(n, "not valid JSON");
  }
  if (prev !== null && e.prev !== prev) fail(n, "does not link to the entry before it");
  if (i !== null && e.i !== i + 1) fail(n, `numbered ${e.i}, expected ${i + 1}`);
  if (e.h !== hashOf(e)) fail(n, "its hash does not match its content");
  prev = e.h;
  i = e.i;
}

console.log(`OK: ${lines.length} ratings, entries ${lines.length ? `${JSON.parse(lines[0]).i} to ${i}` : "none"}.`);
console.log(`Last hash: ${prev ?? "none"}`);
console.log("Compare it with the closing hash of this day on https://centralonet.com/proof.");

if (sealFile) {
  const seal = JSON.parse(readFileSync(sealFile, "utf8"));
  if (seal.last !== prev || seal.count !== lines.length) fail(lines.length - 1, "the seal names another last hash or count than this file");
  const msg = `CON-SEAL v1 ${seal.day} ${seal.last} ${seal.count}`;
  const key = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), b58(seal.address)]), format: "der", type: "spki" });
  if (!verify(null, Buffer.from(msg), key, b58(seal.sig))) {
    console.error("BROKEN: the seal signature does not verify.");
    process.exit(1);
  }
  console.log(`Seal OK: signed by ${seal.address}.`);
  console.log(seal.tx ? `On Solana: https://solscan.io/tx/${seal.tx} (memo: ${msg})` : "Not yet written to Solana.");
}

function b58(s) {
  const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = 0n;
  for (const c of s) n = n * 58n + BigInt(A.indexOf(c));
  const hex = n.toString(16);
  return Buffer.concat([Buffer.alloc(s.match(/^1*/)[0].length), Buffer.from(hex.length % 2 ? `0${hex}` : hex, "hex")]);
}

function fail(n, why) {
  console.error(`BROKEN at line ${n + 1}: ${why}.`);
  process.exit(1);
}
