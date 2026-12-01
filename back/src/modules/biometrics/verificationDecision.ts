export type LivenessResult = { status: string; confidence: number; referenceImage: Buffer | null }

export type Decision =
  | { approved: true; reason: 'MATCH' | 'LIVE' | 'ADMIN_OVERRIDE' }
  | { approved: false; reason: RejectionReason }

export type RejectionReason = 'LIVENESS_INCOMPLETE' | 'LIVENESS_EXPIRED' | 'LIVENESS_FAILED' | 'LOW_LIVENESS' | 'NO_REFERENCE_IMAGE' | 'NO_MATCH'

export const rejectionMessages: Record<RejectionReason, string> = {
  LIVENESS_INCOMPLETE: 'La verificación no terminó. Vuelve a intentarlo.',
  LIVENESS_EXPIRED: 'La verificación venció antes de completarse. Vuelve a intentarlo.',
  LIVENESS_FAILED: 'No se pudo completar la prueba de presencia. Revisa la iluminación y vuelve a intentarlo.',
  LOW_LIVENESS: 'No fue posible confirmar que hay una persona real frente a la cámara. Vuelve a intentarlo.',
  NO_REFERENCE_IMAGE: 'No se obtuvo una imagen válida del rostro. Vuelve a intentarlo.',
  NO_MATCH: 'El rostro no coincide con el registro biométrico de tu cuenta.',
}

/** Paso 1 (HU18-4 y HU19-2): la sesión debe terminar bien y superar el umbral de presencia real. */
export function evaluateLiveness(result: LivenessResult, minConfidence: number): Decision {
  if (result.status === 'EXPIRED') return { approved: false, reason: 'LIVENESS_EXPIRED' }
  if (result.status === 'FAILED') return { approved: false, reason: 'LIVENESS_FAILED' }
  if (result.status !== 'SUCCEEDED') return { approved: false, reason: 'LIVENESS_INCOMPLETE' }
  if (result.confidence < minConfidence) return { approved: false, reason: 'LOW_LIVENESS' }
  if (!result.referenceImage?.length) return { approved: false, reason: 'NO_REFERENCE_IMAGE' }
  return { approved: true, reason: 'LIVE' }
}

/** Paso 2 (HU19-2): CompareFaces debe devolver una coincidencia por encima del umbral. */
export function evaluateMatch(similarity: number | null, threshold: number): Decision {
  return similarity !== null && similarity >= threshold
    ? { approved: true, reason: 'MATCH' }
    : { approved: false, reason: 'NO_MATCH' }
}
