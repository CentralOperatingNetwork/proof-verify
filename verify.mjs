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
//
//   node verify.mjs --anchor anchor.json [entry.json]
//
// Minute anchor (from https://www.centralonet.com/proof/anchor?h=<entry hash>&t=<entry time>&chain=rating|pred|memory|index): every
// minute CON writes "CON-ANCHOR v1 <minute> <Merkle root> <count>" to Solana. The script walks the Merkle path from the entry's
// hash to that root (leaf = SHA-256 of "L|chain|hash", node = SHA-256 of "N|left|right") and checks the wallet's signature.
// Given the entry itself (one JSON line of the rating log, the forecast register or the minute index), it also recomputes the entry's hash.
//
//   node verify.mjs --signed signed.json [public key, base64]
//
// Signed answer or feed event (P5). signed.json is { path, signed_at, key_id, signature, body }: one data line of
// /api/v1/feed/stream as it came, or an API answer built from its headers (x-con-signed-at, x-con-key-id, x-con-signature) and
// the exact body text. Checks Ed25519 over "CON-API v1|<signed_at>|<path>|<sha256 hex of body>". Without a key argument the
// public key is fetched from https://www.centralonet.com/.well-known/con-keys.json.
//
//   node verify.mjs --witness day.json [day-before.json]
//
// CON Witness (from https://www.centralonet.com/proof/witness?day=<day>): the day's minute roots in order. The digest is
// h = SHA-256 of "W|<digest of the day before>|<day>", then for every root h = SHA-256 of "W|h|root". The script recomputes it,
// checks the statement "con-witness|v1|<day>|<digest>|<digest of the day before>" and every witness signature (Ed25519, device
// key and signature in base64url). Given the day before, it also checks that this day names its digest.
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const sha = (s) => createHash("sha256").update(s).digest("hex");
const hashOf = (e) => createHash("sha256").update([e.prev, e.i, e.t, e.mint, e.risk, e.rule, e.mc0].join("|")).digest("hex");
if (args[0] === "--signed") {
  if (!args[1]) {
    console.error("Usage: node verify.mjs --signed <signed .json> [public key base64]");
    process.exit(2);
  }
  await checkSigned(JSON.parse(readFileSync(args[1], "utf8")), args[2]);
  process.exit(0);
}
if (args[0] === "--witness") {
  if (!args[1]) {
    console.error("Usage: node verify.mjs --witness <day .json> [day-before .json]");
    process.exit(2);
  }
  checkWitness(JSON.parse(readFileSync(args[1], "utf8")), args[2] ? JSON.parse(readFileSync(args[2], "utf8")) : null);
  process.exit(0);
}
if (args[0] === "--anchor") {
  if (!args[1]) {
    console.error("Usage: node verify.mjs --anchor <anchor .json> [entry .json]");
    process.exit(2);
  }
  checkAnchor(JSON.parse(readFileSync(args[1], "utf8")), args[2] ? JSON.parse(readFileSync(args[2], "utf8")) : null);
  process.exit(0);
}
const sealAt = args.indexOf("--seal");
const sealFile = sealAt >= 0 ? args.splice(sealAt, 2)[1] : null;
const [file, before] = args;
if (!file) {
  console.error("Usage: node verify.mjs <day file .jsonl> [closing hash of the day before] [--seal <seal .json>]");
  process.exit(2);
}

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

function checkAnchor(a, entry) {
  if (entry) {
    // Rating log: fixed fields. Forecast register: every field but h, in the order written.
    const { h, ...rest } = entry;
    const own = a.chain === "rating" ? hashOf(entry) : sha(`${rest.prev}|${rest.i}|${JSON.stringify(rest)}`);
    if (own !== h) fail(0, "the entry's hash does not match its content");
    if (h !== a.h) fail(0, "the anchor proof is for another entry");
    console.log("Entry OK: its hash matches its content.");
  }
  const root = (a.path ?? []).reduce((x, p) => (p.s === "L" ? sha(`N|${p.h}|${x}`) : sha(`N|${x}|${p.h}`)), sha(`L|${a.chain}|${a.h}`));
  if (root !== a.root) fail(0, "the Merkle path does not lead to the root");
  const msg = `CON-ANCHOR v1 ${a.m} ${a.root} ${a.n}`;
  if (a.msg !== msg) fail(0, "the memo text does not name this root");
  const key = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), b58(a.address)]), format: "der", type: "spki" });
  if (!verify(null, Buffer.from(msg), key, b58(a.sig))) fail(0, "the anchor signature does not verify");
  console.log(`Anchor OK: entry ${a.h.slice(0, 12)}… is in the root of minute ${a.m} (${a.n} entries), signed by ${a.address}.`);
  console.log(a.tx ? `On Solana: https://solscan.io/tx/${a.tx} (memo: ${msg}). The block time there is the latest moment the entry can have been written.` : "Not yet written to Solana.");
}

function checkWitness(w, before) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(w?.day)) || !Array.isArray(w.roots)) fail(0, "day.json needs day, digest, prev and roots");
  let h = sha(`W|${w.prev || "-"}|${w.day}`);
  for (const r of w.roots) h = sha(`W|${h}|${r}`);
  if (h !== w.digest) fail(0, "the digest does not match the roots");
  const text = `con-witness|v1|${w.day}|${w.digest}|${w.prev || "-"}`;
  if (w.statement !== text) fail(0, "the statement does not name this day, digest and day before");
  console.log(`Day OK: ${w.day}, ${w.roots.length} minute roots, digest ${w.digest}.`);
  if (before) {
    const next = new Date(Date.parse(`${before.day}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
    if (next !== w.day) fail(0, `${before.day} is not the day before ${w.day}`);
    if (before.digest !== w.prev) fail(0, "this day does not link to the digest of the day before");
    console.log(`Link OK: ${w.day} follows ${before.day} (check that file the same way).`);
  }
  const sigs = w.signatures ?? [];
  const keys = new Set();
  for (const [n, s] of sigs.entries()) {
    let ok = false;
    try {
      const key = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(s.pub, "base64url")]), format: "der", type: "spki" });
      ok = verify(null, Buffer.from(text), key, Buffer.from(s.sig, "base64url"));
    } catch {}
    if (!ok) fail(n, `witness signature ${n + 1} does not verify`);
    keys.add(s.pub);
  }
  console.log(sigs.length ? `Witnesses OK: ${sigs.length} signatures from ${keys.size} device keys confirm exactly this day.` : "No public witness signatures yet (they are shown once enough members have signed).");
}

async function checkSigned(x, pubB64) {
  if (typeof x?.body !== "string" || !x.signature || !x.signed_at || !x.path) fail(0, "signed.json needs path, signed_at, signature and body (the exact text)");
  let pub = pubB64;
  if (!pub) {
    const keys = (await (await fetch("https://www.centralonet.com/.well-known/con-keys.json")).json()).keys ?? [];
    pub = keys.find((k) => k.id === x.key_id)?.public_key;
    if (!pub) fail(0, `key ${x.key_id} is not listed in con-keys.json`);
  }
  const msg = `CON-API v1|${x.signed_at}|${x.path}|${sha(x.body)}`;
  const key = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(pub, "base64")]), format: "der", type: "spki" });
  if (!verify(null, Buffer.from(msg), key, Buffer.from(String(x.signature).replace(/^ed25519=/, ""), "base64"))) fail(0, "the signature does not match this body, path and time");
  console.log(`Signature OK: CON signed exactly this body for ${x.path} at ${new Date(Number(x.signed_at)).toISOString()} (key ${x.key_id ?? "given"}).`);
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
