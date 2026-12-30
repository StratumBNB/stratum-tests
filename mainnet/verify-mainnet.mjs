#!/usr/bin/env node
// Checks results.json against BNB Chain mainnet and prints what the public record says about each transaction.
// Read-only: no keys, no transactions, no packages (Node 20 or newer).
//   node verify-mainnet.mjs [--rpc <url>]
// The default nodes are public ones. Use an RPC that keeps old transactions.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const i = process.argv.indexOf('--rpc')
const NODES = i > 0 ? [process.argv[i + 1]] : ['https://bsc-dataseed.bnbchain.org', 'https://bsc-rpc.publicnode.com']
const R = JSON.parse(readFileSync(new URL('./results.json', import.meta.url), 'utf8'))

async function rpc(method, params) {
  for (let n = 0; ; n++) {
    try {
      const r = await fetch(NODES[n % NODES.length], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20_000) })
      const j = await r.json()
      if (j.error) throw new Error(j.error.message)
      if (j.result === undefined || j.result === null) throw new Error('the node gave no result')
      return j.result
    } catch (e) {
      if (n === 7) throw new Error(`${method}: ${e.message}`)
      await new Promise((f) => setTimeout(f, 500 * (n + 1)))
    }
  }
}
let passed = 0, failed = 0
const check = (ok, text) => { ok ? passed++ : failed++; console.log(`${ok ? 'ok    ' : 'FAILED'} ${text}`) }
const say = (text) => console.log(`       ${text}`)
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase()
const units = (v) => { const s = String(v < 0n ? -v : v).padStart(19, '0'); return `${s.slice(0, -18)}.${s.slice(-18)}`.replace(/\.?0+$/, '') }
const nameOf = (a) => Object.keys(R.token).find((k) => eq(R.token[k], a)) ?? a
const short = (h) => `${h.slice(0, 8)}...${h.slice(-6)}`

// function selectors and event topics: keccak of the signatures in the vault's public source
const SHIELD = '7495af56', TRANSACT = 'f07d87e2', VERIFY_PROOF = '0x42f23d2e', IS_SPENT = '0xe5285dcc'
const NEW_COMMITMENT = '0xf3843eddcfcac65d12d9f26261dab50671fdbf5dc44441816c8bbdace2411afd'
const NEW_NULLIFIER = '0x5e58f77bbf94b46d8d896e29753e4458c6e59b48581e20ed58c9558e96f297ce'
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'

/** calldata of transact(Proof, ExtData): what it says in public. Positions are bytes from the start of the calldata */
function decode(input) {
  const d = input.slice(10), word = (b) => d.slice(b * 2, b * 2 + 64), num = (b) => Number(BigInt('0x' + word(b))), addr = (b) => '0x' + word(b).slice(24)
  const p = num(0), e = num(32), at = [7, 8, 9].map((k) => e + num(e + k * 32))
  return {
    proofAt: 4 + p + num(p) + 32, proofBytes: num(p + num(p)), spendMarks: [2, 3, 4].map((k) => '0x' + word(p + k * 32)),
    recipient: addr(e), amount: BigInt.asIntN(256, BigInt('0x' + word(e + 32))), token: addr(e + 64), relayer: addr(e + 96), feeToken: addr(e + 160), fee: BigInt('0x' + word(e + 192)),
    notesAt: at.map((a) => 4 + a + 32), notes: at.map((a) => d.slice((a + 32) * 2, (a + 32 + num(a)) * 2)),
  }
}
/** the encrypted notes in the vault's events; the event pads the tree with empty places, which carry no note */
const notesOf = (r) => r.logs.filter((l) => eq(l.address, R.vault) && l.topics[0] === NEW_COMMITMENT).map((l) => l.data.slice(2)).map((d) => d.slice(256, 256 + 2 * Number(BigInt('0x' + d.slice(192, 256))))).filter(Boolean)
/** ERC-20 transfers of a transaction */
const moves = (r) => r.logs.filter((l) => l.topics[0] === TRANSFER && l.topics.length === 3).map((l) => ({ token: l.address, from: '0x' + l.topics[1].slice(26), to: '0x' + l.topics[2].slice(26), amount: BigInt(l.data) }))

// ------------------------------------------------------------------ the parts of an encrypted note
const X = R.noteLayout.map((x) => ({ ...x })), NOTE_BYTES = X.reduce((n, x) => n + x.bytes, 0)
const partOf = (note, k) => { const from = X.slice(0, k).reduce((n, x) => n + x.bytes, 0); return note.slice(from * 2, (from + X[k].bytes) * 2) }

/** is it a public X25519 key: the x-coordinate of a point of Curve25519 (half of all random numbers are not) */
const P = 2n ** 255n - 19n
const power = (b, e) => { let r = 1n; for (b %= P; e; e >>= 1n) { if (e & 1n) r = (r * b) % P; b = (b * b) % P } return r }
function onCurve25519(hex) {
  const x = BigInt('0x' + Buffer.from(hex, 'hex').reverse().toString('hex'))
  return x < P && power((x * x * x + 486662n * x * x + x) % P, (P - 1n) / 2n) === 1n
}
/** ML-KEM-768 rounds 768 numbers modulo 3,329 to 10 bits (FIPS 203, Compress), so 257 of the 1,024 values come up more
 *  often than the rest. Returns ln(probability as ML-KEM / probability as random bytes): above 0 speaks for ML-KEM. */
const Q = 3329, times = new Array(1024).fill(0)
for (let u = 0; u < Q; u++) times[Math.floor((u * 1024 + (Q - 1) / 2) / Q) % 1024]++
function likeMlKem(hex) {
  const b = Buffer.from(hex, 'hex')
  let sum = 0
  for (let k = 0; k < 768; k++) { const at = k * 10; sum += Math.log((times[((b[at >> 3] | (b[(at >> 3) + 1] << 8)) >> (at & 7)) & 1023] / Q) * 1024) }
  return sum
}

// ------------------------------------------------------------------ checks
console.log('BNB Chain mainnet. All transactions were made by the Stratum team to test the product.\n\nChain and contracts')
check(Number(await rpc('eth_chainId', [])) === 56 && R.chainId === 56, 'chain id is 56')
for (const c of R.contracts) {
  const code = Buffer.from((await rpc('eth_getCode', [c.address, 'latest'])).slice(2), 'hex')
  check(createHash('sha256').update(code).digest('hex') === c.codeSha256, `${c.address} ${c.name}: ${code.length} bytes of code, as recorded`)
}

const allNotes = [], seen = {}
for (const a of R.actions) {
  console.log(`\n${a.id}  ${a.title}\n       https://bscscan.com/tx/${a.hash}`)
  const [tx, r] = await Promise.all([rpc('eth_getTransactionByHash', [a.hash]), rpc('eth_getTransactionReceipt', [a.hash])])
  const block = await rpc('eth_getBlockByNumber', [r.blockNumber, false])
  const time = new Date(Number(block.timestamp) * 1000).toISOString().replace('T', ' ').slice(0, 19)
  check(Number(r.status) === 1 && Number(r.blockNumber) === a.block && Number(r.gasUsed) === a.gasUsed && time === a.timeUTC && eq(r.to, R.vault), `in block ${a.block}, ${time} UTC, gas ${a.gasUsed}, sent to the vault`)
  const text = (tx.input + r.logs.map((l) => l.address + l.topics.join('') + l.data).join('')).toLowerCase(), has = (x) => text.includes(x.replace(/^0x/, '').toLowerCase())
  const notes = notesOf(r), m = moves(r)
  allNotes.push(...notes)

  if (a.kind === 'make private') {
    const inn = m.filter((x) => eq(x.to, R.vault))
    check(tx.input.slice(2, 10) === SHIELD && eq(tx.from, R.testWallet) && inn.length === 1 && eq(inn[0].from, R.testWallet) && eq(inn[0].token, R.token[a.token]) && units(inn[0].amount) === a.amount, `public: the sender ${tx.from}, the token ${a.token}, the amount ${a.amount}`)
    check(notes.length === 1 && notes[0].length === NOTE_BYTES * 2, `the new private note is one ciphertext of ${NOTE_BYTES.toLocaleString('en')} bytes`)
    continue
  }
  const v = decode(tx.input)
  seen[a.id] = { input: tx.input, v }
  check(tx.input.slice(2, 10) === TRANSACT && eq(tx.from, R.relayer) && eq(v.relayer, R.relayer), `public: the sender is the relayer ${tx.from}`)
  check(eq(v.feeToken, R.token.WBNB) && units(v.fee) === a.networkFeeBNB && m.filter((x) => eq(x.from, R.vault) && eq(x.token, R.token.WBNB)).slice(0, 2).reduce((n, x) => n + x.amount, 0n) === v.fee, `public: the network fee, ${units(v.fee)} BNB, paid by the vault from a private note`)
  if (a.kind === 'private transfer') {
    check(BigInt(v.recipient) === 0n && BigInt(v.token) === 0n && v.amount === 0n, 'the fields for recipient, token and amount are empty')
    check(m.every((x) => eq(x.token, R.token.WBNB)) && m.reduce((n, x) => n + x.amount, 0n) === v.fee, 'no token moved except the network fee')
    check(!has(R.token[a.token]) && !has(BigInt(a.amountUnits).toString(16)), `not in the transaction or its events: the token (${a.token}) and the amount (${a.amount})`)
  } else {
    const back = m.filter((x) => eq(x.from, v.recipient) && eq(x.to, R.vault)), got = back.reduce((n, x) => n + x.amount, 0n)
    check(eq(v.recipient, R.swapAdapter) && nameOf(v.token) === a.sell && units(v.amount) === a.sellAmount, `public: ${a.sellAmount} ${a.sell} went from the vault to the swap contract`)
    check(back.length === 1 && nameOf(back[0].token) === a.buy && units(got) === a.buyAmount, `public: ${units(got)} ${a.buy} came back into the vault`)
    if (a.through) check(has(a.through.address), `public: the trade went through ${a.through.name} ${a.through.address}`)
    check(notes.length === 4, 'the result is a new private note, encrypted like the other three')
  }
  check(!has(R.testWallet), "not in the transaction or its events: the test wallet's public address")
  const spent = r.logs.filter((l) => eq(l.address, R.vault) && l.topics[0] === NEW_NULLIFIER).map((l) => l.data)
  check(spent.length === 3 && v.spendMarks.every((n) => spent.some((x) => eq(x, n))) && (await Promise.all(v.spendMarks.map((n) => rpc('eth_call', [{ to: R.vault, data: IS_SPENT + n.slice(2) }, 'latest'])))).every((x) => BigInt(x) === 1n), 'three spend marks are recorded, so these notes cannot be spent again. They do not say which notes they were')
  const valid = (input) => rpc('eth_call', [{ to: R.vault, data: VERIFY_PROOF + input.slice(10), gas: '0xf42400' }, 'latest']).then((x) => BigInt(x) === 1n)
  const digit = 2 + (v.proofAt + 1000) * 2, changed = tx.input.slice(0, digit) + (tx.input[digit] === '0' ? '1' : '0') + tx.input.slice(digit + 1)
  check((await valid(tx.input)) && !(await valid(changed)), `the zero-knowledge proof of ${v.proofBytes.toLocaleString('en')} bytes is valid; with one digit changed it is not`)
  check(v.notes.every((n) => n.length === NOTE_BYTES * 2 && notes.includes(n)), `three ciphertexts of ${NOTE_BYTES.toLocaleString('en')} bytes, the same in the calldata and in the events`)
}

const S = R.showcase
console.log(`\nInside one private transfer: ${S.action}, ${R.actions.find((a) => a.id === S.action).hash}`)
{
  const { input, v } = seen[S.action], size = (input.length - 2) / 2
  check(size === S.calldataBytes && v.notesAt.join() === S.notesAt.join(), `${size.toLocaleString('en')} bytes of calldata, the three ciphertexts start at bytes ${v.notesAt.map((x) => x.toLocaleString('en')).join(', ')}`)
  const src = (f) => readFileSync(new URL(`../note-encryption/src/${f}`, import.meta.url), 'utf8')
  check(/HYBRID_NOTE_VERSION = 0x02\b/.test(src('encryption.ts')) && /HYBRID_NOTE_OVERHEAD = 1 \+ 32 \+ MLKEM768_CIPHERTEXT_BYTES \+ 16\b/.test(src('encryption.ts')) && /MLKEM768_CIPHERTEXT_BYTES = 1088\b/.test(src('pq.ts')) && X.map((x) => x.bytes).join() === '1,32,1088,87,16', 'the layout is the one in note-encryption/src: 1 + 32 + 1,088 + 87 + 16 = 1,224 bytes')
  const n = v.notes[S.note]
  let at = 0
  say(`ciphertext ${S.note + 1} of 3:`)
  for (const [k, x] of X.entries()) { const h = partOf(n, k); say(`bytes ${String(at).padStart(4)} to ${String(at + x.bytes - 1).padEnd(4)}  ${x.name.padEnd(26)} ${h.length > 20 ? short(h) : h}`); at += x.bytes }
  check(X.every((x, k) => (k === 0 ? partOf(n, k) === '02' : eq(createHash('sha256').update(Buffer.from(partOf(n, k), 'hex')).digest('hex'), x.sha256))), 'each part is the one recorded in results.json')
}

console.log(`\nThe quantum-resistant part of all ${allNotes.length} notes`)
{
  check(allNotes.length === R.notes && allNotes.every((n) => n.length === NOTE_BYTES * 2 && partOf(n, 0) === '02'), `${allNotes.length} ciphertexts, all ${NOTE_BYTES.toLocaleString('en')} bytes long, all version 2: a payment and change look the same`)
  check(new Set(allNotes.map((n) => partOf(n, 1))).size === allNotes.length && allNotes.every((n) => onCurve25519(partOf(n, 1))), `X25519 part: ${allNotes.length} different keys, each one a point of Curve25519`)
  const sum = allNotes.reduce((x, n) => x + likeMlKem(partOf(n, 2)), 0)
  check(new Set(allNotes.map((n) => partOf(n, 2))).size === allNotes.length && sum > 40, `ML-KEM-768 part: the 1,088 bytes fit the rounding of FIPS 203 about 10^${Math.floor(sum / Math.LN10)} times better than random bytes`)
}
console.log(`\n${passed} checks passed, ${failed} failed`)
process.exitCode = failed ? 1 : 0
