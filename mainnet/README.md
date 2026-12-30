# Stratum on BNB Chain mainnet: test report

Stratum is a private layer for BNB Chain. A user makes tokens private by moving them into a shared vault, then sends and
swaps them inside it with zero-knowledge proofs.

We tested four actions on **BNB Chain mainnet (chain id 56)** with small real amounts on 29 and 30 December 2026. Take a
look: every transaction is on chain, and one command checks all of them. The team made these transactions to test the
product. They are not user activity.

| What we tested | Transactions | Result |
|---|---|---|
| Make private | [P1, P2](#transactions) | 1.1 and 1.2 seconds |
| Private transfer | [T1, T2](#transactions) | 0.8 and 1.1 seconds; sender, recipient, token and amount are not in the transaction |
| Private swap | [S1, S2](#transactions) | 0.7 and 1.1 seconds; the trade is public, the trader is not in it |
| Private meme buy | [M1](#transactions) | 1.3 seconds, on the Flap curve |
| Quantum-resistant notes, X25519 with ML-KEM-768 | [all 20 notes](#quantum-resistant-notes) | every note has the hybrid form |

Check it yourself, without keys or packages: `node verify-mainnet.mjs`.

## Transactions

"Seconds" is the time from the click in the wallet until the wallet saw the result, on one desktop PC. It is our own
measurement. Everything else in the table is read from the chain.

| | Action | Transaction | Time (UTC) | Gas | Seconds |
|---|---|---|---|---|---|
| P1 | Make 2.5 USDT private | [`0x7ebee896…ab43be`](https://bscscan.com/tx/0x7ebee8963673f75be030a3fedc6f923ff3a7d875a873a7ad485478ad0eab43be) | 29 Dec, 23:32:14 | 1,233,966 | 1.1 |
| P2 | Make 1 USDT private | [`0x304eaaf6…56d1ee`](https://bscscan.com/tx/0x304eaaf67158ba863fdb0e5d56bfb67c0178ac89f4530a9e68f6ad184d56d1ee) | 30 Dec, 10:47:36 | 1,243,198 | 1.2 |
| T1 | Private transfer of 1 USDT | [`0x25474508…7cd374`](https://bscscan.com/tx/0x2547450e884b39b391ac2599c015952aad84e1ee377b1af880696ebe6d7cd374) | 30 Dec, 00:36:58 | 3,266,515 | 0.8 |
| T2 | Private transfer of 0.5 USDT | [`0xe9187c75…3dd600`](https://bscscan.com/tx/0xe9187c758712e18e9139c6f8819d73d974745e496b53a65207c88c09e53dd600) | 30 Dec, 10:52:31 | 3,248,336 | 1.1 |
| S1 | Private swap of 1 USDT to 0.0021805 BNB | [`0x85924c1e…ed27fc`](https://bscscan.com/tx/0x85924c1edae1826378377acb3916af25661db338e87af4b6d9e5cc34f7ed27fc) | 30 Dec, 00:37:02 | 4,501,065 | 0.7 |
| S2 | Private swap of 0.3 UNI to 1.38777 USDT | [`0x4dd2ab90…53eecd`](https://bscscan.com/tx/0x4dd2ab90697c6c2c0c05aa61e66e3fd6e6ded4fe19b8256b17ece960b053eecd) | 30 Dec, 10:52:14 | 4,605,870 | 1.1 |
| M1 | Private buy of 171,922 PSAIL for 0.001 BNB on the Flap curve | [`0xd44f42e7…2ecf40`](https://bscscan.com/tx/0xd44f42e7c0f7fca2aa37b3f4b2d553cc32f07c6d1692e3a0e17ab472762ecf40) | 29 Dec, 23:32:26 | 4,782,844 | 1.3 |

The gas price was 0.05 gwei. PSAIL is our own test token. All fields are in [`results.json`](results.json).

## What a transaction shows and what it does not

| | Public | Not in the transaction |
|---|---|---|
| Make private (P1, P2) | sender, token, amount | the private address that owns the note, and which later transaction spends it |
| Private transfer (T1, T2) | the relayer that sent it, the network fee of 0.0002 BNB, three spend marks, three encrypted notes of equal size | sender, recipient, token, amount |
| Private swap (S1, S2) | the relayer, the network fee, both tokens, both amounts, the pools | whose notes paid for it and who owns the result |
| Private meme buy (M1) | the relayer, the network fee, the token, both amounts, the curve | who bought it |

We say that T1 moved 1 USDT and T2 moved 0.5 USDT because we made them. The chain does not say it: the checker searches
both transactions and their events for the token, the amount and the public address of the test wallet and finds none of
them. The only token that moves in them is the network fee.

A swap needs a public pool, so the trade itself is public. The result goes back into the vault as a new private note. The
buyer that the pool or the curve sees is a Stratum contract, the same for everybody.

## Quantum-resistant notes

Every private note is on chain as a ciphertext. A record on a blockchain stays there, so somebody can store it today and
try to read it with a quantum computer later. That is why a note to another person is encrypted with two key exchanges
together:

- **X25519**, the key exchange that most of the internet uses today;
- **ML-KEM-768**, the post-quantum key exchange that NIST standardised as [FIPS 203](https://csrc.nist.gov/pubs/fips/203/final).

The key that opens the note is made from both, so reading it takes breaking both.

**One note, byte by byte.** This is the first of the three ciphertexts of T1. To find it on BscScan, open
[T1](https://bscscan.com/tx/0x2547450e884b39b391ac2599c015952aad84e1ee377b1af880696ebe6d7cd374), take the input data and
count 8,804 bytes from its start.

| Bytes | Size | What it is | In T1 |
|---|---|---|---|
| 0 | 1 | version of the format | `02` |
| 1 to 32 | 32 | X25519 public key, new for every note | `d540f9c7…ba8006` |
| 33 to 1,120 | **1,088** | **ML-KEM-768 ciphertext** | `c09e4a97…f699e8` |
| 1,121 to 1,207 | 87 | the note itself, encrypted with XChaCha20-Poly1305 | `6416d6a6…713228` |
| 1,208 to 1,223 | 16 | authentication tag: a changed note does not open | `7f3d341c…83960f` |
| | **1,224** | | |

The other two start at bytes 10,084 and 11,364 and have the same form. 1,088 bytes is exactly the size of an ML-KEM-768
ciphertext in FIPS 203. The code that writes these bytes is in
[`note-encryption/src/encryption.ts`](../note-encryption/src/encryption.ts).

**Anybody can check this on the chain, without a key.** The checker takes all 20 notes of the seven transactions:

- the 32-byte part is a point of Curve25519 in all 20. Half of all random numbers are not;
- ML-KEM-768 rounds its numbers in a way that makes 257 of 1,024 values more frequent than the rest. The 1,088-byte parts
  of the 20 notes show this pattern: they fit it about 10^55 times better than random bytes.

The wallet encrypts its own notes, such as change, with a 256-bit symmetric key that only the wallet has. They get the same
form and the same size, so a payment cannot be told from change.

That a note opens only with both keys is tested in [`note-encryption`](../note-encryption), together with the official NIST
vectors for ML-KEM-768.

**The same direction as BNB Chain.** BNB Chain has published [its post-quantum plan](https://pqc.bnbchain.org).
[BEP-708](https://github.com/bnb-chain/BEPs/pull/708), an open proposal, proposes the same pair, X25519 with ML-KEM-768,
for the connections between BNB Chain nodes. Stratum uses this pair today, for private notes on mainnet.

**What it covers.** The encryption of notes is quantum-resistant. The zero-knowledge proofs (UltraHonk on the BN254 curve)
and the ECDSA signatures of BNB Chain accounts use today's cryptography and are not post-quantum.

## Contracts

| Contract | What it does | Address |
|---|---|---|
| StratumVault | The shielded vault | [`0x74e4Eeb7942318e678de726085fa85821A8D8c9b`](https://bscscan.com/address/0x74e4Eeb7942318e678de726085fa85821A8D8c9b) |
| VaultHonkVerifierOpt | Proof verifier | [`0x3EF328e5DaFDa6e5bE41571EfcE618D2B7374Dc5`](https://bscscan.com/address/0x3EF328e5DaFDa6e5bE41571EfcE618D2B7374Dc5) |
| VaultSwapAdapter | Private swaps | [`0xDcCC0e4f555D93780CD492E3E676dcD6F2e8647a`](https://bscscan.com/address/0xDcCC0e4f555D93780CD492E3E676dcD6F2e8647a) |
| FlapRouter | Trades on the Flap curve | [`0x110dd4E9CA1C83FFFE2ec419E65ebaBB151304F0`](https://bscscan.com/address/0x110dd4E9CA1C83FFFE2ec419E65ebaBB151304F0) |

The source of the first three is in [stratum-contracts](https://github.com/StratumBNB/stratum-contracts). Accounts: test
wallet [`0x3440eF6BFD4B546C2d14B246f6D4a103EdA8b93F`](https://bscscan.com/address/0x3440eF6BFD4B546C2d14B246f6D4a103EdA8b93F),
relayer [`0x9DB0bD5FA1cc3A681CF967Db125eFC979a8779E2`](https://bscscan.com/address/0x9DB0bD5FA1cc3A681CF967Db125eFC979a8779E2).

## Limits of this run

- Making tokens private is a public step. Amount and time can connect it with a later public step.
- How well a user is hidden also depends on how many people use the vault.
- We ran the relayer. A relayer sees the network address of whoever sends it a transaction and can refuse to send it. It
  cannot change the recipient, the amount or the fee.
- The seconds are from single runs on one PC, not a benchmark.

## Reproduce

Node 20 or newer; no keys, no packages, read-only:

```
node verify-mainnet.mjs
```

It reads public nodes of BNB Chain and checks the code of the contracts, each receipt, the public fields, the token
movements, the spend marks, what is absent, and the parts of the notes. It also asks the deployed verifier about the proofs
of T1 to M1, unchanged and with one digit changed. It should end with `68 checks passed, 0 failed`; the output of our
own check is in [`check-output.txt`](check-output.txt). `--rpc <url>` takes another node; it must keep old transactions.
