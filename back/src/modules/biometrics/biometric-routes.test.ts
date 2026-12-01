import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, before, beforeEach, mock, test } from 'node:test'
import type { Server } from 'node:http'
import mongoose from 'mongoose'
import { sign } from 'jsonwebtoken'

// Sin dotenv ni AWS: la base de datos y Rekognition se sustituyen en cada prueba.
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/unused-biometric-tests'
process.env.JWT_SECRET = 'isolated-biometric-fixture-secret-0001'
for (const name of ['REKOGNITION_ACCESS_KEY_ID', 'REKOGNITION_SECRET_ACCESS_KEY', 'BIOMETRIC_ENCRYPTION_KEY', 'ASSEMBLYAI_API_KEY', 'ELEVENLABS_API_KEY']) delete process.env[name]
mongoose.set('bufferCommands', false)

/* eslint-disable @typescript-eslint/no-require-imports */
const { UserModel } = require('../../models/User') as typeof import('../../models/User')
const { EvidenceModel } = require('../../models/Evidence') as typeof import('../../models/Evidence')
const { TaskModel } = require('../../models/Task') as typeof import('../../models/Task')
const models = require('../../models/Biometric') as typeof import('../../models/Biometric')
const { biometricRuntime, CONSENT_VERSION } = require('./biometricService') as typeof import('./biometricService')
const { encryptBiometric } = require('./biometricCrypto') as typeof import('./biometricCrypto')
const { hashEnrollmentCode } = require('./enrollmentCode') as typeof import('./enrollmentCode')
const { BiometricProfileModel, EnrollmentCodeModel, LivenessSessionModel, TaskStartLogModel } = models

const technician = '111111111111111111111111'
const admin = '222222222222222222222222'
const taskId = '333333333333333333333333'
const sessionId = '0b6f1c3e-6a1d-4c47-9d0e-2c8f4a1b7e55'
const technicianToken = sign({ tokenVersion: 0 }, process.env.JWT_SECRET!, { subject: technician })
const adminToken = sign({ tokenVersion: 0 }, process.env.JWT_SECRET!, { subject: admin })
const key = randomBytes(32)
const registeredFace = Buffer.from('rostro-registrado')
const capturedFace = Buffer.from('rostro-capturado')
let server: Server
let base: string

function query(value: unknown) {
  const chain = { select: (_?: unknown) => chain, populate: (..._args: unknown[]) => chain, sort: (_?: unknown) => chain,
    limit: (_?: unknown) => chain, lean: async () => value,
    then: (resolve: (result: unknown) => unknown, reject?: (error: unknown) => unknown) => Promise.resolve(value).then(resolve, reject) }
  return chain
}
function stub(target: object, method: string, implementation: (...args: any[]) => unknown) {
  return mock.method(target as Record<string, (...args: any[]) => unknown>, method, implementation)
}
async function call(path: string, method = 'GET', body?: object, auth: string | null = technicianToken) {
  const response = await fetch(`${base}${path}`, { method,
    headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}), 'Content-Type': 'application/json' },
    body: body && method !== 'GET' ? JSON.stringify(body) : undefined })
  return { status: response.status, payload: await response.json() as Record<string, any> }
}

/** Rekognition simulado: cada prueba ajusta el resultado de liveness y la similitud. */
const face = {
  region: 'us-east-1',
  liveness: { status: 'SUCCEEDED', confidence: 98, referenceImage: capturedFace as Buffer | null },
  similarity: 99 as number | null,
  compared: [] as Buffer[][],
  async createLivenessSession() { return sessionId },
  async getLivenessResult() { return this.liveness },
  async compareFaces(registered: Buffer, captured: Buffer) { this.compared.push([registered, captured]); return this.similarity },
  async issueStreamingCredentials() { return { accessKeyId: 'AK', secretAccessKey: 'SK', sessionToken: 'ST', expiration: '2030-01-01T00:00:00.000Z' } },
}

before(async () => {
  const app = (require('../../app') as typeof import('../../app')).default
  server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  base = `http://127.0.0.1:${address.port}/api`
})
beforeEach(() => {
  mock.restoreAll()
  biometricRuntime.face = face
  biometricRuntime.key = key
  Object.assign(face, { liveness: { status: 'SUCCEEDED', confidence: 98, referenceImage: capturedFace }, similarity: 99, compared: [] })
  stub(mongoose, 'connect', async () => mongoose)
  stub(EvidenceModel, 'find', () => query([]))
  stub(UserModel, 'findById', (id) => query({ _id: id, id, name: 'Fixture', email: 'fixture@example.invalid', role: id === technician ? 'TECHNICIAN' : 'ADMIN', tokenVersion: 0 }))
})
after(async () => {
  mock.restoreAll()
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
})

test('HU19-7: PATCH /status no permite pasar de PENDING a IN_PROGRESS sin verificación', async () => {
  const save = mock.fn()
  stub(TaskModel, 'findOne', () => query({ _id: taskId, status: 'PENDING', statusHistory: [], save }))
  const result = await call(`/tasks/${taskId}/status`, 'PATCH', { status: 'IN_PROGRESS' })
  assert.equal(result.status, 403)
  assert.match(result.payload.message, /verificar tu identidad/)
  assert.equal(save.mock.callCount(), 0)
})

test('HU18-1/HU19: las rutas biométricas exigen sesión; las administrativas exigen rol ADMIN', async () => {
  for (const [path, method] of [['/biometrics/me', 'GET'], ['/biometrics/enrollment/session', 'POST'], ['/biometrics/me', 'DELETE'], [`/tasks/${taskId}/start`, 'POST']]) {
    assert.equal((await call(path, method, {}, null)).status, 401, path)
  }
  for (const [path, method] of [['/admin/biometrics', 'GET'], [`/admin/technicians/${technician}/enrollment-code`, 'POST'], [`/admin/tasks/${taskId}/start`, 'POST']]) {
    assert.equal((await call(path, method, {})).status, 403, path)
  }
  assert.equal((await call('/biometrics/enrollment/session', 'POST', { code: 'ABCD-EFGH', consent: true, consentVersion: CONSENT_VERSION }, adminToken)).status, 403)
})

test('Sin AWS configurado, la verificación responde 503 y no inicia la tarea', async () => {
  biometricRuntime.face = null
  const update = stub(TaskModel, 'findOneAndUpdate', () => { throw new Error('No debe cambiar la tarea') })
  const result = await call(`/tasks/${taskId}/start/session`, 'POST')
  assert.equal(result.status, 503)
  assert.match(result.payload.message, /inicio asistido/)
  assert.equal(update.mock.callCount(), 0)
})

test('HU18-3: sin autorización expresa no se valida el código ni se abre la cámara', async () => {
  const codes = stub(EnrollmentCodeModel, 'findOneAndUpdate', () => { throw new Error('No debe consultar el código') })
  const result = await call('/biometrics/enrollment/session', 'POST', { code: 'ABCD-EFGH', consent: false, consentVersion: CONSENT_VERSION })
  assert.equal(result.status, 400)
  assert.match(result.payload.message, /autorizar el tratamiento/)
  assert.equal(codes.mock.callCount(), 0)
})

test('HU20-5/6: un código incorrecto consume un intento y el último intento lo revoca', async () => {
  const stored = hashEnrollmentCode('ABCD-EFGH', process.env.JWT_SECRET!)
  let attempts = 3
  stub(EnrollmentCodeModel, 'findOneAndUpdate', (filter, update) => {
    assert.equal(String(filter.technician), technician)
    assert.deepEqual(update, { $inc: { failedAttempts: 1 } })
    attempts++
    return query({ _id: 'code', codeHash: stored, failedAttempts: attempts })
  })
  const revoke = stub(EnrollmentCodeModel, 'updateOne', async () => ({}))
  const body = { code: 'ZZZZ-ZZZZ', consent: true, consentVersion: CONSENT_VERSION }
  const first = await call('/biometrics/enrollment/session', 'POST', body)
  assert.equal(first.status, 400)
  assert.match(first.payload.message, /queda 1 intento/)
  const last = await call('/biometrics/enrollment/session', 'POST', body)
  assert.match(last.payload.message, /Se agotaron los intentos/)
  assert.equal(revoke.mock.calls.at(-1)?.arguments[1].$set.revokedReason, 'TOO_MANY_ATTEMPTS')
})

test('HU18/HU20-4: código correcto + liveness válido guardan la referencia cifrada y consumen el código', async () => {
  const stored = hashEnrollmentCode('ABCD-EFGH', process.env.JWT_SECRET!)
  stub(EnrollmentCodeModel, 'findOneAndUpdate', (filter, update) => update.$inc
    ? query({ _id: 'c0de00000000000000000000', codeHash: stored, failedAttempts: 1 })
    : query({ _id: 'c0de00000000000000000000', ...filter, ...update.$set }))
  stub(EnrollmentCodeModel, 'updateOne', async () => ({}))
  const created = stub(LivenessSessionModel, 'create', async (doc) => doc)
  const started = await call('/biometrics/enrollment/session', 'POST', { code: 'abcd efgh', consent: true, consentVersion: CONSENT_VERSION })
  assert.equal(started.status, 201)
  assert.equal(started.payload.sessionId, sessionId)
  assert.equal(started.payload.credentials.sessionToken, 'ST')
  assert.equal(created.mock.calls[0].arguments[0].purpose, 'ENROLLMENT')

  stub(LivenessSessionModel, 'findOneAndUpdate', (filter) => {
    assert.equal(filter.consumedAt, null)
    return query({ sessionId, enrollmentCode: 'c0de00000000000000000000', consentVersion: CONSENT_VERSION, consentAt: new Date() })
  })
  const saved = stub(BiometricProfileModel, 'findOneAndUpdate', (_filter, update) => query({ updatedAt: new Date(), consentAt: update.$set.consentAt }))
  const completed = await call('/biometrics/enrollment/complete', 'POST', { sessionId })
  assert.equal(completed.status, 201)
  const reference = saved.mock.calls[0].arguments[1].$set.reference
  assert.equal(reference.data.equals(capturedFace), false, 'La referencia no debe guardarse en claro')
})

test('HU18-4: si falla la prueba de presencia no se guarda el rostro y el código sigue vigente', async () => {
  face.liveness = { status: 'SUCCEEDED', confidence: 40, referenceImage: capturedFace }
  stub(LivenessSessionModel, 'findOneAndUpdate', () => query({ sessionId, enrollmentCode: 'c0de00000000000000000000' }))
  const consume = stub(EnrollmentCodeModel, 'findOneAndUpdate', () => { throw new Error('No debe consumir el código') })
  const saved = stub(BiometricProfileModel, 'findOneAndUpdate', () => { throw new Error('No debe guardar el rostro') })
  const result = await call('/biometrics/enrollment/complete', 'POST', { sessionId })
  assert.equal(result.status, 422)
  assert.equal(consume.mock.callCount() + saved.mock.callCount(), 0)
})

function stubVerificationFixtures() {
  stub(TaskModel, 'findOne', () => query({ _id: taskId, status: 'PENDING' }))
  stub(LivenessSessionModel, 'findOneAndUpdate', (filter) => {
    assert.equal(String(filter.task), taskId)
    assert.equal(filter.purpose, 'TASK_START')
    return query({ sessionId })
  })
  stub(BiometricProfileModel, 'findOne', () => query({ reference: encryptBiometric(registeredFace, key) }))
  return {
    logs: stub(TaskStartLogModel, 'create', async (doc) => doc),
    transition: stub(TaskModel, 'findOneAndUpdate', (filter) => { assert.equal(filter.status, 'PENDING'); return query({ _id: taskId, status: 'IN_PROGRESS' }) }),
  }
}

test('HU19-2/3/8: liveness + CompareFaces aprobados pasan la tarea a IN_PROGRESS y lo registran', async () => {
  const { logs, transition } = stubVerificationFixtures()
  stub(TaskModel, 'findOne', (filter) => query({ _id: taskId, owner: filter.owner, status: transition.mock.callCount() ? 'IN_PROGRESS' : 'PENDING', equipment: null, evidence: [] }))
  const result = await call(`/tasks/${taskId}/start`, 'POST', { sessionId })
  assert.equal(result.status, 200, JSON.stringify(result.payload))
  assert.equal(transition.mock.callCount(), 1)
  assert.deepEqual(face.compared[0], [registeredFace, capturedFace])
  const log = logs.mock.calls[0].arguments[0]
  assert.deepEqual({ method: log.method, outcome: log.outcome, reason: log.reason }, { method: 'FACE', outcome: 'APPROVED', reason: 'MATCH' })
  assert.equal(JSON.stringify(log).includes('rostro'), false, 'El registro no debe contener datos biométricos')
})

test('HU19-4/8: si el rostro no coincide la tarea conserva su estado y se registra el rechazo', async () => {
  face.similarity = 70
  const { logs, transition } = stubVerificationFixtures()
  const result = await call(`/tasks/${taskId}/start`, 'POST', { sessionId })
  assert.equal(result.status, 422)
  assert.match(result.payload.message, /no coincide.*sigue pendiente/)
  assert.equal(transition.mock.callCount(), 0)
  assert.equal(logs.mock.calls[0].arguments[0].outcome, 'REJECTED')
})

test('HU19-7: un sessionId ya usado, ajeno o de otra tarea no inicia la tarea', async () => {
  stub(TaskModel, 'findOne', () => query({ _id: taskId, status: 'PENDING' }))
  stub(LivenessSessionModel, 'findOneAndUpdate', () => query(null))
  const transition = stub(TaskModel, 'findOneAndUpdate', () => { throw new Error('No debe cambiar la tarea') })
  const result = await call(`/tasks/${taskId}/start`, 'POST', { sessionId })
  assert.equal(result.status, 400)
  assert.equal(transition.mock.callCount(), 0)
})

test('HU19-6: el inicio asistido exige confirmación de identidad y motivo, y queda registrado', async () => {
  assert.equal((await call(`/admin/tasks/${taskId}/start`, 'POST', { reason: 'Técnico sin biometría' }, adminToken)).status, 400)
  stub(TaskModel, 'findById', () => query({ _id: taskId, owner: technician, status: 'PENDING', equipment: null, evidence: [] }))
  stub(TaskModel, 'findOneAndUpdate', () => query({ _id: taskId, status: 'IN_PROGRESS' }))
  stub(TaskStartLogModel, 'find', () => query([]))
  const logs = stub(TaskStartLogModel, 'create', async (doc) => doc)
  const result = await call(`/admin/tasks/${taskId}/start`, 'POST', { identityConfirmed: true, reason: 'Verificado con cédula en sitio' }, adminToken)
  assert.equal(result.status, 200, JSON.stringify(result.payload))
  const log = logs.mock.calls[0].arguments[0]
  assert.deepEqual({ method: log.method, authorizedBy: log.authorizedBy, technician: log.technician }, { method: 'ADMIN', authorizedBy: admin, technician })
})

test('HU20-1/7/8: emitir un código exige verificar la identidad, revoca los anteriores y solo guarda el hash', async () => {
  assert.equal((await call(`/admin/technicians/${technician}/enrollment-code`, 'POST', { identityCheckMethod: 'IN_PERSON_ID' }, adminToken)).status, 400)
  stub(UserModel, 'findOne', () => query({ _id: technician, name: 'Fixture' }))
  const revoked = stub(EnrollmentCodeModel, 'updateMany', async () => ({}))
  const created = stub(EnrollmentCodeModel, 'create', async (doc) => doc)
  const result = await call(`/admin/technicians/${technician}/enrollment-code`, 'POST', { identityCheckMethod: 'IN_PERSON_ID', identityConfirmed: true }, adminToken)
  assert.equal(result.status, 201)
  assert.match(result.payload.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  assert.equal(revoked.mock.calls[0].arguments[1].$set.revokedReason, 'REISSUED')
  const doc = created.mock.calls[0].arguments[0]
  assert.equal(doc.codeHash, hashEnrollmentCode(result.payload.code, process.env.JWT_SECRET!))
  assert.equal(JSON.stringify(doc).includes(result.payload.code), false)
})

test('HU18-6: el técnico puede eliminar su registro biométrico', async () => {
  const removed = stub(BiometricProfileModel, 'deleteOne', async (filter) => { assert.equal(filter.user, technician); return { deletedCount: 1 } })
  stub(LivenessSessionModel, 'deleteMany', async () => ({}))
  const result = await call('/biometrics/me', 'DELETE')
  assert.equal(result.status, 200)
  assert.equal(removed.mock.callCount(), 1)
})
