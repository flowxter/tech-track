import { Router } from 'express'
import { z } from 'zod'
import { requireAdmin } from '../../middleware/requireAdmin'
import { requireAuth } from '../../middleware/requireAuth'
import { EquipmentModel } from '../../models/Equipment'
import { EvidenceModel } from '../../models/Evidence'
import { TaskModel } from '../../models/Task'
import { UserModel } from '../../models/User'
import { HttpError } from '../../utils/HttpError'
import { asyncHandler } from '../../utils/asyncHandler'
import { validateObjectId } from '../../middleware/validateObjectId'
import { withTaskEvidence } from '../tasks/taskEvidence'
import { BiometricProfileModel, EnrollmentCodeModel, identityCheckMethods, TaskStartLogModel } from '../../models/Biometric'
import { isBiometricConfigured, issueEnrollmentCode, startTaskByAdmin } from '../biometrics/biometricService'
import { MAX_FAILED_ATTEMPTS } from '../biometrics/enrollmentCode'

const router = Router()
const identityConfirmation = z.literal(true, { errorMap: () => ({ message: 'Confirma que verificaste la identidad del técnico por un medio independiente.' }) })
const enrollmentCodeSchema = z.object({
  identityCheckMethod: z.enum(identityCheckMethods, { errorMap: () => ({ message: 'Indica cómo verificaste la identidad del técnico.' }) }),
  identityConfirmed: identityConfirmation,
  note: z.string().trim().max(200).default(''),
})
const assistedStartSchema = z.object({
  identityConfirmed: identityConfirmation,
  reason: z.string().trim().min(10, 'Describe el motivo del inicio asistido (mínimo 10 caracteres).').max(300),
})
const assignmentSchema = z.object({
  title: z.string().trim().min(1, 'El título de la tarea es obligatorio.').max(120),
  description: z.string().trim().max(2000).default(''),
  technicianId: z.string().regex(/^[a-f\d]{24}$/i, 'Selecciona un técnico válido.'),
  equipmentId: z.string().regex(/^[a-f\d]{24}$/i, 'Selecciona un equipo válido.'),
})

router.use(requireAuth, requireAdmin)
router.param('id', validateObjectId)
router.param('taskId', validateObjectId)
router.param('evidenceId', validateObjectId)

router.get('/technicians', asyncHandler(async (_request, response) => {
  const technicians = await UserModel.find({ role: 'TECHNICIAN' }).select('name email role').sort({ name: 1 }).lean()
  const equipment = await EquipmentModel.find({ owner: { $in: technicians.map((technician) => technician._id) } })
    .select('owner assetTag name type brand model serialNumber createdAt')
    .sort({ assetTag: 1 })
    .lean()
  response.json({ technicians, equipment })
}))

router.get('/activities', asyncHandler(async (_request, response) => {
  const activities = await TaskModel.find()
    .populate('owner', 'name email')
    .populate('equipment', 'assetTag name type brand model serialNumber')
    .sort({ updatedAt: -1, createdAt: -1 })
    .lean()
  response.json({ activities: await withTaskEvidence(activities, true) })
}))

router.post('/tasks', asyncHandler(async (request, response) => {
  const input = assignmentSchema.safeParse(request.body)
  if (!input.success) throw new HttpError(400, input.error.issues[0]?.message ?? 'Revisa los datos de la asignación.')
  const technician = await UserModel.findOne({ _id: input.data.technicianId, role: 'TECHNICIAN' }).select('_id name')
  if (!technician) throw new HttpError(404, 'No se encontró el técnico seleccionado.')
  const equipment = await EquipmentModel.findOne({ _id: input.data.equipmentId, owner: technician._id }).select('_id')
  if (!equipment) throw new HttpError(400, 'Selecciona un equipo que pertenezca al técnico asignado.')

  const task = await TaskModel.create({
    owner: technician._id,
    equipment: equipment._id,
    title: input.data.title,
    description: input.data.description,
    problemReported: input.data.description,
    status: 'PENDING',
    statusHistory: [{ status: 'PENDING', changedAt: new Date() }],
  })
  await task.populate([
    { path: 'owner', select: 'name email' },
    { path: 'equipment', select: 'assetTag name type brand model serialNumber' },
  ])
  response.status(201).json({ message: `Tarea asignada a ${technician.name}.`, task })
}))

async function adminTaskDetail(taskId: string) {
  const task = await TaskModel.findById(taskId)
    .populate('owner', 'name email')
    .populate('equipment', 'assetTag name type brand model serialNumber')
    .lean()
  if (!task) throw new HttpError(404, 'No se encontró la tarea solicitada.')
  const startLog = await TaskStartLogModel.find({ task: task._id })
    .select('method outcome reason note authorizedBy createdAt')
    .populate('authorizedBy', 'name')
    .sort({ createdAt: -1 })
    .limit(20)
    .lean()
  return { ...(await withTaskEvidence([task], true))[0], startLog }
}

router.get('/tasks/:id', asyncHandler(async (request, response) => {
  response.json({ task: await adminTaskDetail(String(request.params.id)) })
}))

/** HU19-6: inicio asistido para quien no usa biometría, tras verificar su identidad por otro medio. */
router.post('/tasks/:id/start', asyncHandler(async (request, response) => {
  const input = assistedStartSchema.safeParse(request.body)
  if (!input.success) throw new HttpError(400, input.error.issues[0]?.message ?? 'Revisa los datos del inicio asistido.')
  const taskId = String(request.params.id)
  await startTaskByAdmin(taskId, request.authUser!.id, input.data.reason)
  response.json({ message: 'Inicio asistido registrado. La tarea está en progreso.', task: await adminTaskDetail(taskId) })
}))

/** Estado biométrico por técnico, sin exponer referencias faciales ni códigos. */
router.get('/biometrics', asyncHandler(async (_request, response) => {
  const technicians = await UserModel.find({ role: 'TECHNICIAN' }).select('name email').sort({ name: 1 }).lean()
  const ids = technicians.map(({ _id }) => _id)
  const [profiles, codes] = await Promise.all([
    BiometricProfileModel.find({ user: { $in: ids } }).select('user updatedAt').lean(),
    EnrollmentCodeModel.find({ technician: { $in: ids }, usedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } })
      .select('technician expiresAt failedAttempts').lean(),
  ])
  response.json({
    configured: isBiometricConfigured(),
    technicians: technicians.map((technician) => {
      const profile = profiles.find(({ user }) => String(user) === String(technician._id))
      const code = codes.find(({ technician: owner }) => String(owner) === String(technician._id))
      return {
        _id: technician._id,
        name: technician.name,
        email: technician.email,
        enrolledAt: profile?.updatedAt ?? null,
        activeCode: code ? { expiresAt: code.expiresAt, attemptsLeft: Math.max(0, MAX_FAILED_ATTEMPTS - code.failedAttempts) } : null,
      }
    }),
  })
}))

/** HU20: el código se muestra una sola vez; se guarda solo su hash. */
router.post('/technicians/:id/enrollment-code', asyncHandler(async (request, response) => {
  const input = enrollmentCodeSchema.safeParse(request.body)
  if (!input.success) throw new HttpError(400, input.error.issues[0]?.message ?? 'Revisa los datos del código.')
  const technician = await UserModel.findOne({ _id: request.params.id, role: 'TECHNICIAN' }).select('_id name')
  if (!technician) throw new HttpError(404, 'No se encontró el técnico seleccionado.')
  const issued = await issueEnrollmentCode(String(technician._id), request.authUser!.id, { method: input.data.identityCheckMethod, note: input.data.note })
  response.setHeader('Cache-Control', 'private, no-store')
  response.status(201).json({ message: `Código emitido para ${technician.name}. Cualquier código anterior quedó invalidado.`, ...issued })
}))

router.get('/tasks/:taskId/evidence/:evidenceId/content', asyncHandler(async (request, response) => {
  const task = await TaskModel.findById(request.params.taskId).select('_id owner')
  if (!task) throw new HttpError(404, 'No se encontró la tarea solicitada.')
  const evidence = await EvidenceModel.findOne({ task: task._id, owner: task.owner, _id: request.params.evidenceId }).select('+data')
  if (!evidence) throw new HttpError(404, 'No se encontró la evidencia solicitada.')
  response.setHeader('Cache-Control', 'private, no-store')
  response.setHeader('Content-Disposition', 'inline')
  response.type(evidence.mimeType).send(evidence.data)
}))

export default router
