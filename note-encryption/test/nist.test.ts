/** The wallet's ML-KEM-768 against NIST's own test vectors (nist-ml-kem-768.json; its "source" says where they come from). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ml_kem768 } from '@noble/post-quantum/ml-kem'
import { pqKeyHash, pqKeyModulusOk, pqKeyPairFromKeySeed } from '../src/pq'
import { bytesToHex, hexToBytes } from '../src/utils'

const V = JSON.parse(readFileSync(new URL('./nist-ml-kem-768.json', import.meta.url), 'utf8'))
const hex = (b: Uint8Array) => bytesToHex(b).slice(2).toUpperCase()

test(`key generation: ${V.keyGen.length} vectors`, () => {
  for (const t of V.keyGen) {
    const k = pqKeyPairFromKeySeed(hexToBytes(t.d + t.z)) // the function the wallet makes its keys with
    assert.equal(hex(k.publicKey), t.ek, `public key, test ${t.tcId}`)
    assert.equal(hex(k.secretKey), t.dk, `secret key, test ${t.tcId}`)
  }
})
test(`encapsulation: ${V.encapsulation.length} vectors`, () => {
  for (const t of V.encapsulation) {
    const { cipherText, sharedSecret } = ml_kem768.encapsulate(hexToBytes(t.ek), hexToBytes(t.m))
    assert.equal(hex(cipherText), t.c, `ciphertext, test ${t.tcId}`)
    assert.equal(hex(sharedSecret), t.k, `shared secret, test ${t.tcId}`)
  }
})
test(`decapsulation: ${V.decapsulation.length} vectors, changed ciphertexts among them`, () => {
  assert.ok(V.decapsulation.some((t: any) => /modif/i.test(t.reason)))
  for (const t of V.decapsulation) assert.equal(hex(ml_kem768.decapsulate(hexToBytes(t.c), hexToBytes(t.dk))), t.k, `test ${t.tcId} (${t.reason})`)
})
test(`check of a recipient's public key before use: ${V.encapsulationKeyCheck.length} vectors`, () => {
  for (const t of V.encapsulationKeyCheck) assert.equal(pqKeyModulusOk(hexToBytes(t.ek)), t.testPassed, `test ${t.tcId} (${t.reason})`)
})
/**
 * FIPS 203 (7.3) also asks for a hash check of a secret key before it is used. The library (@noble/post-quantum 0.4.1)
 * leaves that check to its caller, so it is made here. The wallet never takes a secret key from outside: it derives its
 * own from the seed, and those pass the check (second half of the test).
 */
test(`check of a secret key by its hash: ${V.decapsulationKeyCheck.length} vectors`, () => {
  const c = hexToBytes(V.decapsulation[0].c)
  const hashOk = (dk: Uint8Array) => bytesToHex(pqKeyHash(dk.slice(1152, 2336))) === bytesToHex(dk.slice(2336, 2368))
  for (const t of V.decapsulationKeyCheck) {
    assert.equal(hashOk(hexToBytes(t.dk)), t.testPassed, `the check itself, test ${t.tcId}`)
    assert.equal(ml_kem768.decapsulate(c, hexToBytes(t.dk)).length, 32, 'if this throws, the library makes the check itself now')
  }
  for (let i = 0; i < 20; i++) assert.ok(hashOk(pqKeyPairFromKeySeed(crypto.getRandomValues(new Uint8Array(64))).secretKey), "the wallet's own keys")
})
