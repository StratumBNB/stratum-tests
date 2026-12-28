#!/usr/bin/env node
// Checks results.json against BNB Chain Testnet. Read-only: no keys, no transactions, no dependencies (Node 20 or newer).
//   node verify-testnet.mjs [--rpc <url>]
// The default RPC is BNB Chain's public testnet node. Use an RPC that keeps old transactions.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const i = process.argv.indexOf('--rpc')
const RPC = i > 0 ? process.argv[i + 1] : 'https://data-seed-prebsc-1-s1.bnbchain.org:8545'
const R = JSON.parse(readFileSync(new URL('./results.json', import.meta.url), 'utf8'))

async function rpc(method, params) {
  for (let n = 0; ; n++) {
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20_000) })
      const j = await r.json()
      if (j.error && method === 'eth_call' && /revert/i.test(j.error.message)) return { reverted: j.error.message.replace(/^execution reverted:? */, '').replace(/: 0x[0-9a-f]*$/i, '') }
      if (j.error) throw new Error(j.error.message)
      if (j.result === undefined) throw new Error('the RPC gave no result')
      return j.result
    } catch (e) {
      if (n === 4) throw new Error(`${method}: ${e.message}`)
      await new Promise((f) => setTimeout(f, 1000 * (n + 1)))
    }
  }
}
let passed = 0, failed = 0, notes = 0
const check = (ok, text) => { ok ? passed++ : failed++; console.log(`${ok ? 'ok    ' : 'FAILED'} ${text}`) }
const note = (text) => { notes++; console.log(`note   ${text}`) }
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase()

// function selectors and event topics (keccak of the signatures)
const TRANSACT = 'f07d87e2', VERIFY_PROOF = '42f23d2e', HASH_EXT_DATA = 'ec3feb09', IS_SPENT = 'e5285dcc'
const NEW_COMMITMENT = '0xf3843eddcfcac65d12d9f26261dab50671fdbf5dc44441816c8bbdace2411afd'
const NEW_NULLIFIER = '0x5e58f77bbf94b46d8d896e29753e4458c6e59b48581e20ed58c9558e96f297ce'
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'

/** transact(Proof, ExtData) calldata -> what it says in public */
function decode(input) {
  const d = input.slice(10)
  const word = (byte) => d.slice(byte * 2, byte * 2 + 64), num = (byte) => Number(BigInt('0x' + word(byte)))
  const addr = (byte) => '0x' + word(byte).slice(24)
  const p = num(0), e = num(32)
  return {
    proofAt: 10 + (p + num(p) + 32) * 2, // position of the proof bytes in `input`
    extDataHash: '0x' + word(p + 9 * 32), hashAt: 10 + (p + 9 * 32) * 2,
    nullifiers: [2, 3, 4].map((k) => '0x' + word(p + k * 32)),
    recipient: addr(e), recipientAt: 10 + e * 2, extAmount: BigInt.asIntN(256, BigInt('0x' + word(e + 32))), token: addr(e + 64),
    relayerFee: BigInt('0x' + word(e + 128)), gasFee: BigInt('0x' + word(e + 192)),
    ciphertextBytes: [7, 8, 9].map((k) => num(e + num(e + k * 32))),
    extData: d.slice(e * 2),
  }
}
const put = (s, at, x) => s.slice(0, at) + x + s.slice(at + x.length)
const flip = (s, at) => put(s, at, s[at] === '0' ? '1' : '0')
const call = (data, from) => rpc('eth_call', [{ to: R.vault, data, gas: '0xf42400', ...(from ? { from } : {}) }, 'latest'])
const isTrue = (x) => typeof x === 'string' && x.length === 66 && BigInt(x) === 1n
const isFalse = (x) => typeof x === 'string' && x.length === 66 && BigInt(x) === 0n

console.log(`RPC ${RPC}\n\nChain and contracts`)
check(Number(await rpc('eth_chainId', [])) === 97 && R.chainId === 97, 'chain id is 97')
for (const c of R.contracts) {
  const code = await rpc('eth_getCode', [c.address, 'latest'])
  check(createHash('sha256').update(Buffer.from(code.slice(2), 'hex')).digest('hex') === c.codeSha256, `${c.address} ${c.name}: ${c.codeBytes} bytes of code, unchanged`)
}

console.log('\nFlows')
const inputs = {}
for (const f of R.flows) for (const t of f.txs) {
  const r = await rpc('eth_getTransactionReceipt', [t.hash])
  if (!r) { check(false, `${f.id} ${t.hash}: this RPC does not have the receipt (try another --rpc)`); continue }
  check(Number(r.status) === 1 && Number(r.blockNumber) === t.block && Number(r.gasUsed) === t.gasUsed && eq(r.from, t.from) && eq(r.to, t.to), `${f.id} ${f.title}: ${t.what} succeeded, block ${t.block}, gas ${t.gasUsed}`)
  if (!f.publicView) continue
  const tx = await rpc('eth_getTransactionByHash', [t.hash])
  const v = decode(tx.input), p = f.publicView
  inputs[f.id] = { input: tx.input, v }
  check(tx.input.slice(2, 10) === TRANSACT && eq(v.recipient, p.recipient) && eq(v.token, p.token) && String(v.extAmount) === p.extAmount && String(v.relayerFee) === p.relayerFee && String(v.gasFee) === p.gasFee, `${f.id} public fields are the ones in the report (token ${/^0x0+$/.test(v.token) ? 'not named' : v.token}, public amount ${v.extAmount})`)
  check(v.ciphertextBytes.every((n) => n === 1224), `${f.id} three ciphertexts of 1224 bytes each`)
  const logs = r.logs.filter((l) => eq(l.address, R.vault))
  const spent = logs.filter((l) => l.topics[0] === NEW_NULLIFIER).map((l) => l.data)
  check(logs.filter((l) => l.topics[0] === NEW_COMMITMENT).length >= 4 && v.nullifiers.every((n) => spent.some((s) => eq(s, n))), `${f.id} new note commitments and three nullifiers in the vault's events`)
  const now = await Promise.all(v.nullifiers.map((n) => call('0x' + IS_SPENT + n.slice(2))))
  check(now.every(isTrue), `${f.id} the vault reports the three nullifiers as spent`)
  if (f.received) {
    const paid = r.logs.filter((l) => eq(l.address, R.token) && l.topics[0] === TRANSFER && eq('0x' + l.topics[2].slice(26), v.recipient)).reduce((s, l) => s + BigInt(l.data), 0n)
    check(String(paid) === f.received, `${f.id} the recipient received ${Number(paid) / 1e18} test USDT`)
  }
}

console.log('\nThe deployed verifier, asked again about the real withdrawal F6')
{
  const { input, v } = inputs.F6
  const ask = (x) => call('0x' + VERIFY_PROOF + x.slice(10))
  check(isTrue(await ask(input)), 'the original proof is valid')
  check(isFalse(await ask(flip(input, v.proofAt + 2000))), 'one changed digit in the proof: not valid')
  check(isFalse(await ask(flip(input, v.hashAt + 63))), 'another external data hash: not valid')
  const hash = (e) => call('0x' + HASH_EXT_DATA + '20'.padStart(64, '0') + e)
  check(eq(await hash(v.extData), v.extDataHash), 'the hash in the proof is the vault\'s hash of recipient, amount, token, fees, chain id and vault')
  check(!eq(await hash(put(v.extData, 24, '1'.repeat(40))), v.extDataHash), 'another recipient gives another hash')
}

console.log('\nProtection: calls the vault must refuse')
for (const n of R.negative) {
  if (!n.tx) { note(`${n.id} ${n.title}: recorded as "${n.reason}" from eth_call; there is no transaction to check`); continue }
  const r = await rpc('eth_getTransactionReceipt', [n.tx.hash]), tx = await rpc('eth_getTransactionByHash', [n.tx.hash])
  check(r && Number(r.status) === 0 && Number(r.blockNumber) === n.tx.block, `${n.id} ${n.title}: refused on chain, block ${n.tx.block}`)
  const again = (await call(tx.input, tx.from)).reverted
  if (again === undefined) check(false, `${n.id} the same call is accepted now`)
  else if (again === n.reason) check(true, `${n.id} the same call today: "${again}"`)
  else note(`${n.id} the same call today is refused with "${again}" (then: "${n.reason}"); expected once the tree has moved on by 4096 roots or the note is spent`)
}
console.log(`\n${passed} checks passed, ${failed} failed, ${notes} notes`)
process.exit(failed ? 1 : 0)
