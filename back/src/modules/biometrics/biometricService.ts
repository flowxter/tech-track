import { env } from '../../config/env'
import { connectDatabase } from '../../config/database'
import { BiometricProfileModel, EnrollmentCodeModel, LivenessSessionModel, TaskStartLogModel } from '../../models/Biometric'
import { TaskModel } from '../../models/Task'
import { HttpError } from '../../utils/HttpError'
import { decryptBiometric, encryptBiometric } from './biometricCrypto'
import { enrollmentCodeMatches, generateEnrollmentCode, hashEnrollmentCode, MAX_FAILED_ATTEMPTS } from './enrollmentCode'
import { createRekognitionFaceService, type FaceService } from './rekognitionClient'
import { evaluateLiveness, evaluateMatch, rejectionMessages, type Decision } from './verificationDecision'

/** Versión del texto de autorización que el técnico acepta en el frontend (HU18-3). */
export const CONSENT_VERSION = '2026-12-v1'
// Rekognition cierra la sesión a los 3 minutos; el registro local dura un poco más para recibir el resultado.
const SESSION_RECORD_TTL_MS = 10 * 60 * 1000

/** Mutable para que las pruebas sustituyan AWS sin credenciales reales. */
export const biometricRuntime: { face: FaceService | null; key: Buffer | null } = {
  face: env.REKOGNITION_ACCESS_KEY_ID && env.REKOGNITION_SECRET_ACCESS_KEY
    ? createRekognitionFaceService({
      region: env.REKOGNITION_REGION,
      accessKeyId: env.REKOGNITION_ACCESS_KEY_ID,
      secretAccessKey: env.REKOGNITION_SECRET_ACCESS_KEY,
      livenessRoleArn: env.REKOGNITION_LIVENESS_ROLE_ARN,
    })
    : null,
  key: env.BIOMETRIC_ENCRYPTION_KEY ? Buffer.from(env.BIOMETRIC_ENCRYPTION_KEY, 'base64') : null,
}

export function isBiometricConfigured() {
  return Boolean(biometricRuntime.face && biometricRuntime.key)
}

function requireRuntime() {
  const { face, key } = biometricRuntime
  if (!face || !key) throw new HttpError(503, 'La verificación facial no está configurada en el servidor. Solicita el inicio asistido al administrador.')
  return { face, key }
}

// ---------- Sesiones de Face Liveness ----------

type SessionBinding = { purpose: 'ENROLLMENT' | 'TASK_START'; task?: string; enrollmentCode?: string; consentAt?: Date }

async function openLivenessSession(userId: string, binding: SessionBinding) {
  const { face } = requireRuntime()
  const [sessionId, credentials] = await Promise.all([face.createLivenessSession(), face.issueStreamingCredentials(userId)])
  await LivenessSessionModel.create({
    sessionId,
    user: userId,
    purpose: binding.purpose,
    task: binding.task ?? null,
    enrollmentCode: binding.enrollmentCode ?? null,
    consentVersion: binding.consentAt ? CONSENT_VERSION : null,
    consentAt: binding.consentAt ?? null,
    expiresAt: new Date(Date.now() + SESSION_RECORD_TTL_MS),
  })
  return { sessionId, region: face.region, credentials }
}

/** Un sessionId solo vale una vez, para quien lo pidió y para el propósito con que se creó. */
async function claimLivenessSession(sessionId: string, userId: string, purpose: SessionBinding['purpose'], taskId?: string) {
  const session = await LivenessSessionModel.findOneAndUpdate(
    { sessionId, user: userId, purpose, ...(taskId ? { task: taskId } : {}), consumedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { consumedAt: new Date() } },
    { new: true },
  )
  if (!session) throw new HttpError(400, 'La sesión de verificación no es válida o ya se utilizó. Inicia una nueva verificación.')
  return session
}

// ---------- HU20: códigos de un solo uso ----------

export async function issueEnrollmentCode(technicianId: string, adminId: string, identityCheck: { method: string; note: string }) {
  const now = new Date()
  // HU20-7: emitir un código nuevo invalida los anteriores que sigan vigentes.
  await EnrollmentCodeModel.updateMany(
    { technician: technicianId, usedAt: null, revokedAt: null },
    { $set: { revokedAt: now, revokedReason: 'REISSUED' } },
  )
  const code = generateEnrollmentCode()
  const record = await EnrollmentCodeModel.create({
    technician: technicianId,
    issuedBy: adminId,
    codeHash: hashEnrollmentCode(code, env.JWT_SECRET),
    identityCheck,
    expiresAt: new Date(now.getTime() + env.ENROLLMENT_CODE_TTL_MINUTES * 60 * 1000),
  })
  return { code, expiresAt: record.expiresAt }
}

/** HU20-5/6: cada intento se reserva de forma atómica antes de comparar, así no se supera el máximo en paralelo. */
async function redeemEnrollmentCode(technicianId: string, input: string) {
  const active = { technician: technicianId, usedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } }
  const reserved = await EnrollmentCodeModel.findOneAndUpdate(
    { ...active, failedAttempts: { $lt: MAX_FAILED_ATTEMPTS } },
    { $inc: { failedAttempts: 1 } },
    { new: true, sort: { createdAt: -1 } },
  ).select('+codeHash')
  if (!reserved) throw new HttpError(400, 'No tienes un código de registro vigente. Solicita uno nuevo al administrador.')

  if (enrollmentCodeMatches(input, reserved.codeHash, env.JWT_SECRET)) {
    await EnrollmentCodeModel.updateOne({ _id: reserved._id }, { $inc: { failedAttempts: -1 } })
    return reserved
  }
  const remaining = MAX_FAILED_ATTEMPTS - reserved.failedAttempts
  if (remaining <= 0) {
    await EnrollmentCodeModel.updateOne({ _id: reserved._id, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: 'TOO_MANY_ATTEMPTS' } })
    throw new HttpError(400, 'Código incorrecto. Se agotaron los intentos: solicita un nuevo código al administrador.')
  }
  throw new HttpError(400, `Código incorrecto. Te ${remaining === 1 ? 'queda 1 intento' : `quedan ${remaining} intentos`}.`)
}

// ---------- HU18: registro biométrico ----------

export async function startEnrollment(userId: string, code: string) {
  requireRuntime()
  const redeemed = await redeemEnrollmentCode(userId, code)
  return openLivenessSession(userId, { purpose: 'ENROLLMENT', enrollmentCode: String(redeemed._id), consentAt: new Date() })
}

export async function completeEnrollment(userId: string, sessionId: string) {
  const { face, key } = requireRuntime()
  const session = await claimLivenessSession(sessionId, userId, 'ENROLLMENT')
  const liveness = await face.getLivenessResult(sessionId)
  const decision = evaluateLiveness(liveness, env.LIVENESS_MIN_CONFIDENCE)
  // Si falla la prueba de vida el código sigue vigente para reintentar.
  if (!decision.approved) throw new HttpError(422, rejectionMessages[decision.reason])

  // HU20-4: el código se consume solo cuando el registro se completa.
  const code = await EnrollmentCodeModel.findOneAndUpdate(
    { _id: session.enrollmentCode, technician: userId, usedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
  )
  if (!code) throw new HttpError(409, 'El código de registro venció o fue reemplazado. Solicita uno nuevo al administrador.')

  const profile = await BiometricProfileModel.findOneAndUpdate(
    { user: userId },
    {
      $set: {
        reference: encryptBiometric(liveness.referenceImage!, key),
        consentVersion: session.consentVersion ?? CONSENT_VERSION,
        consentAt: session.consentAt ?? new Date(),
        enrollmentCode: code._id,
      },
    },
    { upsert: true, new: true },
  )
  return { enrolledAt: profile.updatedAt, consentAt: profile.consentAt }
}

export async function getBiometricStatus(userId: string) {
  const profile = await BiometricProfileModel.findOne({ user: userId }).select('updatedAt consentAt consentVersion').lean()
  return {
    configured: isBiometricConfigured(),
    enrolled: Boolean(profile),
    enrolledAt: profile?.updatedAt ?? null,
    consentAt: profile?.consentAt ?? null,
    consentVersion: CONSENT_VERSION,
  }
}

/** HU18-6: borrado definitivo de la referencia; las sesiones abiertas quedan inservibles. */
export async function deleteBiometricProfile(userId: string) {
  const { deletedCount } = await BiometricProfileModel.deleteOne({ user: userId })
  await LivenessSessionModel.deleteMany({ user: userId, consumedAt: null })
  return deletedCount > 0
}

// ---------- HU19: inicio de tareas ----------

async function pendingTaskOf(taskId: string, ownerId: string) {
  const task = await TaskModel.findOne({ _id: taskId, owner: ownerId }).select('_id status')
  if (!task) throw new HttpError(404, 'No se encontró la tarea solicitada.')
  if (task.status !== 'PENDING') throw new HttpError(409, 'Solo se pueden iniciar tareas pendientes.')
  return task
}

export async function startTaskVerification(taskId: string, userId: string) {
  requireRuntime()
  await pendingTaskOf(taskId, userId)
  if (!await BiometricProfileModel.exists({ user: userId })) {
    throw new HttpError(409, 'No tienes registro biométrico. Regístralo en «Verificación facial» o solicita al administrador el inicio asistido.')
  }
  return openLivenessSession(userId, { purpose: 'TASK_START', task: taskId })
}

/** Cambia PENDING → IN_PROGRESS de forma atómica, para que dos solicitudes no inicien la tarea dos veces. */
async function moveToInProgress(taskId: string, ownerId: string) {
  const updated = await TaskModel.findOneAndUpdate(
    { _id: taskId, owner: ownerId, status: 'PENDING' },
    { $set: { status: 'IN_PROGRESS' }, $push: { statusHistory: { status: 'IN_PROGRESS', changedAt: new Date() } } },
    { new: true },
  )
  if (!updated) throw new HttpError(409, 'La tarea ya no está pendiente.')
  return updated
}

async function logStart(entry: { task: string; technician: string; method: 'FACE' | 'ADMIN'; decision: Decision; authorizedBy?: string; note?: string }) {
  await TaskStartLogModel.create({
    task: entry.task,
    technician: entry.technician,
    method: entry.method,
    outcome: entry.decision.approved ? 'APPROVED' : 'REJECTED',
    reason: entry.decision.reason,
    authorizedBy: entry.authorizedBy ?? null,
    note: entry.note ?? '',
  })
}

export async function completeTaskVerification(taskId: string, userId: string, sessionId: string) {
  const { face, key } = requireRuntime()
  await pendingTaskOf(taskId, userId)
  await claimLivenessSession(sessionId, userId, 'TASK_START', taskId)

  const reject = async (decision: Decision & { approved: false }) => {
    await logStart({ task: taskId, technician: userId, method: 'FACE', decision })
    throw new HttpError(422, `${rejectionMessages[decision.reason]} La tarea sigue pendiente.`)
  }

  const liveness = await face.getLivenessResult(sessionId)
  const livenessDecision = evaluateLiveness(liveness, env.LIVENESS_MIN_CONFIDENCE)
  if (!livenessDecision.approved) return reject(livenessDecision)

  const profile = await BiometricProfileModel.findOne({ user: userId }).select('+reference')
  if (!profile) throw new HttpError(409, 'Tu registro biométrico ya no existe. Regístralo de nuevo o solicita el inicio asistido.')
  let registered: Buffer
  try {
    registered = decryptBiometric(profile.reference, key)
  } catch {
    console.error('No se pudo descifrar una referencia biométrica: revisa BIOMETRIC_ENCRYPTION_KEY.')
    throw new HttpError(409, 'Tu registro biométrico no se puede leer. Solicita un nuevo código de registro al administrador.')
  }

  const matchDecision = evaluateMatch(await face.compareFaces(registered, liveness.referenceImage!), env.FACE_MATCH_THRESHOLD)
  if (!matchDecision.approved) return reject(matchDecision)

  const task = await moveToInProgress(taskId, userId)
  await logStart({ task: taskId, technician: userId, method: 'FACE', decision: matchDecision })
  return task
}

/** HU19-6: procedimiento alternativo; el administrador asume la verificación de identidad y deja el motivo. */
export async function startTaskByAdmin(taskId: string, adminId: string, note: string) {
  await connectDatabase()
  const task = await TaskModel.findById(taskId).select('_id owner status')
  if (!task) throw new HttpError(404, 'No se encontró la tarea solicitada.')
  if (task.status !== 'PENDING') throw new HttpError(409, 'Solo se pueden iniciar tareas pendientes.')
  const updated = await moveToInProgress(taskId, String(task.owner))
  await logStart({ task: taskId, technician: String(task.owner), method: 'ADMIN', decision: { approved: true, reason: 'ADMIN_OVERRIDE' }, authorizedBy: adminId, note })
  return updated
}
