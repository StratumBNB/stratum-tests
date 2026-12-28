# Stratum on BNB Chain Testnet: test report

Stratum is a self-custody wallet with a private balance for BNB Chain. A user deposits tokens into a shared vault, moves
them inside it with zero-knowledge proofs, and withdraws them to any address.

This report covers one test run on **BNB Chain Testnet (chain id 97)** on 2026-12-27, on the contracts published in
[stratum-contracts](https://github.com/StratumBNB/stratum-contracts). Mainnet runs the same code. Every transaction below can be checked
by anyone. The tokens have no value.

| What we tested | Where | Result |
|---|---|---|
| Private balance: deposit, transfer, swap, payment to a name, withdrawal | [F1 to F9](#flows) | 9 of 9 passed |
| Quantum-resistant note encryption (ML-KEM-768 with X25519) | [F4](#note-encryption) | opens only with both keys |
| Protection from double spending, changed proofs, recipients and fees | [N1 to N9](#protection) | 9 of 9 passed |

Check it yourself, without keys or packages: `node verify-testnet.mjs`.

## Flows

The run used the wallet's own code, a local indexer and a local relayer, with two new users, Alice and Bob. "Seconds" is the
time from the call until the wallet saw the result, on one desktop PC, including the proof. It is one run, not a benchmark.

| | Flow | Transaction | Gas | Seconds | Result |
|---|---|---|---|---|---|
| F1 | Public deposit of 300 test USDT | [`0xdd81e454…ac9b97`](https://testnet.bscscan.com/tx/0xdd81e45430dda996f4ea0834f1739be2a39e728e75b5783d17812793cfac9b97) | 1,260,035 | 3.4 | The wallet finds its note of 300 USDT |
| F2 | Public deposit of 0.0024 BNB (wrapped), used to pay relayer fees | [`0x33f38207…8f4f3a`](https://testnet.bscscan.com/tx/0x33f382078a8d79d91aa36e3168cd5872f609d814c14b726b6e57ace8f88f4f3a) | 1,256,936 | 6.3 | Private balance 0.0024 WBNB |
| F3 | Private transfer of 25 test USDT from Alice to Bob | [`0x23e4d697…3b4a54`](https://testnet.bscscan.com/tx/0x23e4d697d1151f0d86d607f4c1199db1ebcfc6f2bc3095d0121da273b63b4a54) | 3,289,090 | 7.6 | Bob's wallet received exactly 25 USDT; the transaction names neither Bob nor the token nor the amount |
| F4 | Hybrid note round trip (ML-KEM-768 + X25519) on the ciphertexts of F3 | [`0x23e4d697…3b4a54`](https://testnet.bscscan.com/tx/0x23e4d697d1151f0d86d607f4c1199db1ebcfc6f2bc3095d0121da273b63b4a54) | 3,289,090 | 0.2 | Three ciphertexts of 1224 bytes; Bob opens one of them, and only with both secret keys |
| F5 | Private swap of 60 test USDT to a test token on PancakeSwap | [`0x57c13ce9…ad455d`](https://testnet.bscscan.com/tx/0x57c13ce911d459e0fffa55e8f007f86cab8dd634148541474afcf2a018ad455d) | 4,497,272 | 4.5 | Received 5969.323258505021754278 TFROG as a private note (quoted 5969.323258505021754278) |
| F6 | Partial withdrawal of 40 test USDT to a new address | [`0xb52a3eba…8a6830`](https://testnet.bscscan.com/tx/0xb52a3eba815edc16b7575f57f44080d33e3c7c42ac42ee8b4aa4af8f6f8a6830) | 3,434,144 | 2.4 | The recipient got 39.88 USDT (40 less the 0.3% fee), the treasury address got 0.12; 175 USDT stay private |
| F7 | Registration of @demo_4764be3f by Bob | [`0x8580d72b…490d2f`](https://testnet.bscscan.com/tx/0x8580d72bcf1c9e7efa8927bb1e674392d22f70d93d8a1301771bc9c331490d2f)<br>[`0x02bc1b0f…c5686e`](https://testnet.bscscan.com/tx/0x02bc1b0ff3b9c751267258489bedbe313f26b97044855c36b0fbf00a8cc5686e) | 96,385<br>80,390 | 5.7 | The name resolves to Bob's private keys |
| F8 | Private payment of 10 test USDT to @demo_4764be3f | [`0x6bf15d0a…aa6ae4`](https://testnet.bscscan.com/tx/0x6bf15d0a8f528ecc5489766808e0b4ce6470e6497b32ab0ffb349d9874aa6ae4) | 3,300,086 | 6.6 | Bob's wallet received exactly 10 USDT |
| F9 | Full withdrawal of Bob's private balance | [`0x1c9d9133…3d7db2`](https://testnet.bscscan.com/tx/0x1c9d913375cb848c7391ded0e3d16abbed4b9837d9eaee5e670bec3e3c3d7db2) | 3,374,059 | 2.8 | Private balance 35 -> 0 USDT; relayer fee 0.3 USDT, the recipient got 34.5959 |

The gas price was 0.1 gwei. Approvals, the wrapping of BNB and the funding of the two test accounts are separate
transactions and are not listed. Times and all public fields are in [`results.json`](results.json).

## What a transaction shows and what it hides

| | Public | Not in the transaction |
|---|---|---|
| Deposit (F1, F2) | sender, token, amount | which later transaction spends it |
| Private transfer, fee from a BNB note (F3) | the relayer's address, its fee, three nullifiers, new commitments, three ciphertexts of equal length | sender, recipient, token, amount |
| Private transfer, fee in the same token (F8) | the same, **and the token** | sender, recipient, amount |
| Private swap (F5) | both tokens, the amounts, the pool | whose notes were spent and who owns the result |
| Withdrawal (F6, F9) | recipient, token, amount, fee | which deposit or transfer it came from |
| Name registration (F7) | the name, the account that registered it, the keys it points to | |

**Deposits and withdrawals are public.** They can be linked by amount and time. In this run Bob received 25 + 10 USDT and
then withdrew 34.7 plus a 0.3 fee: anyone who suspects the link can see that the sums fit. How well a user is hidden also
depends on how many others use the vault. This run shows that the mechanism works. It does not show that these two users are
hard to identify.

## Note encryption

Each note is encrypted to its owner with X25519 and ML-KEM-768 together. Someone who stores today's transactions and later
breaks X25519 with a quantum computer still needs the ML-KEM key.

F4 takes the three ciphertexts that F3 put on chain. Bob's wallet opened exactly one of them. It did not open:

- with the X25519 key alone;
- with the right X25519 key and a wrong ML-KEM key;
- with a wrong X25519 key and the right ML-KEM key;
- after one digit of the ML-KEM ciphertext was changed.

This check needs Bob's secret keys, so outsiders cannot repeat it on this transaction. The tests in
[`note-encryption`](../note-encryption) do the same with new keys and run the official NIST vectors for ML-KEM-768.

Only the encryption of notes is quantum-resistant. The proofs (UltraHonk on the BN254 curve) and the ECDSA signatures of BNB
Chain accounts are not.

## Protection

The vault must refuse whatever its owner did not sign off: a note spent twice, a changed proof, another recipient or fee, a proof
from another chain, a deposit above the limit. It refused all nine. For five of them we sent a real transaction, so the refusal
itself can be seen on chain: BscScan marks such a transaction as failed, which is the expected result here.

For N2 to N6 we built a valid withdrawal of 1 test USDT and first confirmed by `eth_call` that the vault accepts it unchanged.
Then we changed one thing at a time.

| | What we sent | The vault's answer | Where to see it |
|---|---|---|---|
| N1 | Reused nullifier: the calldata of F3 sent again | `Input is already spent` | [`0x2a2e28e1…a5fadb`](https://testnet.bscscan.com/tx/0x2a2e28e19825fab2c3f0d4426bbaa235114267357c6fc0ddf9d95beaa9a5fadb) (refused on chain) |
| N2 | One hex digit of the proof changed | `Invalid transaction proof` | [`0x87294a97…75722d`](https://testnet.bscscan.com/tx/0x87294a97035ef665936ae9772f14bc7c226320d15762b2fc3b4c2d449f75722d) (refused on chain) |
| N3 | Recipient changed | `Incorrect external data hash` | [`0x0b98b1d6…92c4a6`](https://testnet.bscscan.com/tx/0x0b98b1d69a43d327da754085b56b220efc6dff5ba71ff5cca928eb77ac92c4a6) (refused on chain) |
| N4 | Recipient changed and the hash recomputed for it | `Invalid transaction proof` | eth_call |
| N5 | Relayer fee changed | `Incorrect external data hash` | eth_call |
| N6 | Relayer fee changed, hash and public amount recomputed | `Invalid transaction proof` | eth_call |
| N7 | Valid proof made for chain id 56 | `Incorrect external data hash` | [`0x9595611a…250e8b`](https://testnet.bscscan.com/tx/0x9595611a5bcfafa4f1f6d20803d83790f1e5465c4e3ebddf1e25c65d36250e8b) (refused on chain) |
| N8 | Proof made for chain id 56 with the hash replaced by the chain 97 one | `Invalid transaction proof` | eth_call |
| N9 | Deposit of 50,001 USDT (the limit is 50,000) | `amount above maxDeposit` | [`0x7d980983…2fa726`](https://testnet.bscscan.com/tx/0x7d9809834944eaeb9cb6219b79bada12e4cb4d12ee66471b360acce1962fa726) (refused on chain) |

N4 and N8 show that replacing the hash does not help: the proof is bound to it. The hash covers the recipient, the
amount, the token, the fees, the chain id and the vault address.

## Contracts

| Contract | What it does | Address |
|---|---|---|
| StratumVault | The shielded vault | [`0xe1abD3864F4e6996f72bC49B7386f148d6290568`](https://testnet.bscscan.com/address/0xe1abD3864F4e6996f72bC49B7386f148d6290568) |
| VaultHonkVerifierOpt | Proof verifier, active | [`0x036d529736Cd3613eAF0393b78bb90fa27069040`](https://testnet.bscscan.com/address/0x036d529736Cd3613eAF0393b78bb90fa27069040) |
| VaultHonkVerifier | Proof verifier, fallback, as generated by bb | [`0xB0DF2d45a1046a4D39a22Fe44805B0BE99Ad5aA9`](https://testnet.bscscan.com/address/0xB0DF2d45a1046a4D39a22Fe44805B0BE99Ad5aA9) |
| VaultSwapAdapter | Private swaps | [`0x093922EA291C742E11D9C99f970CA25AF6f8564F`](https://testnet.bscscan.com/address/0x093922EA291C742E11D9C99f970CA25AF6f8564F) |
| TicketSwapAdapter | Swaps from prepared orders | [`0x73fDd035838F8C893952647161D9f33C360FE221`](https://testnet.bscscan.com/address/0x73fDd035838F8C893952647161D9f33C360FE221) |
| SessionFundingAdapter | Funding of one-time accounts | [`0xb785e9f8225CE3fBf51bBf6A4799E3AaD18d1CBb`](https://testnet.bscscan.com/address/0xb785e9f8225CE3fBf51bBf6A4799E3AaD18d1CBb) |
| AsterFundingAdapter | Funding of perps accounts, a mock vault here | [`0xFff2FcfcC9E9834c63e460Ed659E8E88d724F30c`](https://testnet.bscscan.com/address/0xFff2FcfcC9E9834c63e460Ed659E8E88d724F30c) |
| OpenTokenVerifier | Which tokens the vault takes | [`0x142F74c35f5C8342CC3C3F6412fE75BB4e211008`](https://testnet.bscscan.com/address/0x142F74c35f5C8342CC3C3F6412fE75BB4e211008) |
| OpenFourRouter | Launch-curve trades | [`0x66a1F53090169A6ab4F958c5d8518e9D4b0aaa78`](https://testnet.bscscan.com/address/0x66a1F53090169A6ab4F958c5d8518e9D4b0aaa78) |
| StratumV3Quoter | PancakeSwap v3 quotes | [`0xe04631a44aC2EDb3a48ED47C9fd7Df49A03ef4e5`](https://testnet.bscscan.com/address/0xe04631a44aC2EDb3a48ED47C9fd7Df49A03ef4e5) |
| StratumRegistry | Names | [`0xeFA21268F26b07DA46cBB3B55c283D9524457298`](https://testnet.bscscan.com/address/0xeFA21268F26b07DA46cBB3B55c283D9524457298) |
| StratumRegistryV2 | ML-KEM-768 key hashes of names | [`0x9c680d7A3eE66c6Fa66ec224fa316Fa951769283`](https://testnet.bscscan.com/address/0x9c680d7A3eE66c6Fa66ec224fa316Fa951769283) |
| Test USDT | 18 decimals, no value | [`0x018639cefa1c1f3BF920CdB5C552d7EAAA61c801`](https://testnet.bscscan.com/address/0x018639cefa1c1f3BF920CdB5C552d7EAAA61c801) |

The source of each contract except the test token is in [stratum-contracts](https://github.com/StratumBNB/stratum-contracts), and
`npm run check-deployed` there compares it with the code on chain.

## Limits of this run

- We ran the relayer and the indexer. A relayer sees the network address of whoever sends it a transaction and can
  refuse to send it. It cannot change the recipient or the fee (N3 to N6).
- An admin account sets limits, can pause deposits and can block tokens for new deposits. Large withdrawals can be delayed.
- Deposits are limited to 50,000 test USDT each. The limit is per deposit, not per person.
- The token bought in F5 is a test token in a pool that we funded. Its price means nothing.
- Perps funding on testnet uses a mock vault. It was not part of this run.
- Two users acted one after another. The run does not cover many users at once or a chain reorganisation.

## Reproduce

**1. Check the transactions** (Node 20 or newer; no keys, no packages, read-only):

```
node verify-testnet.mjs
```

It uses BNB Chain's public testnet node and checks the contracts' code, every receipt, the public fields, the events,
the payouts and the vault's answers. It also asks the deployed verifier about the proof of F6, unchanged and changed. Use
`--rpc <url>` for another node; it must keep old transactions. It should end with `61 checks passed, 0 failed, 4 notes`. The notes
are the four rules of N1 to N9 tested with `eth_call`, which leaves no transaction.

**2. Proof verifier tests** ([Foundry](https://getfoundry.sh); 5 tests, one of them with 256 random changes to real proofs):

```
cd proof-verifier
forge test
```

This tests the verifier contract generated by Barretenberg, which is the fallback verifier in the table above. The active one is an
optimised version; step 1 tests that one on chain.
