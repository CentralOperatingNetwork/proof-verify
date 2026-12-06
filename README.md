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

## Tests

```sh
node --test
```

## Licence

[MIT](LICENSE). The script is identical to the one served at [centralonet.com/proof/verify.mjs](https://www.centralonet.com/proof/verify.mjs).

<sub>The rating log describes observations. It is not financial advice and not a signal to trade.</sub>
