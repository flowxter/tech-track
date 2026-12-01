import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test from 'node:test'
import { decryptBiometric, encryptBiometric } from './biometricCrypto'
import {
  enrollmentCodeMatches, generateEnrollmentCode, hashEnrollmentCode, isEnrollmentCodeActive, MAX_FAILED_ATTEMPTS, normalizeEnrollmentCode,
} from './enrollmentCode'
import { evaluateLiveness, evaluateMatch } from './verificationDecision'

const secret = 'unit-test-secret-with-enough-length-0001'

test('HU18-5: la referencia facial se cifra, se recupera intacta y rechaza alteraciones o claves ajenas', () => {
  const key = randomBytes(32)
  const image = Buffer.from('imagen-de-referencia')
  const sealed = encryptBiometric(image, key)
  assert.notDeepEqual(sealed.data, image)
  assert.deepEqual(decryptBiometric(sealed, key), image)
  assert.throws(() => decryptBiometric({ ...sealed, data: Buffer.from(sealed.data.map((byte) => byte ^ 1)) }, key))
  assert.throws(() => decryptBiometric(sealed, randomBytes(32)))
  // El IV es aleatorio: dos cifrados del mismo contenido no coinciden.
  assert.notDeepEqual(encryptBiometric(image, key).data, sealed.data)
})

test('HU20-2: los códigos tienen formato XXXX-XXXX, sin caracteres ambiguos, y no se repiten', () => {
  const codes = new Set(Array.from({ length: 500 }, generateEnrollmentCode))
  assert.equal(codes.size, 500)
  for (const code of codes) assert.match(code, /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/)
})

test('HU20-3/5: el código se compara por hash, tolera formato y rechaza códigos incorrectos', () => {
  const code = 'ABCD-EF23'
  const stored = hashEnrollmentCode(code, secret)
  assert.notEqual(stored, code)
  assert.equal(normalizeEnrollmentCode(' abcd ef23 '), 'ABCDEF23')
  assert.equal(enrollmentCodeMatches('abcd ef23', stored, secret), true)
  assert.equal(enrollmentCodeMatches('ABCD-EF24', stored, secret), false)
  assert.equal(enrollmentCodeMatches(code, stored, 'otro-secreto-distinto-de-32-caracteres!'), false)
})

test('HU20-2/4/5/6: un código deja de estar activo si se usó, se revocó, venció o agotó los intentos', () => {
  const now = new Date('2026-12-01T12:00:00Z')
  const future = new Date('2026-12-01T12:30:00Z')
  const base = { expiresAt: future, usedAt: null, revokedAt: null, failedAttempts: 0 }
  assert.equal(isEnrollmentCodeActive(base, now), true)
  assert.equal(isEnrollmentCodeActive({ ...base, usedAt: now }, now), false)
  assert.equal(isEnrollmentCodeActive({ ...base, revokedAt: now }, now), false)
  assert.equal(isEnrollmentCodeActive({ ...base, expiresAt: now }, now), false)
  assert.equal(isEnrollmentCodeActive({ ...base, failedAttempts: MAX_FAILED_ATTEMPTS }, now), false)
})

test('HU19-2: la prueba de presencia exige sesión exitosa, confianza mínima e imagen de referencia', () => {
  const image = Buffer.from('rostro')
  assert.deepEqual(evaluateLiveness({ status: 'SUCCEEDED', confidence: 97, referenceImage: image }, 80), { approved: true, reason: 'LIVE' })
  assert.equal(evaluateLiveness({ status: 'SUCCEEDED', confidence: 60, referenceImage: image }, 80).reason, 'LOW_LIVENESS')
  assert.equal(evaluateLiveness({ status: 'SUCCEEDED', confidence: 99, referenceImage: null }, 80).reason, 'NO_REFERENCE_IMAGE')
  assert.equal(evaluateLiveness({ status: 'FAILED', confidence: 0, referenceImage: null }, 80).reason, 'LIVENESS_FAILED')
  assert.equal(evaluateLiveness({ status: 'EXPIRED', confidence: 0, referenceImage: null }, 80).reason, 'LIVENESS_EXPIRED')
  assert.equal(evaluateLiveness({ status: 'IN_PROGRESS', confidence: 0, referenceImage: null }, 80).reason, 'LIVENESS_INCOMPLETE')
})

test('HU19-2: CompareFaces aprueba solo desde el umbral configurado', () => {
  assert.equal(evaluateMatch(99.2, 95).approved, true)
  assert.equal(evaluateMatch(95, 95).approved, true)
  assert.equal(evaluateMatch(94.9, 95).approved, false)
  assert.equal(evaluateMatch(null, 95).approved, false)
})
