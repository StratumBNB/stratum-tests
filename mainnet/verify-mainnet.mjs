#!/usr/bin/env node
// Checks every transaction of results.json against BNB Chain mainnet and says what the public record shows about it.
// Read-only: no keys, no transactions, no packages (Node 20 or newer).
//   node verify-mainnet.mjs [--rpc <url>]
// The default nodes are public ones. Use an RPC that keeps old transactions.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const i = process.argv.indexOf('--rpc')
const NODES = i > 0 ? [process.argv[i + 1]] : ['https://bsc-dataseed.bnbchain.org', 'https://bsc-rpc.publicnode.com']
const R = JSON.parse(readFileSync(new URL('./results.json', import.meta.url), 'utf8'))

/** one request with several calls in it; the answers come back in the same order */
async function send(calls) {
  for (let n = 0; ; n++) {
    try {
      const r = await fetch(NODES[n % NODES.length], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: '2.0', id, method, params }))), signal: AbortSignal.timeout(30_000) })
      const j = await r.json()
      if (!Array.isArray(j)) throw new Error(j.error?.message ?? 'the node gave no list')
      return calls.map((_, id) => {
        const x = j.find((y) => y.id === id)
        if (x?.error) throw new Error(x.error.message)
        if (x?.result === undefined || x.result === null) throw new Error('the node gave no result')
        return x.result
      })
    } catch (e) {
      if (n === 9) throw new Error(`${calls[0][0]}: ${e.message}`)
      await new Promise((f) => setTimeout(f, 400 * (n + 1)))
    }
  }
}
async function rpc(calls, size = 15, lanes = 5) {
  const out = [], parts = []
  for (let k = 0; k < calls.length; k += size) parts.push(k)
  await Promise.all(Array.from({ length: lanes }, async () => { for (let k; (k = parts.shift()) !== undefined; ) (await send(calls.slice(k, k + size))).forEach((x, n) => (out[k + n] = x)) }))
  return out
}

let passed = 0, failed = 0
const check = (ok, text) => { ok ? passed++ : failed++; console.log(`${ok ? 'ok    ' : 'FAILED'} ${text}`) }
/** the checks of one transaction, printed as one line; a failed one is named */
function checkAll(line, checks) {
  const bad = Object.keys(checks).filter((k) => !checks[k])
  passed += Object.keys(checks).length - bad.length; failed += bad.length
  console.log(`${bad.length ? 'FAILED' : 'ok    '} ${line}${bad.length ? `   FAILED: ${bad.join('; ')}` : ''}`)
}
const en = (n) => n.toLocaleString('en'), eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase(), short = (h) => `${h.slice(0, 10)}...${h.slice(-6)}`
const units = (v, d) => { const s = String(v).padStart(d + 1, '0'); return d ? `${s.slice(0, -d)}.${s.slice(-d)}`.replace(/\.?0+$/, '') : s }
const amountOf = (text, d) => { const [a, b = ''] = text.split('.'); return BigInt(a + b.padEnd(d, '0')) }
const token = (a) => R.tokens[a], show = (n, a) => `${n.replace(/^(\d+\.\d*?[1-9]\d{3})\d+$/, '$1')} ${token(a).symbol}`

// function selectors and event topics: keccak of the signatures in the vault's public source
const SHIELD = '7495af56', SHIELD_TWO = 'b4451f78', TRANSACT = 'f07d87e2', VERIFY_PROOF = '0x42f23d2e', IS_SPENT = '0xe5285dcc'
const NEW_COMMITMENT = '0xf3843eddcfcac65d12d9f26261dab50671fdbf5dc44441816c8bbdace2411afd'
const NEW_NULLIFIER = '0x5e58f77bbf94b46d8d896e29753e4458c6e59b48581e20ed58c9558e96f297ce'
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'

/** calldata of transact(Proof, ExtData): what it says in public. Positions are bytes from the start of the calldata */
function decode(input) {
  const d = input.slice(10), word = (b) => d.slice(b * 2, b * 2 + 64), num = (b) => Number(BigInt('0x' + word(b))), addr = (b) => '0x' + word(b).slice(24)
  const p = num(0), e = num(32), at = [7, 8, 9].map((k) => e + num(e + k * 32))
  return {
    proofAt: 4 + p + num(p) + 32, spendMarks: [2, 3, 4].map((k) => '0x' + word(p + k * 32)),
    recipient: addr(e), amount: BigInt.asIntN(256, BigInt('0x' + word(e + 32))), token: addr(e + 64), relayer: addr(e + 96), feeToken: addr(e + 160), fee: BigInt('0x' + word(e + 192)),
    notesAt: at.map((a) => 4 + a + 32), notes: at.map((a) => d.slice((a + 32) * 2, (a + 32 + num(a)) * 2)),
  }
}
/** the encrypted notes in the vault's events; the event pads the tree with empty places, which carry no note */
const notesOf = (r) => r.logs.filter((l) => eq(l.address, R.vault) && l.topics[0] === NEW_COMMITMENT).map((l) => l.data.slice(2)).map((d) => d.slice(256, 256 + 2 * Number(BigInt('0x' + d.slice(192, 256))))).filter(Boolean)
/** ERC-20 transfers of a transaction */
const moves = (r) => r.logs.filter((l) => l.topics[0] === TRANSFER && l.topics.length === 3).map((l) => ({ token: l.address, from: '0x' + l.topics[1].slice(26), to: '0x' + l.topics[2].slice(26), amount: BigInt(l.data) }))
const sum = (list) => list.reduce((n, x) => n + x.amount, 0n)

// ------------------------------------------------------------------ the parts of an encrypted note
const X = R.noteLayout, NOTE_BYTES = X.reduce((n, x) => n + x.bytes, 0)
const partOf = (note, k) => { const from = X.slice(0, k).reduce((n, x) => n + x.bytes, 0); return note.slice(from * 2, (from + X[k].bytes) * 2) }

/** is it a public X25519 key: the x-coordinate of a point of Curve25519 (half of all random numbers are not) */
const P = 2n ** 255n - 19n
const power = (b, e) => { let r = 1n; for (b %= P; e; e >>= 1n) { if (e & 1n) r = (r * b) % P; b = (b * b) % P } return r }
function onCurve25519(hex) {
  const x = BigInt('0x' + Buffer.from(hex, 'hex').reverse().toString('hex'))
  return x < P && power((x * x * x + 486662n * x * x + x) % P, (P - 1n) / 2n) === 1n
}
/** ML-KEM-768 rounds 768 numbers modulo 3,329 to 10 bits (FIPS 203, Compress), so 257 of the 1,024 values come up more often */
const Q = 3329, times = new Array(1024).fill(0)
for (let u = 0; u < Q; u++) times[Math.floor((u * 1024 + (Q - 1) / 2) / Q) % 1024]++
const FREQUENT = times.map((n) => n === 4), IN_MLKEM = (257 * 4) / Q, IN_RANDOM = 257 / 1024
const frequentIn = (hex) => { const b = Buffer.from(hex, 'hex'); let n = 0; for (let k = 0; k < 768; k++) { const at = k * 10; if (FREQUENT[((b[at >> 3] | (b[(at >> 3) + 1] << 8)) >> (at & 7)) & 1023]) n++ } return n }

// ------------------------------------------------------------------ read the chain
const started = Date.now(), A = R.actions
console.log(`BNB Chain mainnet, ${A.length} transactions. All of them were made by the Stratum team to test the product.\n\nChain and contracts`)
const [chain, ...codes] = await rpc([['eth_chainId', []], ...R.contracts.map((c) => ['eth_getCode', [c.address, 'latest']])])
check(Number(chain) === 56 && R.chainId === 56, 'chain id is 56')
R.contracts.forEach((c, k) => { const code = Buffer.from(codes[k].slice(2), 'hex'); check(createHash('sha256').update(code).digest('hex') === c.codeSha256, `${c.address} ${c.name}: ${en(code.length)} bytes of code, as recorded`) })

const [txs, receipts, blocks] = await Promise.all([rpc(A.map((a) => ['eth_getTransactionByHash', [a.hash]])), rpc(A.map((a) => ['eth_getTransactionReceipt', [a.hash]])), rpc(A.map((a) => ['eth_getBlockByNumber', ['0x' + a.block.toString(16), false]]))])
const V = txs.map((tx) => (tx.input.slice(2, 10) === TRANSACT ? decode(tx.input) : null)), relayed = A.map((_, k) => k).filter((k) => V[k])
// the deployed verifier is asked about every proof twice: as it is, and with one digit changed
const changed = (k) => { const s = txs[k].input, digit = 2 + (V[k].proofAt + 1000) * 2; return s.slice(0, digit) + (s[digit] === '0' ? '1' : '0') + s.slice(digit + 1) }
const ask = (input) => ['eth_call', [{ to: R.vault, data: VERIFY_PROOF + input.slice(10), gas: '0xf42400' }, 'latest']]
const [spent, valid] = await Promise.all([rpc(relayed.flatMap((k) => V[k].spendMarks.map((n) => ['eth_call', [{ to: R.vault, data: IS_SPENT + n.slice(2) }, 'latest']]))), rpc(relayed.flatMap((k) => [ask(txs[k].input), ask(changed(k))]), 4)])

// ------------------------------------------------------------------ check every transaction
const allNotes = []
const GROUPS = {
  P: ['Make private', 'public: the wallet, the token and the amount. The new note is a ciphertext'],
  T: ['Private transfer', 'public: the relayer and its fee. Not there: sender, recipient, token, amount'],
  S: ['Private swap', 'public: the trade. Not there: whose trade it is'],
  M: ['Private meme buy', 'public: the buy. Not there: who bought'],
}
for (const [g, [title, what]] of Object.entries(GROUPS)) {
  const list = A.map((a, k) => [a, k]).filter(([a]) => a.id[0] === g), secs = list.map(([a]) => a.seconds).filter(Boolean).sort((a, b) => a - b)
  const median = (secs[(secs.length - 1) >> 1] + secs[secs.length >> 1]) / 2
  console.log(`\n${title}: ${list.length} transactions${secs.length ? `, median ${median.toFixed(1)} s in the ${secs.length} that we timed` : ''}\n       ${what}`)
  for (const [a, k] of list) {
    const tx = txs[k], r = receipts[k], v = V[k], notes = notesOf(r), m = moves(r), c = {}
    const text = (tx.input + r.logs.map((l) => l.address + l.topics.join('') + l.data).join('')).toLowerCase(), has = (x) => text.includes(x.replace(/^0x/, '').toLowerCase())
    const time = new Date(Number(blocks[k].timestamp) * 1000).toISOString().replace('T', ' ').slice(0, 19)
    const selector = tx.input.slice(2, 10), wallet = (x) => R.testWallets.some((w) => eq(w, x))
    allNotes.push(...notes)
    c['successful, block, time and gas as recorded'] = Number(r.status) === 1 && Number(r.blockNumber) === a.block && Number(r.gasUsed) === a.gasUsed && time === a.timeUTC && eq(r.to, R.vault)
    c[`every note has ${NOTE_BYTES} bytes`] = notes.length === (g === 'P' ? a.notes ?? 1 : g === 'T' ? 3 : 4) && notes.every((n) => n.length === NOTE_BYTES * 2 && partOf(n, 0) === '02')
    let line
    if (g === 'P') {
      const inn = m.filter((x) => eq(x.to, R.vault)), want = amountOf(a.amount, token(a.token).decimals)
      c['sent by a test wallet'] = wallet(tx.from) && selector === (a.notes === 2 ? SHIELD_TWO : SHIELD)
      c['token and amount'] = inn.length === 1 && eq(inn[0].token, a.token) && inn[0].amount === want
      line = show(a.amount, a.token)
    } else {
      const at = relayed.indexOf(k), marks = r.logs.filter((l) => eq(l.address, R.vault) && l.topics[0] === NEW_NULLIFIER).map((l) => l.data)
      const paid = m.filter((x) => eq(x.from, R.vault) && eq(x.token, v.feeToken)).slice(0, 2)
      c['sent by the relayer'] = eq(tx.from, R.relayer) && eq(v.relayer, R.relayer)
      c['the vault paid the network fee, in BNB'] = sum(paid) === v.fee && (v.fee === 0n || eq(v.feeToken, R.WBNB))
      c['the test wallets are not in it'] = R.testWallets.every((w) => !has(w))
      c['three spend marks recorded'] = marks.length === 3 && v.spendMarks.every((n, j) => marks.some((x) => eq(x, n)) && BigInt(spent[at * 3 + j]) === 1n)
      c['the proof is valid'] = BigInt(valid[at * 2]) === 1n
      c['the proof with one digit changed is not valid'] = BigInt(valid[at * 2 + 1]) === 0n
      c['the same notes in the calldata and in the events'] = v.notes.every((n) => notes.includes(n))
      if (g === 'T') {
        c['the fields for recipient, token and amount are empty'] = BigInt(v.recipient) === 0n && BigInt(v.token) === 0n && v.amount === 0n
        c['only the network fee moved'] = m.length === paid.length && sum(m) === v.fee
        c['the amount is not in it'] = !has(amountOf(a.amount, token(a.token).decimals).toString(16))
        if (!eq(a.token, R.WBNB)) c['the token is not in it'] = !has(a.token) // the fee is paid in BNB, so BNB is in every transaction
        line = `${show(a.amount, a.token)} (we say so, the chain does not)`
      } else {
        const back = m.filter((x) => eq(x.from, R.swapAdapter) && eq(x.to, R.vault)), router = R.contracts.find((x) => x.name === `${a.market}Router`)
        c['what was sold'] = eq(v.recipient, R.swapAdapter) && eq(v.token, a.sell) && -v.amount === amountOf(a.sellAmount, token(a.sell).decimals)
        c['what came back into the vault'] = back.length === 1 && eq(back[0].token, a.buy) && back[0].amount === amountOf(a.buyAmount, token(a.buy).decimals)
        if (router) c[`through the ${a.market} curve`] = has(router.address)
        line = `${show(a.sellAmount, a.sell)} > ${show(a.buyAmount, a.buy)}${router ? `, on the ${a.market} curve` : ''}`
      }
    }
    checkAll(`${a.id.padEnd(5)}${short(a.hash)}  ${a.timeUTC.slice(5, 16)}  ${(a.seconds ? a.seconds.toFixed(1) + ' s' : '').padStart(6)}  ${line}`, c)
  }
}

const S = R.showcase, one = A.findIndex((a) => a.id === S.action)
console.log(`\nInside one private transfer: ${S.action}, ${A[one].hash}`)
{
  const input = txs[one].input, v = V[one], size = (input.length - 2) / 2
  check(size === S.calldataBytes && v.notesAt.join() === S.notesAt.join(), `${en(size)} bytes of calldata, the three ciphertexts start at bytes ${v.notesAt.map(en).join(', ')}`)
  const src = (f) => readFileSync(new URL(`../note-encryption/src/${f}`, import.meta.url), 'utf8')
  check(/HYBRID_NOTE_VERSION = 0x02\b/.test(src('encryption.ts')) && /HYBRID_NOTE_OVERHEAD = 1 \+ 32 \+ MLKEM768_CIPHERTEXT_BYTES \+ 16\b/.test(src('encryption.ts')) && /MLKEM768_CIPHERTEXT_BYTES = 1088\b/.test(src('pq.ts')) && X.map((x) => x.bytes).join() === '1,32,1088,87,16', 'the layout is the one in note-encryption/src: 1 + 32 + 1,088 + 87 + 16 = 1,224 bytes')
  const n = v.notes[S.note]
  let at = 0
  console.log(`       ciphertext ${S.note + 1} of 3:`)
  for (const [k, x] of X.entries()) { const h = partOf(n, k); console.log(`       bytes ${String(at).padStart(4)} to ${String(at + x.bytes - 1).padEnd(4)}  ${x.name.padEnd(26)} ${h.length > 20 ? `${h.slice(0, 8)}...${h.slice(-6)}` : h}`); at += x.bytes }
  check(X.every((x, k) => (k === 0 ? partOf(n, k) === '02' : eq(createHash('sha256').update(Buffer.from(partOf(n, k), 'hex')).digest('hex'), x.sha256))), 'each part is the one recorded in results.json')
}

console.log(`\nThe quantum-resistant part of all ${allNotes.length} notes`)
{
  const all = allNotes.length, different = (k) => new Set(allNotes.map((n) => partOf(n, k))).size === all
  check(all === R.notes && allNotes.every((n) => n.length === NOTE_BYTES * 2 && partOf(n, 0) === '02'), `${all} ciphertexts, all ${en(NOTE_BYTES)} bytes long, all version 2: a payment and change look the same`)
  check(different(1) && allNotes.every((n) => onCurve25519(partOf(n, 1))), `X25519 part: ${all} different keys, each one a point of Curve25519`)
  const share = allNotes.reduce((x, n) => x + frequentIn(partOf(n, 2)), 0) / (768 * all), pc = (x) => (x * 100).toFixed(1) + '%'
  check(different(2) && Math.abs(share - IN_MLKEM) < (IN_MLKEM - IN_RANDOM) / 8, `ML-KEM-768 part: the 257 frequent values make up ${pc(share)} of ${en(768 * all)} numbers. FIPS 203 gives ${pc(IN_MLKEM)}, random bytes give ${pc(IN_RANDOM)}`)
}
console.log(`\n${en(passed)} checks passed, ${failed} failed (${Math.round((Date.now() - started) / 1000)} s)`)
process.exitCode = failed ? 1 : 0
