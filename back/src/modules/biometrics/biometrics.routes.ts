import { Router, type RequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { requireAuth } from '../../middleware/requireAuth'
import { HttpError } from '../../utils/HttpError'
import { asyncHandler } from '../../utils/asyncHandler'
import { CONSENT_VERSION, completeEnrollment, deleteBiometricProfile, getBiometricStatus, startEnrollment } from './biometricService'

const router = Router()

/** Cada sesión de Face Liveness tiene costo en AWS y cada intento de código cuenta contra la fuerza bruta. */
export const biometricLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (request) => request.authUser!.id,
  message: { message: 'Alcanzaste el límite de verificaciones faciales. Intenta de nuevo en unos minutos.' },
})

const startSchema = z.object({
  code: z.string().trim().min(4, 'Ingresa el código que te entregó el administrador.').max(20),
  consent: z.literal(true, { errorMap: () => ({ message: 'Debes autorizar el tratamiento de tus datos biométricos para continuar.' }) }),
  consentVersion: z.string(),
})
const sessionSchema = z.object({ sessionId: z.string().uuid('La sesión de verificación no es válida.') })

const requireTechnician: RequestHandler = (request, _response, next) => {
  if (request.authUser?.role !== 'TECHNICIAN') {
    next(new HttpError(403, 'El registro biométrico está disponible solo para técnicos.'))
    return
  }
  next()
}

router.use(requireAuth)
router.use((_request, response, next) => {
  response.setHeader('Cache-Control', 'private, no-store')
  next()
})

router.get('/me', asyncHandler(async (request, response) => {
  response.json(await getBiometricStatus(request.authUser!.id))
}))

/** HU18 pasos 1-3: código de un solo uso + autorización expresa, y luego la cámara. */
router.post('/enrollment/session', requireTechnician, biometricLimiter, asyncHandler(async (request, response) => {
  const input = startSchema.safeParse(request.body)
  if (!input.success) throw new HttpError(400, input.error.issues[0]?.message ?? 'Revisa los datos del registro.')
  if (input.data.consentVersion !== CONSENT_VERSION) throw new HttpError(409, 'El texto de autorización cambió. Recarga la página y vuelve a leerlo.')
  response.status(201).json(await startEnrollment(request.authUser!.id, input.data.code))
}))

router.post('/enrollment/complete', requireTechnician, asyncHandler(async (request, response) => {
  const input = sessionSchema.safeParse(request.body)
  if (!input.success) throw new HttpError(400, input.error.issues[0]?.message ?? 'La sesión de verificación no es válida.')
  const result = await completeEnrollment(request.authUser!.id, input.data.sessionId)
  response.status(201).json({ message: 'Tu rostro quedó registrado. Ya puedes verificar tu identidad al iniciar tareas.', ...result })
}))

router.delete('/me', asyncHandler(async (request, response) => {
  const deleted = await deleteBiometricProfile(request.authUser!.id)
  response.json({ message: deleted ? 'Tu registro biométrico fue eliminado.' : 'No tenías un registro biométrico guardado.' })
}))

export default router
