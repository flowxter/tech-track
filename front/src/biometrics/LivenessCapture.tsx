import { useMemo } from 'react'
import { FaceLivenessDetectorCore, type AwsCredentialProvider } from '@aws-amplify/ui-react-liveness'
import { ThemeProvider } from '@aws-amplify/ui-react'
// Versión en @layer: las reglas globales de Amplify (body, input, button) no pisan los estilos de TechTrack.
import '@aws-amplify/ui-react/styles.layer.css'
import type { LivenessStart } from '../types'
import { livenessErrorMessage } from './livenessErrors'

type LivenessCaptureProps = {
  session: LivenessStart
  onAnalysisComplete: () => void
  onError: (message: string) => void
  onCancel: () => void
}

// Textos del componente de AWS en español; los que no se definen quedan en inglés.
const displayText = {
  startScreenBeginCheckText: 'Comenzar verificación',
  hintCenterFaceText: 'Centra tu rostro',
  hintCenterFaceInstructionText: 'Antes de empezar, centra tu rostro en el óvalo.',
  hintFaceOffCenterText: 'Tu rostro no está centrado',
  hintMoveFaceFrontOfCameraText: 'Ubica tu rostro frente a la cámara',
  hintTooManyFacesText: 'Asegúrate de que solo haya un rostro frente a la cámara',
  hintFaceDetectedText: 'Rostro detectado',
  hintCanNotIdentifyText: 'Ubica tu rostro frente a la cámara',
  hintTooCloseText: 'Aléjate un poco',
  hintTooFarText: 'Acércate un poco',
  hintConnectingText: 'Conectando...',
  hintVerifyingText: 'Verificando...',
  hintCheckCompleteText: 'Verificación completa',
  hintIlluminationTooBrightText: 'Busca un lugar con menos luz',
  hintIlluminationTooDarkText: 'Busca un lugar con más luz',
  hintIlluminationNormalText: 'Iluminación adecuada',
  hintHoldFaceForFreshnessText: 'Quédate quieto',
  hintMatchIndicatorText: '50% completado. Sigue acercándote.',
  photosensitivityWarningHeadingText: 'Advertencia de fotosensibilidad',
  photosensitivityWarningBodyText: 'La verificación muestra luces de colores. Ten cuidado si eres fotosensible.',
  photosensitivityWarningInfoText: 'Algunas personas pueden sufrir convulsiones al ver luces de colores.',
  photosensitivityWarningLabelText: 'Más información',
  goodFitCaptionText: 'Buen encuadre',
  goodFitAltText: 'Rostro que llena el óvalo',
  tooFarCaptionText: 'Demasiado lejos',
  tooFarAltText: 'Rostro lejos del óvalo',
  cameraMinSpecificationsHeadingText: 'La cámara no cumple los requisitos mínimos',
  cameraMinSpecificationsMessageText: 'Se necesita una cámara de al menos 320×240 a 15 cuadros por segundo.',
  cameraNotFoundHeadingText: 'No se pudo acceder a la cámara',
  cameraNotFoundMessageText: 'Revisa que la cámara esté conectada y que el navegador tenga permiso para usarla.',
  retryCameraPermissionsText: 'Reintentar',
  waitingCameraPermissionText: 'Esperando el permiso de la cámara...',
  a11yVideoLabelText: 'Cámara para la verificación facial',
  recordingIndicatorText: 'Grabando',
  cancelLivenessCheckText: 'Cancelar verificación',
  errorLabelText: 'Error',
  connectionTimeoutHeaderText: 'Tiempo de conexión agotado',
  connectionTimeoutMessageText: 'La conexión tardó demasiado.',
  timeoutHeaderText: 'Tiempo agotado',
  timeoutMessageText: 'El rostro no encajó en el óvalo a tiempo.',
  faceDistanceHeaderText: 'Movimiento hacia adelante detectado',
  faceDistanceMessageText: 'No te acerques mientras se conecta.',
  multipleFacesHeaderText: 'Varios rostros detectados',
  multipleFacesMessageText: 'Asegúrate de que solo haya un rostro frente a la cámara.',
  clientHeaderText: 'Error del cliente',
  clientMessageText: 'La verificación falló por un problema del navegador.',
  serverHeaderText: 'Problema del servidor',
  serverMessageText: 'No se pudo completar la verificación por un problema temporal.',
  landscapeHeaderText: 'Orientación horizontal no admitida',
  landscapeMessageText: 'Gira el dispositivo a posición vertical.',
  portraitMessageText: 'Mantén el dispositivo en vertical durante la verificación.',
  tryAgainText: 'Reintentar',
}

/** Envoltorio del componente oficial de AWS; se carga bajo demanda porque incluye TensorFlow. */
export default function LivenessCapture({ session, onAnalysisComplete, onError, onCancel }: LivenessCaptureProps) {
  // Credenciales temporales emitidas por el backend, limitadas a StartFaceLivenessSession.
  // Se memoriza por sesión: un objeto nuevo en cada render del padre podría reiniciar la verificación.
  const config = useMemo(() => {
    const credentialProvider: AwsCredentialProvider = async () => ({
      accessKeyId: session.credentials.accessKeyId,
      secretAccessKey: session.credentials.secretAccessKey,
      sessionToken: session.credentials.sessionToken,
      expiration: new Date(session.credentials.expiration),
    })
    return { credentialProvider }
  }, [session])

  return <ThemeProvider>
    <div className="liveness-frame">
      <FaceLivenessDetectorCore
        sessionId={session.sessionId}
        region={session.region}
        config={config}
        displayText={displayText}
        onAnalysisComplete={async () => onAnalysisComplete()}
        onUserCancel={onCancel}
        onError={(error) => onError(livenessErrorMessage(error.state))}
      />
    </div>
  </ThemeProvider>
}
