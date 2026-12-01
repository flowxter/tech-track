import { useEffect, useState, type FormEvent } from 'react'
import { Copy, KeyRound, ScanFace } from 'lucide-react'
import type { createApi } from '../api'
import type { AdminBiometricTechnician, IdentityCheckMethod } from '../types'

type AdminBiometricsProps = {
  api: ReturnType<typeof createApi>
  token: string
  onNotice: (message: string) => void
}

const identityCheckLabels: Record<IdentityCheckMethod, string> = {
  IN_PERSON_ID: 'Documento de identidad presentado en persona',
  VIDEO_CALL_ID: 'Videollamada mostrando el documento de identidad',
  HR_RECORD: 'Confirmación con el registro de talento humano',
}

/** HU20: estado biométrico por técnico y emisión de códigos de un solo uso. */
export function AdminBiometrics({ api, token, onNotice }: AdminBiometricsProps) {
  const [technicians, setTechnicians] = useState<AdminBiometricTechnician[]>([])
  const [configured, setConfigured] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [issuingFor, setIssuingFor] = useState<AdminBiometricTechnician | null>(null)
  const [issued, setIssued] = useState<{ name: string; code: string; expiresAt: string } | null>(null)

  const [version, setVersion] = useState(0)

  useEffect(() => {
    let active = true
    api.getAdminBiometrics(token)
      .then((result) => {
        if (!active) return
        setTechnicians(result.technicians)
        setConfigured(result.configured)
        setLoadError('')
      })
      .catch((reason: unknown) => { if (active) setLoadError(reason instanceof Error ? reason.message : 'No se pudo consultar el estado biométrico.') })
    return () => { active = false }
  }, [api, token, version])

  return <section className="admin-assignment">
    <div className="panel-heading"><div><h2>Registro biométrico</h2><p>Emite un código de un solo uso después de verificar la identidad del técnico por un medio independiente.</p></div><ScanFace size={18} /></div>
    <div className="admin-assignment-form">
      {!configured && <p className="form-warning">Amazon Rekognition no está configurado en el servidor: los técnicos no podrán registrarse ni verificarse hasta configurarlo.</p>}
      {loadError && <p className="form-warning">{loadError}</p>}
      {issued && <div className="issued-code" role="status">
        <span>Código para <strong>{issued.name}</strong> (vence el {formatTime(issued.expiresAt)}). Entrégalo en persona o por un canal privado; no se volverá a mostrar.</span>
        <code>{issued.code}</code>
        <button type="button" className="secondary-button" onClick={() => void navigator.clipboard?.writeText(issued.code).then(() => onNotice('Código copiado.'))}><Copy size={14} /> Copiar</button>
      </div>}
      {technicians.length ? <ul className="biometric-list">{technicians.map((technician) => <li key={technician._id}>
        <div><strong>{technician.name}</strong><small>{technician.email}</small></div>
        <span className={`history-status ${technician.enrolledAt ? 'status-completed' : 'status-pending'}`}>{technician.enrolledAt ? 'Rostro registrado' : 'Sin registro'}</span>
        <small>{technician.activeCode ? `Código vigente hasta ${formatTime(technician.activeCode.expiresAt)} · ${technician.activeCode.attemptsLeft} intentos` : 'Sin código vigente'}</small>
        <button type="button" className="admin-review-button" onClick={() => { setIssued(null); setIssuingFor(technician) }}><KeyRound size={14} /> {technician.activeCode ? 'Emitir nuevo código' : 'Emitir código'}</button>
      </li>)}</ul> : !loadError && <p className="assignment-hint">No hay técnicos registrados.</p>}
      {issuingFor && <IssueCodeForm
        technician={issuingFor}
        onCancel={() => setIssuingFor(null)}
        onSubmit={async (data) => {
          try {
            const result = await api.issueEnrollmentCode(token, issuingFor._id, data)
            setIssued({ name: issuingFor.name, code: result.code, expiresAt: result.expiresAt })
            setIssuingFor(null)
            onNotice(result.message)
            setVersion((current) => current + 1)
          } catch (reason) {
            onNotice(reason instanceof Error ? reason.message : 'No se pudo emitir el código.')
          }
        }}
      />}
    </div>
  </section>
}

type IssueCodeData = { identityCheckMethod: IdentityCheckMethod; identityConfirmed: boolean; note: string }

/** HU20-8: el administrador declara cómo comprobó la identidad antes de emitir el código. */
function IssueCodeForm({ technician, onSubmit, onCancel }: { technician: AdminBiometricTechnician; onSubmit: (data: IssueCodeData) => Promise<void>; onCancel: () => void }) {
  const [method, setMethod] = useState<IdentityCheckMethod | ''>('')
  const [confirmed, setConfirmed] = useState(false)
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!method) return
    setSending(true)
    await onSubmit({ identityCheckMethod: method, identityConfirmed: confirmed, note: note.trim() })
    setSending(false)
  }

  return <form className="issue-code-form" onSubmit={(event) => void submit(event)} aria-label={`Emitir código para ${technician.name}`}>
    <strong>Emitir código para {technician.name}</strong>
    <label>¿Cómo verificaste su identidad?<select required value={method} onChange={(event) => setMethod(event.target.value as IdentityCheckMethod)}><option value="" disabled>Selecciona el medio</option>{Object.entries(identityCheckLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    <label>Observación (opcional)<input value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} placeholder="Ej. Cédula verificada en la sede norte" /></label>
    <label className="consent-check"><input type="checkbox" required checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> Confirmo que verifiqué la identidad de {technician.name} por un medio independiente a TechTrack.</label>
    {technician.activeCode && <p className="form-warning">El código vigente quedará invalidado.</p>}
    <div className="dialog-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancelar</button><button type="submit" className="primary-button" disabled={sending || !method || !confirmed}><KeyRound size={15} /> Emitir código</button></div>
  </form>
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}
