/** Hybrid note encryption (X25519 + ML-KEM-768), with fresh random keys on every run. src/encryption.ts and src/pq.ts are the wallet's own files. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { x25519 } from '@noble/curves/ed25519'
import { randomBytes } from '@noble/hashes/utils'
import { decryptNoteAny, decryptNoteHybrid, deriveSelfNoteKey, encryptNoteHybrid, encryptSelfNoteLong, hybridNoteNoise, openNote } from '../src/encryption'
import { isValidPqPublicKey, pqKeyHash, pqKeyPairFromKeySeed, pqKeySeed } from '../src/pq'
import { hexToBytes } from '../src/utils'

const PLAIN = 87 // bytes of a vault note
const user = () => {
  const seed = randomBytes(32), viewingKey = randomBytes(32)
  return { viewingKey, encryptionPubkey: x25519.getPublicKey(viewingKey), pq: pqKeyPairFromKeySeed(pqKeySeed(seed)), selfKey: deriveSelfNoteKey(seed) }
}
const to = (u: ReturnType<typeof user>) => ({ encryptionPubkey: u.encryptionPubkey, pqPubkey: u.pq.publicKey })

test('the recipient opens the note; the text comes back unchanged', () => {
  const bob = user(), text = randomBytes(PLAIN)
  assert.deepEqual(decryptNoteHybrid(bob, encryptNoteHybrid(to(bob), text)), text)
})
test('someone else cannot open it', () => {
  const bob = user(), eve = user()
  assert.equal(openNote(eve, encryptNoteHybrid(to(bob), randomBytes(PLAIN))), null)
})
test('both keys are needed: X25519 alone, or ML-KEM alone, opens nothing', () => {
  const bob = user(), eve = user(), c = encryptNoteHybrid(to(bob), randomBytes(PLAIN))
  assert.equal(decryptNoteAny({ viewingKey: bob.viewingKey, encryptionPubkey: bob.encryptionPubkey }, c), null)
  assert.equal(decryptNoteAny({ viewingKey: bob.viewingKey, encryptionPubkey: bob.encryptionPubkey, pq: eve.pq }, c), null)
  assert.equal(decryptNoteAny({ viewingKey: eve.viewingKey, encryptionPubkey: eve.encryptionPubkey, pq: bob.pq }, c), null)
})
test('a changed byte anywhere is refused', () => {
  const bob = user(), c = hexToBytes(encryptNoteHybrid(to(bob), randomBytes(PLAIN)))
  for (const at of [0, 1, 20, 33, 600, 1120, 1121, 1160, c.length - 1]) { // version, X25519 key, ML-KEM ciphertext, text, tag
    const x = c.slice(); x[at] ^= 1
    assert.equal(decryptNoteHybrid(bob, x), null, `byte ${at}`)
  }
})
test('payments, own notes and dummies have one length (1224 bytes) and one version byte', () => {
  const bob = user()
  for (const c of [encryptNoteHybrid(to(bob), randomBytes(PLAIN)), encryptSelfNoteLong(bob.selfKey, randomBytes(PLAIN)), hybridNoteNoise(PLAIN)]) {
    const b = hexToBytes(c)
    assert.equal(b.length, 1224)
    assert.equal(b[0], 2)
  }
})
test('a dummy opens for nobody; an own note opens with the self key only', () => {
  const bob = user(), eve = user(), text = randomBytes(PLAIN), own = encryptSelfNoteLong(bob.selfKey, text)
  assert.equal(openNote(bob, hybridNoteNoise(PLAIN)), null)
  assert.deepEqual(openNote(bob, own)?.plaintext, text)
  assert.equal(openNote(eve, own), null)
})
test('a key from the directory is accepted only if it matches the hash in the address', () => {
  const bob = user(), eve = user()
  assert.ok(isValidPqPublicKey(bob.pq.publicKey, pqKeyHash(bob.pq.publicKey)))
  assert.ok(!isValidPqPublicKey(eve.pq.publicKey, bob.pq.keyHash))
  assert.ok(!isValidPqPublicKey(bob.pq.publicKey.slice(1)))
  assert.ok(!isValidPqPublicKey(new Uint8Array(1184).fill(255))) // coefficients >= q
})
test('the ML-KEM key pair is derived from the seed (a restored wallet gets the same one)', () => {
  const seed = randomBytes(32)
  assert.deepEqual(pqKeyPairFromKeySeed(pqKeySeed(seed)).publicKey, pqKeyPairFromKeySeed(pqKeySeed(seed)).publicKey)
})
