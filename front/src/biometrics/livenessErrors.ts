/** HU19-5: errores de cámara, conexión o reconocimiento en lenguaje claro. */
const messages: Record<string, string> = {
  CAMERA_ACCESS_ERROR: 'No se pudo acceder a la cámara. Concede el permiso en el navegador y vuelve a intentarlo.',
  DEFAULT_CAMERA_NOT_FOUND_ERROR: 'No se encontró una cámara. Conecta una y vuelve a intentarlo.',
  CAMERA_FRAMERATE_ERROR: 'La cámara no cumple el mínimo de 15 cuadros por segundo. Prueba con otra cámara.',
  CONNECTION_TIMEOUT: 'Se perdió la conexión con el servicio de verificación. Revisa tu internet y vuelve a intentarlo.',
  SERVER_ERROR: 'El servicio de verificación tuvo un problema temporal. Vuelve a intentarlo.',
  TIMEOUT: 'Se agotó el tiempo: tu rostro no encajó en el óvalo. Vuelve a intentarlo.',
  FRESHNESS_TIMEOUT: 'La verificación tardó demasiado. Vuelve a intentarlo sin moverte.',
  FACE_DISTANCE_ERROR: 'Te acercaste antes de tiempo. Quédate quieto mientras se conecta.',
  MULTIPLE_FACES_ERROR: 'Se detectó más de un rostro. Asegúrate de estar solo frente a la cámara.',
  MOBILE_LANDSCAPE_ERROR: 'Gira el teléfono a posición vertical y vuelve a intentarlo.',
  RUNTIME_ERROR: 'La verificación falló en el navegador. Recarga la página y vuelve a intentarlo.',
}

export function livenessErrorMessage(state: string | undefined) {
  return (state && messages[state]) || 'No se pudo completar la verificación facial. Vuelve a intentarlo.'
}
