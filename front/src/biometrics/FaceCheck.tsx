import { lazy, Suspense, useRef, useState } from 'react'
import { RotateCcw, ScanFace } from 'lucide-react'
import type { LivenessStart } from '../types'

const LivenessCapture = lazy(() => import('./LivenessCapture'))

type Phase =
  | { name: 'idle' }
  | { name: 'starting' }
  | { name: 'camera'; session: LivenessStart }
  | { name: 'checking' }
  | { name: 'error'; message: string }

type FaceCheckProps = {
  /** Pide al backend la sesión de Face Liveness (y valida código, consentimiento o tarea). */
  begin: () => Promise<LivenessStart>
  /** Envía el sessionId al backend para que decida; si lanza, se muestra el error y se ofrece reintentar. */
  finish: (sessionId: string) => Promise<void>
  startLabel: string
  disabled?: boolean
  checkingText: string
}

/** Flujo común de registro y verificación: preparar → cámara → decisión del backend, con reintento (HU19-5). */
export function FaceCheck({ begin, finish, startLabel, disabled = false, checkingText }: FaceCheckProps) {
  const [phase, setPhase] = useState<Phase>({ name: 'idle' })
  const finishing = useRef(false)

  async function start() {
    setPhase({ name: 'starting' })
    try {
      setPhase({ name: 'camera', session: await begin() })
    } catch (reason) {
      setPhase({ name: 'error', message: reason instanceof Error ? reason.message : 'No se pudo preparar la verificación.' })
    }
  }

  async function analysisComplete(sessionId: string) {
    if (finishing.current) return
    finishing.current = true
    setPhase({ name: 'checking' })
    try {
      await finish(sessionId)
      setPhase({ name: 'idle' })
    } catch (reason) {
      setPhase({ name: 'error', message: reason instanceof Error ? reason.message : 'No se pudo completar la verificación.' })
    } finally {
      finishing.current = false
    }
  }

  if (phase.name === 'camera') {
    return <Suspense fallback={<p className="face-check-status" role="status"><span className="loader" /> Cargando la cámara...</p>}>
      <LivenessCapture
        session={phase.session}
        onAnalysisComplete={() => void analysisComplete(phase.session.sessionId)}
        onError={(message) => setPhase({ name: 'error', message })}
        onCancel={() => setPhase({ name: 'idle' })}
      />
    </Suspense>
  }
  if (phase.name === 'starting' || phase.name === 'checking') {
    return <p className="face-check-status" role="status"><span className="loader" /> {phase.name === 'starting' ? 'Preparando la verificación...' : checkingText}</p>
  }
  return <div className="face-check">
    {phase.name === 'error' && <p className="face-check-error" role="alert">{phase.message}</p>}
    <button type="button" className="primary-button" disabled={disabled} onClick={() => void start()}>
      {phase.name === 'error' ? <><RotateCcw size={15} /> Reintentar verificación</> : <><ScanFace size={15} /> {startLabel}</>}
    </button>
  </div>
}
