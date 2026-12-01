import { useState, type FormEvent } from 'react'
import { Play, ShieldAlert } from 'lucide-react'
import type { createApi } from '../api'
import type { AdminActivity, Task } from '../types'
import { FaceCheck } from './FaceCheck'

type Api = ReturnType<typeof createApi>

/** HU19: el técnico verifica su identidad; solo el backend cambia la tarea a IN_PROGRESS. */
export function TaskStartVerification({ api, token, task, onStarted }: { api: Api; token: string; task: Task; onStarted: (task: Task, message: string) => void }) {
  return <div className="detail-content task-start">
    <div className="form-intro"><span className="dialog-icon"><Play size={18} /></span><div><strong>{task.title}</strong><span>Para iniciar la tarea, verifica tu identidad con la cámara. Si la verificación falla, la tarea sigue pendiente.</span></div></div>
    <ul className="task-start-tips">
      <li>Ubícate en un lugar bien iluminado, sin gorra ni gafas oscuras.</li>
      <li>Sigue las indicaciones del óvalo; la pantalla mostrará luces de colores.</li>
    </ul>
    <FaceCheck
      startLabel="Verificar identidad e iniciar"
      checkingText="Comparando con tu registro..."
      begin={() => api.startTaskVerification(token, task._id)}
      finish={async (sessionId) => {
        const result = await api.completeTaskStart(token, task._id, sessionId)
        onStarted(result.task, result.message)
      }}
    />
    <p className="task-start-alternative"><ShieldAlert size={14} /> ¿No usas biometría o la verificación no funciona? Pide al administrador el inicio asistido de esta tarea.</p>
  </div>
}

/** HU19-6: procedimiento alternativo con intervención administrativa y motivo obligatorio. */
export function AssistedStartForm({ api, token, task, onStarted, onCancel }: { api: Api; token: string; task: AdminActivity; onStarted: (task: AdminActivity, message: string) => void; onCancel: () => void }) {
  const [confirmed, setConfirmed] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSending(true)
    try {
      const result = await api.adminStartTask(token, task._id, { identityConfirmed: confirmed, reason: reason.trim() })
      onStarted(result.task, result.message)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo registrar el inicio asistido.')
      setSending(false)
    }
  }

  return <form className="dialog-form" onSubmit={(event) => void submit(event)}>
    <div className="form-intro"><span className="dialog-icon"><ShieldAlert size={18} /></span><div><strong>{task.title}</strong><span>Técnico: {task.owner.name}. La tarea pasará a «En progreso» sin verificación facial y quedará registrado que la autorizaste.</span></div></div>
    <label className="consent-check"><input type="checkbox" required checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> Verifiqué la identidad de {task.owner.name} por un medio independiente (documento, videollamada o en persona).</label>
    <label>Motivo del inicio asistido<textarea required rows={3} minLength={10} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ej. El técnico no autorizó el uso de biometría; se verificó su cédula en sitio." /></label>
    {error && <p className="face-check-error" role="alert">{error}</p>}
    <div className="dialog-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancelar</button><button type="submit" className="primary-button" disabled={sending || !confirmed || reason.trim().length < 10}><Play size={15} /> Autorizar inicio</button></div>
  </form>
}
