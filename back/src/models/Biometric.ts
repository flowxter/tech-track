import { model, Schema } from 'mongoose'

/** HU18: referencia facial cifrada; nunca se devuelve en consultas normales. */
const biometricProfileSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  reference: {
    type: new Schema({
      iv: { type: Buffer, required: true },
      tag: { type: Buffer, required: true },
      data: { type: Buffer, required: true },
    }, { _id: false }),
    required: true,
    select: false,
  },
  consentVersion: { type: String, required: true },
  consentAt: { type: Date, required: true },
  enrollmentCode: { type: Schema.Types.ObjectId, ref: 'EnrollmentCode', required: true },
}, { timestamps: true })

export const BiometricProfileModel = model('BiometricProfile', biometricProfileSchema)

export const identityCheckMethods = ['IN_PERSON_ID', 'VIDEO_CALL_ID', 'HR_RECORD'] as const

/** HU20: solo se guarda el hash del código; el valor en claro se muestra una vez al administrador. */
const enrollmentCodeSchema = new Schema({
  technician: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  issuedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  codeHash: { type: String, required: true, select: false },
  identityCheck: {
    method: { type: String, enum: identityCheckMethods, required: true },
    note: { type: String, default: '', trim: true, maxlength: 200 },
  },
  expiresAt: { type: Date, required: true },
  failedAttempts: { type: Number, default: 0, required: true },
  usedAt: { type: Date, default: null },
  revokedAt: { type: Date, default: null },
  revokedReason: { type: String, enum: ['REISSUED', 'TOO_MANY_ATTEMPTS', null], default: null },
}, { timestamps: true })

enrollmentCodeSchema.index({ technician: 1, createdAt: -1 })

export const EnrollmentCodeModel = model('EnrollmentCode', enrollmentCodeSchema)

export const livenessPurposes = ['ENROLLMENT', 'TASK_START'] as const

/** Sesión de Face Liveness creada por el backend: liga el sessionId a la persona, al propósito y a la tarea. */
const livenessSessionSchema = new Schema({
  sessionId: { type: String, required: true, unique: true },
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  purpose: { type: String, enum: livenessPurposes, required: true },
  task: { type: Schema.Types.ObjectId, ref: 'Task', default: null },
  enrollmentCode: { type: Schema.Types.ObjectId, ref: 'EnrollmentCode', default: null },
  consentVersion: { type: String, default: null },
  consentAt: { type: Date, default: null },
  consumedAt: { type: Date, default: null },
  expiresAt: { type: Date, required: true },
})

// Mongo borra los registros vencidos; solo sirven para impedir la reutilización.
livenessSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const LivenessSessionModel = model('LivenessSession', livenessSessionSchema)

export const taskStartMethods = ['FACE', 'ADMIN'] as const
export const taskStartOutcomes = ['APPROVED', 'REJECTED'] as const

/** HU19-8: registro mínimo del resultado; sin imágenes ni puntuaciones biométricas. */
const taskStartLogSchema = new Schema({
  task: { type: Schema.Types.ObjectId, ref: 'Task', required: true, index: true },
  technician: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  method: { type: String, enum: taskStartMethods, required: true },
  outcome: { type: String, enum: taskStartOutcomes, required: true },
  reason: { type: String, required: true, maxlength: 60 },
  authorizedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  note: { type: String, default: '', trim: true, maxlength: 300 },
}, { timestamps: { createdAt: true, updatedAt: false } })

export const TaskStartLogModel = model('TaskStartLog', taskStartLogSchema)
