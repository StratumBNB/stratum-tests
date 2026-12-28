<p align="center"><img src="docs/banner.jpg" alt="Stratum" width="100%"></p>

# Stratum: tests

[![CI](https://github.com/StratumBNB/stratum-tests/actions/workflows/ci.yml/badge.svg)](https://github.com/StratumBNB/stratum-tests/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-c9973f.svg)](LICENSE)
![BNB Chain Testnet 97](https://img.shields.io/badge/BNB_Chain_Testnet-97-363636.svg)
![ML-KEM-768](https://img.shields.io/badge/ML--KEM-768-363636.svg)

**Stratum is a quantum-resistant private wallet for BNB Chain.** We tested it on BNB Chain Testnet. Take a look: the transactions are on chain, and one command checks the run.

| What we tested | Result | Details |
|---|---|---|
| Deposit, private transfer, private swap, payment to a name, withdrawal | 9 of 9 passed | [Flows](testnet/README.md#flows) |
| Protection from double spending, changed proofs, recipients and fees | 9 of 9 passed | [Protection](testnet/README.md#protection) |
| Quantum-resistant note encryption, X25519 with ML-KEM-768 | opens only with both keys | [Note encryption](testnet/README.md#note-encryption) |

The run used the contracts published in [stratum-contracts](https://github.com/StratumBNB/stratum-contracts). The same code is deployed on BNB Chain mainnet.

Site: https://stratumbnb.com · Contact: support@stratumbnb.com

## Check the run in one command

You need Node.js 20 or newer. The script reads a public node of BNB Chain. It needs no keys and installs nothing.

```sh
git clone https://github.com/StratumBNB/stratum-tests && cd stratum-tests
node testnet/verify-testnet.mjs
```

It checks the contracts' code, every receipt of the run, the public fields and the payouts, and asks the vault again about each protection rule. It ends with `61 checks passed, 0 failed, 4 notes`. The notes are the four rules tested with `eth_call`, which leaves no transaction.

## Run the tests

| What | Command |
|---|---|
| Note encryption with new keys, and the official NIST vectors for ML-KEM-768 | `cd note-encryption && npm install && npm test` |
| The proof verifier on real proofs, with 256 random changes to them ([Foundry](https://getfoundry.sh)) | `cd testnet/proof-verifier && forge test` |
| The contracts: vault, circuit, adapters, withdrawal delay | [stratum-contracts](https://github.com/StratumBNB/stratum-contracts): `npm ci && forge test` |

`note-encryption/src` holds the files the wallet itself uses. CI repeats the check and both test sets every week.

## What this covers

- Note encryption is quantum-resistant: reading a note takes breaking both X25519 and ML-KEM-768. The zero-knowledge proofs (UltraHonk on BN254) and the ECDSA signatures of BNB Chain accounts are not quantum-resistant.
- Deposits and withdrawals are public. Amount and time can connect them.
- The run shows how the mechanism works. How well a user is hidden also depends on how many people use the vault.
- What the run does not cover is listed [in the report](testnet/README.md#limits-of-this-run).
