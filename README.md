<a href="https://www.centralonet.com/proof"><img alt="proof-verify: check the CON rating log yourself" src="assets/cover.png" width="100%"></a>

# proof-verify

Verify the [CON rating log](https://www.centralonet.com/proof) yourself.

Every risk rating CON makes is written into a hash-chained log the moment it is made. Each day's closing hash is published, and each day is sealed with an Ed25519 signature that is also written to Solana as a memo. This script recomputes the chain from the raw file, so you do not have to trust CON's own page.

One file. Node 18 or newer. No dependencies.

## Usage

```sh
# 1. Download a day of ratings (raw days open after a delay; see the rating log page)
curl -LO https://www.centralonet.com/proof/day/2026-11-02
mv 2026-11-02 proof-2026-11-02.jsonl

# 2. Verify it
node verify.mjs proof-2026-11-02.jsonl
```

```
OK: 1150 ratings, entries 0 to 1149.
Last hash: 38170041cb314598d43e981a2bf9e46d8d306a19797e8e6ec35bf8f1e3e928a1
Compare it with the closing hash of this day on https://centralonet.com/proof.
```

Pass the previous day's closing hash as the second argument to also check that the day links to the one before it. Pass `--seal` to check the day's signed seal:

```sh
curl -LO https://www.centralonet.com/proof/seal/2026-11-22.json
node verify.mjs proof-2026-11-22.jsonl <closing hash of 2026-11-21> --seal 2026-11-22.json
```

## What is checked

| Check | Fails when |
| --- | --- |
| Hash | an entry's `h` is not `sha256(prev\|i\|t\|mint\|risk\|rule\|mc0)` |
| Link | an entry's `prev` is not the hash of the entry before it |
| Numbering | entry numbers skip or repeat |
| Seal | the Ed25519 signature over `CON-SEAL v1 <day> <last hash> <count>` does not verify, or names another hash or count |

Exit code `0` means the file is intact. Exit code `1` names the first broken line.

## Entry format

One JSON object per line:

| Field | Meaning |
| --- | --- |
| `i` | Entry number, counting up without gaps |
| `t` | Time of the rating, Unix milliseconds |
| `mint` | Solana token mint address |
| `symbol` | Token symbol at rating time (not hashed) |
| `risk` | Risk class given |
| `rule` | Version of the rule set that rated it |
| `mc0` | Market cap in USD at rating time |
| `prev` | Hash of the entry before |
| `h` | Hash of this entry |

## Minute anchors, signed answers and witnessed days

```sh
# Minute anchor: Merkle path from an entry to the root CON wrote to Solana that minute
curl -L "https://www.centralonet.com/proof/anchor?h=<entry hash>&t=<entry time>&chain=rating" -o anchor.json
node verify.mjs --anchor anchor.json [entry.json]

# Signed API answer or feed event (Ed25519, key from /.well-known/con-keys.json)
node verify.mjs --signed signed.json [public key, base64]

# CON Witness: one finished day of the proof chain, its minute roots and the member devices that signed it
curl -L "https://www.centralonet.com/proof/witness?day=2026-12-10" -o day.json
curl -L "https://www.centralonet.com/proof/witness?day=2026-12-09" -o day-before.json
node verify.mjs --witness day.json day-before.json
```

## Public notary

Every day at 03:17 UTC the workflow `witness` fetches the day before and checks it with `verify.mjs --witness`. Then it commits one line to [`witness/digests.txt`](witness/digests.txt): day, digest, minute roots and signatures. The day must name the digest of the day before as written in that file, and a day already written must not change. If CON ever shows a day differently, the run fails and nothing is written. The git history of this repository keeps every digest as it was on its day, outside CON's control.

```sh
node notary.mjs 2026-12-10
```

## Tests

```sh
node --test
```

## Licence

[MIT](LICENSE). The script is identical to the one served at [centralonet.com/proof/verify.mjs](https://www.centralonet.com/proof/verify.mjs).

<sub>The rating log describes observations. It is not financial advice and not a signal to trade.</sub>
