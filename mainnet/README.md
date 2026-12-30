# Stratum on BNB Chain mainnet: test report

Stratum is a private layer for BNB Chain. A user makes tokens private by moving them into a shared vault, then sends and
swaps them inside it with zero-knowledge proofs.

We tested four actions on **BNB Chain mainnet (chain id 56)** with small real amounts from 25 to 30 December 2026: **190
transactions, 56 tokens**. Take a look: every transaction is on chain, and one command checks all of them. The team made
these transactions to test the product. They are not user activity.

| What we tested | Transactions | Median time | Result |
|---|---|---|---|
| Make private | [33](TRANSACTIONS.md#make-private) | 2.1 s | BNB, USDT, DOGE, UNI and a tokenized stock moved into the vault |
| Private transfer | [26](TRANSACTIONS.md#private-transfer) | 0.9 s | sender, recipient, token and amount are not in the transaction |
| Private swap | [107](TRANSACTIONS.md#private-swap) | 0.9 s | 36 tokens, 7 of them tokenized stocks and funds; the trade is public, the trader is not in it |
| Private meme buy | [24](TRANSACTIONS.md#private-meme-buy) | 1.2 s | 19 memes, on the Flap and OpenFour curves and in pools |
| Quantum-resistant notes, X25519 with ML-KEM-768 | [all 637 notes](#quantum-resistant-notes) | | every note has the hybrid form |

Check it yourself, without keys or packages: `node verify-mainnet.mjs`. It takes about ten seconds.

## Transactions

| | 25 Dec | 26 Dec | 27 Dec | 28 Dec | 29 Dec | 30 Dec | All |
|---|---|---|---|---|---|---|---|
| Make private | 2 | 2 | 1 | 22 | 5 | 1 | 33 |
| Private transfer | 1 | | | 18 | 3 | 4 | 26 |
| Private swap | 1 | 10 | 18 | 62 | 12 | 4 | 107 |
| Private meme buy | | | 4 | 16 | 3 | 1 | 24 |

[**All 190 with links**](TRANSACTIONS.md). Four of them to start with:

| | Action | Transaction | Time (UTC) | Gas | Seconds |
|---|---|---|---|---|---|
| P32 | Make 2.5 USDT private | [`0x7ebee896…ab43be`](https://bscscan.com/tx/0x7ebee8963673f75be030a3fedc6f923ff3a7d875a873a7ad485478ad0eab43be) | 29 Dec, 23:32:14 | 1,233,966 | 1.1 |
| T23 | Private transfer of 1 USDT | [`0x25474508…7cd374`](https://bscscan.com/tx/0x2547450e884b39b391ac2599c015952aad84e1ee377b1af880696ebe6d7cd374) | 30 Dec, 00:36:58 | 3,266,515 | 0.8 |
| S104 | Private swap of 1 USDT to 0.0021805 BNB | [`0x85924c1e…ed27fc`](https://bscscan.com/tx/0x85924c1edae1826378377acb3916af25661db338e87af4b6d9e5cc34f7ed27fc) | 30 Dec, 00:37:02 | 4,501,065 | 0.7 |
| M23 | Private buy of 171,922 PSAIL for 0.001 BNB on the Flap curve | [`0xd44f42e7…2ecf40`](https://bscscan.com/tx/0xd44f42e7c0f7fca2aa37b3f4b2d553cc32f07c6d1692e3a0e17ab472762ecf40) | 29 Dec, 23:32:26 | 4,782,844 | 1.0 |

"Seconds" is the time from the click until the wallet saw the result, on one desktop PC. We timed 137 of the 190
transactions; 111 of them took less than 2 seconds. For "Make private" the time includes the token approval where one was
needed. It is our own measurement. Everything else is read from the chain. PSAIL is our own test token. All fields are in
[`results.json`](results.json).

## What a transaction shows and what it does not

| | Public | Not in the transaction |
|---|---|---|
| Make private | sender, token, amount | the private address that owns the note, and which later transaction spends it |
| Private transfer | the relayer that sent it, the network fee, three spend marks, three encrypted notes of equal size | sender, recipient, token, amount |
| Private swap | the relayer, the network fee, both tokens, both amounts, the pools | whose notes paid for it and who owns the result |
| Private meme buy | the relayer, the network fee, the token, both amounts, the curve or the pool | who bought it |

We say that T23 moved 1 USDT because we made it. The chain does not say it: the checker searches each of the 26 private
transfers and its events for the token, the amount and the public addresses of the test wallets and finds none of them.
The only token that moves in them is BNB, for the network fee.

A swap needs a public pool, so the trade itself is public. The result goes back into the vault as a new private note. The
buyer that the pool or the curve sees is a Stratum contract, the same for everybody.

## Quantum-resistant notes

Every private note is on chain as a ciphertext. A record on a blockchain stays there, so somebody can store it today and
try to read it with a quantum computer later. That is why a note to another person is encrypted with two key exchanges
together:

- **X25519**, the key exchange that most of the internet uses today;
- **ML-KEM-768**, the post-quantum key exchange that NIST standardised as [FIPS 203](https://csrc.nist.gov/pubs/fips/203/final).

The key that opens the note is made from both, so reading it takes breaking both.

**One note, byte by byte.** This is the first of the three ciphertexts of T23. To find it on BscScan, open
[T23](https://bscscan.com/tx/0x2547450e884b39b391ac2599c015952aad84e1ee377b1af880696ebe6d7cd374), take the input data and
count 8,804 bytes from its start.

| Bytes | Size | What it is | In T23 |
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

**Anybody can check this on the chain, without a key.** The checker takes all 637 notes of the 190 transactions:

- the 32-byte part is a point of Curve25519 in all 637. Half of all random numbers are not;
- ML-KEM-768 rounds its numbers in a way that makes 257 of 1,024 values more frequent than the rest. In random bytes these
  values make up 25.1% of the numbers, in an ML-KEM-768 ciphertext 30.9%. In our notes it is **30.9% of 489,216 numbers**.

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
| OpenFourRouter | Trades on the OpenFour curve | [`0xC43C2300eBE283d4580fAF8FeC56DDCBd73c2A40`](https://bscscan.com/address/0xC43C2300eBE283d4580fAF8FeC56DDCBd73c2A40) |

The source of the first three is in [stratum-contracts](https://github.com/StratumBNB/stratum-contracts). Accounts: test
wallets [`0x3440eF6BFD4B546C2d14B246f6D4a103EdA8b93F`](https://bscscan.com/address/0x3440eF6BFD4B546C2d14B246f6D4a103EdA8b93F)
and [`0x0fE0C8Ee87DCD082FE2dc3433BF325d106C95403`](https://bscscan.com/address/0x0fE0C8Ee87DCD082FE2dc3433BF325d106C95403),
relayer [`0x9DB0bD5FA1cc3A681CF967Db125eFC979a8779E2`](https://bscscan.com/address/0x9DB0bD5FA1cc3A681CF967Db125eFC979a8779E2).

## Limits of this run

- Making tokens private is a public step. Amount and time can connect it with a later public step.
- How well a user is hidden also depends on how many people use the vault.
- We ran the relayer. A relayer sees the network address of whoever sends it a transaction and can refuse to send it. It
  cannot change the recipient, the amount or the fee.
- The seconds are from our own runs on one PC over six days, while we were still working on the speed. They are not a benchmark.

## Reproduce

Node 20 or newer; no keys, no packages, read-only:

```
node verify-mainnet.mjs
```

It reads public nodes of BNB Chain and checks the code of the contracts and, for each transaction, the receipt, the public
fields, the token movements, the spend marks, what is absent, and the parts of the notes. It also asks the deployed verifier
about all 157 proofs, unchanged and with one digit changed. It should end with `1,932 checks passed, 0 failed`; the output
of our own check is in [`check-output.txt`](check-output.txt). `--rpc <url>` takes another node; it must keep old
transactions.
