import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

export type EncryptedBlob = { iv: Buffer; tag: Buffer; data: Buffer }

/** AES-256-GCM: confidencialidad e integridad de la referencia facial en reposo. */
export function encryptBiometric(plain: Buffer, key: Buffer): EncryptedBlob {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(plain), cipher.final()])
  return { iv, tag: cipher.getAuthTag(), data }
}

/** Falla si el contenido o la etiqueta fueron alterados, o si la clave no corresponde. */
export function decryptBiometric({ iv, tag, data }: EncryptedBlob, key: Buffer): Buffer {
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()])
}
