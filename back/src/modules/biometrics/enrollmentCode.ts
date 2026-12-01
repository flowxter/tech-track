import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'

// Sin 0/O, 1/I/L para que el código se pueda dictar o copiar sin ambigüedad.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 8
export const MAX_FAILED_ATTEMPTS = 5

/** Código aleatorio criptográfico con formato XXXX-XXXX (31^8 ≈ 8,5·10^11 combinaciones). */
export function generateEnrollmentCode() {
  const characters = Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)])
  return `${characters.slice(0, 4).join('')}-${characters.slice(4).join('')}`
}

/** Admite minúsculas, espacios y guiones al escribir el código. */
export function normalizeEnrollmentCode(input: string) {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function hashEnrollmentCode(code: string, secret: string) {
  return createHmac('sha256', secret).update(normalizeEnrollmentCode(code)).digest('hex')
}

export function enrollmentCodeMatches(input: string, storedHash: string, secret: string) {
  const candidate = Buffer.from(hashEnrollmentCode(input, secret), 'hex')
  const stored = Buffer.from(storedHash, 'hex')
  return candidate.length === stored.length && timingSafeEqual(candidate, stored)
}

type CodeState = { expiresAt: Date; usedAt?: Date | null; revokedAt?: Date | null; failedAttempts: number }

export function isEnrollmentCodeActive(code: CodeState, now = new Date()) {
  return !code.usedAt && !code.revokedAt && code.expiresAt > now && code.failedAttempts < MAX_FAILED_ATTEMPTS
}
