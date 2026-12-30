<p align="center"><img src="docs/banner.jpg" alt="Stratum" width="100%"></p>

# Stratum: tests

[![CI](https://github.com/StratumBNB/stratum-tests/actions/workflows/ci.yml/badge.svg)](https://github.com/StratumBNB/stratum-tests/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-c9973f.svg)](LICENSE)
![BNB Chain Mainnet 56](https://img.shields.io/badge/BNB_Chain_Mainnet-56-363636.svg)
![BNB Chain Testnet 97](https://img.shields.io/badge/BNB_Chain_Testnet-97-363636.svg)
![ML-KEM-768](https://img.shields.io/badge/ML--KEM-768-363636.svg)

**Stratum is a private layer for BNB Chain with quantum-resistant notes.** We tested it on BNB Chain mainnet and testnet. Take a look: the transactions are on chain, and one command checks each run.

## Mainnet, 29 and 30 December 2026

| What we tested | Transactions | Seconds from the click | What the chain shows |
|---|---|---|---|
| Make private | [2.5 USDT](https://bscscan.com/tx/0x7ebee8963673f75be030a3fedc6f923ff3a7d875a873a7ad485478ad0eab43be), [1 USDT](https://bscscan.com/tx/0x304eaaf67158ba863fdb0e5d56bfb67c0178ac89f4530a9e68f6ad184d56d1ee) | 1.1, 1.2 | sender, token, amount |
| Private transfer | [1 USDT](https://bscscan.com/tx/0x2547450e884b39b391ac2599c015952aad84e1ee377b1af880696ebe6d7cd374), [0.5 USDT](https://bscscan.com/tx/0xe9187c758712e18e9139c6f8819d73d974745e496b53a65207c88c09e53dd600) | 0.8, 1.1 | only the relayer and its fee; no sender, recipient, token or amount |
| Private swap | [USDT to BNB](https://bscscan.com/tx/0x85924c1edae1826378377acb3916af25661db338e87af4b6d9e5cc34f7ed27fc), [UNI to USDT](https://bscscan.com/tx/0x4dd2ab90697c6c2c0c05aa61e66e3fd6e6ded4fe19b8256b17ece960b053eecd) | 0.7, 1.1 | the trade, not the trader |
| Private meme buy | [on the Flap curve](https://bscscan.com/tx/0xd44f42e7c0f7fca2aa37b3f4b2d553cc32f07c6d1692e3a0e17ab472762ecf40) | 1.3 | the trade, not the buyer |

[The mainnet report](mainnet/README.md) · check it: `node mainnet/verify-mainnet.mjs`

## Quantum-resistant notes

A private note to another person is encrypted with X25519 and ML-KEM-768 (NIST FIPS 203) together. On chain every note has the same 1,224 bytes:

| 1 | 32 | 1,088 | 87 | 16 |
|---|---|---|---|---|
| version | X25519 public key | **ML-KEM-768 ciphertext** | the encrypted note | tag |

[One mainnet note, byte by byte](mainnet/README.md#quantum-resistant-notes). BNB Chain proposes the same pair for the connections between its nodes: [its post-quantum plan](https://pqc.bnbchain.org), [BEP-708](https://github.com/bnb-chain/BEPs/pull/708).

## Testnet, 27 December 2026

| What we tested | Result | Details |
|---|---|---|
| Deposit, private transfer, private swap, payment to a name, withdrawal | 9 of 9 passed | [Flows](testnet/README.md#flows) |
| Protection from double spending, changed proofs, recipients and fees | 9 of 9 passed | [Protection](testnet/README.md#protection) |
| Quantum-resistant note encryption, X25519 with ML-KEM-768 | opens only with both keys | [Note encryption](testnet/README.md#note-encryption) |

The contracts are published in [stratum-contracts](https://github.com/StratumBNB/stratum-contracts). The same code is deployed on testnet and mainnet.

Site: https://stratumbnb.com · Wallet: [Chrome Web Store](https://chromewebstore.google.com/detail/stratum/gokiedcbjpgmjebjhkonmolgkigefnea) · Contact: support@stratumbnb.com

## Check the runs

You need Node.js 20 or newer. The scripts read public nodes of BNB Chain. They need no keys and install nothing.

```sh
git clone https://github.com/StratumBNB/stratum-tests && cd stratum-tests
node mainnet/verify-mainnet.mjs
node testnet/verify-testnet.mjs
```

The mainnet check reads each receipt, says what is public in it, searches it for what should not be there, asks the deployed verifier about each proof and takes the notes apart. It ends with `68 checks passed, 0 failed`.

The testnet check covers the contracts' code, every receipt of the run, the public fields and the payouts, and asks the vault again about each protection rule. It ends with `61 checks passed, 0 failed, 4 notes`. The notes are the four rules tested with `eth_call`, which leaves no transaction.

## Run the tests

| What | Command |
|---|---|
| Note encryption with new keys, and the official NIST vectors for ML-KEM-768 | `cd note-encryption && npm install && npm test` |
| The proof verifier on real proofs, with 256 random changes to them ([Foundry](https://getfoundry.sh)) | `cd testnet/proof-verifier && forge test` |
| The contracts: vault, circuit, adapters, withdrawal delay | [stratum-contracts](https://github.com/StratumBNB/stratum-contracts): `npm ci && forge test` |

`note-encryption/src` holds the files the wallet itself uses. CI repeats both checks and both test sets every week.

## What this covers

- Note encryption is quantum-resistant: reading a note takes breaking both X25519 and ML-KEM-768. The zero-knowledge proofs (UltraHonk on BN254) and the ECDSA signatures of BNB Chain accounts are not quantum-resistant.
- Deposits and withdrawals are public. Amount and time can connect them.
- The runs show how the mechanism works. How well a user is hidden also depends on how many people use the vault.
- What the runs do not cover is listed in the reports: [mainnet](mainnet/README.md#limits-of-this-run), [testnet](testnet/README.md#limits-of-this-run).
