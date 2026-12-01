import { useEffect, useState } from 'react'
import { KeyRound, ShieldCheck, Trash2 } from 'lucide-react'
import type { createApi } from '../api'
import type { BiometricStatus } from '../types'
import { FaceCheck } from './FaceCheck'

type BiometricPanelProps = {
  api: ReturnType<typeof createApi>
  token: string
  onNotice: (message: string) => void
}

/** HU18: registro voluntario con código de un solo uso (HU20), autorización expresa y prueba de vida. */
export function BiometricPanel({ api, token, onNotice }: BiometricPanelProps) {
  const [status, setStatus] = useState<BiometricStatus | null>(null)
  const [loadError, setLoadError] = useState('')
  const [code, setCode] = useState('')
  const [consent, setConsent] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    let active = true
    api.getBiometricStatus(token)
      .then((result) => { if (active) setStatus(result) })
      .catch((reason: unknown) => { if (active) setLoadError(reason instanceof Error ? reason.message : 'No se pudo consultar tu registro biométrico.') })
    return () => { active = false }
  }, [api, token])

  async function refresh() {
    setStatus(await api.getBiometricStatus(token))
  }

  async function handleDelete() {
    if (!window.confirm('¿Eliminar tu registro biométrico? Para iniciar tareas necesitarás un nuevo código o el inicio asistido del administrador.')) return
    setDeleting(true)
    try {
      onNotice((await api.deleteBiometrics(token)).message)
      await refresh()
    } catch (reason) {
      onNotice(reason instanceof Error ? reason.message : 'No se pudo eliminar el registro biométrico.')
    } finally {
      setDeleting(false)
    }
  }

  if (loadError) return <div className="inline-alert"><span>{loadError}</span></div>
  if (!status) return <div className="empty-state"><span className="loader" /> Consultando tu registro...</div>

  return <section className="biometric-panel">
    {!status.configured && <p className="form-warning">La verificación facial no está habilitada en el servidor. Para iniciar tareas, solicita el inicio asistido al administrador.</p>}

    {status.enrolled ? <div className="biometric-card">
      <span className="dialog-icon"><ShieldCheck size={18} /></span>
      <div className="biometric-card-copy">
        <strong>Tu rostro está registrado</strong>
        <span>Registrado el {formatDateTime(status.enrolledAt)} · Autorización otorgada el {formatDateTime(status.consentAt)}.</span>
        <span>Se te pedirá verificar tu identidad cada vez que inicies una tarea.</span>
      </div>
      <button type="button" className="secondary-button danger-button" disabled={deleting} onClick={() => void handleDelete()}><Trash2 size={15} /> Eliminar mi registro</button>
    </div> : <div className="biometric-enroll">
      <div className="form-intro"><span className="dialog-icon"><KeyRound size={18} /></span><div><strong>Registrar mi rostro</strong><span>Pide al administrador tu código de registro. Él verificará tu identidad antes de entregártelo.</span></div></div>
      <label>Código de registro<input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} maxLength={20} autoComplete="one-time-code" placeholder="XXXX-XXXX" disabled={!status.configured} /></label>
      <div className="consent-box" aria-label="Autorización de tratamiento de datos biométricos">
        <strong>Autorización para el tratamiento de datos biométricos</strong>
        <p>Autorizo a TechTrack a capturar una imagen de mi rostro y a procesarla con Amazon Rekognition (AWS) con la única finalidad de verificar mi identidad antes de iniciar las tareas que me asignen.</p>
        <ul>
          <li>El registro es voluntario. Si no lo hago, puedo iniciar mis tareas con el procedimiento asistido por un administrador.</li>
          <li>La imagen de referencia se guarda cifrada, asociada solo a mi cuenta, y no se comparte con otros usuarios.</li>
          <li>Del resultado de cada verificación solo se guarda si fue aprobada o rechazada, sin imágenes.</li>
          <li>Puedo eliminar mi registro en cualquier momento desde esta pantalla.</li>
        </ul>
        <label className="consent-check"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={!status.configured} /> He leído y autorizo de forma expresa el tratamiento de mis datos biométricos.</label>
      </div>
      <FaceCheck
        startLabel="Validar código y abrir la cámara"
        checkingText="Guardando tu registro..."
        disabled={!status.configured || !consent || code.replace(/[^A-Z0-9]/g, '').length < 8}
        begin={() => api.startEnrollment(token, { code, consent, consentVersion: status.consentVersion })}
        finish={async (sessionId) => {
          onNotice((await api.completeEnrollment(token, sessionId)).message)
          setCode('')
          setConsent(false)
          await refresh()
        }}
      />
    </div>}
  </section>
}

function formatDateTime(value: string | null) {
  return value ? new Intl.DateTimeFormat('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value)) : '—'
}
