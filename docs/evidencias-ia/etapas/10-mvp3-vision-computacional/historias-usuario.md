# Historias de usuario — TechTrack MVP3

**Taller 3 · Visión computacional.** Tecnología: Amazon Rekognition (Face Liveness y CompareFaces), presentada en la Clase 10.

**Objetivo:** mejorar la seguridad y la trazabilidad de las tareas asignadas incorporando visión computacional, sin reemplazar las funcionalidades de los MVP anteriores.

Texto entregado por el equipo, sin cambios. La columna «Implementación» y las notas fueron agregadas durante el desarrollo.

## HU18 — Registro biométrico facial

**Como** técnico de soporte, **quiero** registrar mi rostro en TechTrack, mediante una autorización previa, **para** poder verificar mi identidad antes de iniciar las tareas que me asignen.

| # | Criterio de aceptación | Implementación |
|---|---|---|
| 1 | El técnico debe estar autenticado para registrar su rostro. | `requireAuth` y rol `TECHNICIAN` en `/api/biometrics/enrollment/*` |
| 2 | El sistema debe solicitar el código de un solo uso definido en HU20. | Campo «Código de registro»; el backend lo valida antes de crear la sesión |
| 3 | El técnico debe autorizar expresamente el tratamiento de sus datos biométricos. | Texto de autorización versionado + casilla; el backend exige `consent: true` y la versión vigente |
| 4 | El sistema debe verificar la presencia real del técnico mediante la cámara. | Face Liveness con confianza mínima `LIVENESS_MIN_CONFIDENCE` |
| 5 | La referencia facial debe quedar asociada a su cuenta y almacenarse de manera segura. | `BiometricProfile` (único por usuario), cifrado AES-256-GCM, `select: false` |
| 6 | El técnico debe poder solicitar la eliminación de su registro biométrico. | «Eliminar mi registro» → `DELETE /api/biometrics/me` |

**Prioridad:** Alta — Must Have.

## HU19 — Verificación facial para iniciar tareas

**Como** técnico de soporte, **quiero** verificar mi identidad mediante reconocimiento facial antes de comenzar una tarea asignada, **para** asegurar que soy la persona autorizada para realizar la intervención.

| # | Criterio de aceptación | Implementación |
|---|---|---|
| 1 | Al seleccionar «Iniciar tarea», el sistema debe solicitar la verificación facial. | Botón «Iniciar tarea» y selector de estado abren el diálogo de verificación |
| 2 | El sistema debe utilizar Amazon Rekognition Face Liveness para comprobar la presencia real y CompareFaces para verificar la coincidencia con el registro del técnico. | `completeTaskVerification`: liveness → descifrado → `CompareFaces` con `FACE_MATCH_THRESHOLD` |
| 3 | Si la verificación es satisfactoria, la tarea debe cambiar de `PENDING` a `IN_PROGRESS`. | Actualización atómica condicionada a `status: 'PENDING'` |
| 4 | Si la verificación falla, la tarea debe conservar su estado. | Respuesta 422 sin escritura en la tarea |
| 5 | El sistema debe informar los errores de cámara, conexión o reconocimiento y permitir reintentar la verificación. | `livenessErrors.ts` + mensajes del backend; botón «Reintentar verificación» |
| 6 | Debe existir un procedimiento alternativo seguro, con intervención administrativa, para los usuarios que no utilicen biometría. | «Inicio asistido» del administrador, con confirmación de identidad y motivo obligatorio |
| 7 | El backend debe impedir que se omita la verificación mediante una solicitud directa a la API. | `PATCH /status` responde 403 para `PENDING → IN_PROGRESS`; `sessionId` de un solo uso ligado a usuario y tarea |
| 8 | Se debe registrar de manera mínima el resultado de la autorización de inicio. | `TaskStartLog`: método, resultado, código de motivo, autorizador y nota; sin imágenes ni puntuaciones |

**Prioridad:** Alta — Must Have.

## HU20 — Código de un solo uso para el registro biométrico

**Como** administrador, **quiero** generar un código de un solo uso para autorizar el registro biométrico de un técnico, **para** evitar que personas no autorizadas vinculen un rostro a una cuenta de TechTrack.

| # | Criterio de aceptación | Implementación |
|---|---|---|
| 1 | El administrador debe poder generar un código vinculado a un técnico específico. | `POST /api/admin/technicians/:id/enrollment-code` |
| 2 | Cada código debe ser único, temporal y válido para un único registro. | Aleatorio criptográfico de 8 caracteres, `expiresAt` (30 min por defecto), `usedAt` |
| 3 | El técnico debe introducir el código antes de registrar su rostro. | La sesión de cámara solo se crea con un código válido |
| 4 | El código debe quedar invalidado una vez utilizado correctamente. | Se marca `usedAt` al completar el registro, de forma atómica |
| 5 | Los códigos vencidos o incorrectos deben ser rechazados. | Comparación HMAC en tiempo constante; filtro por vigencia |
| 6 | Se debe limitar el número de intentos para evitar ataques de fuerza bruta. | 5 intentos fallidos por código + cupo de 20 operaciones / 15 min por cuenta |
| 7 | El administrador debe poder emitir un nuevo código, invalidando el anterior. | Emitir revoca los códigos vigentes (`revokedReason: 'REISSUED'`) |
| 8 | Antes de emitir el código, el administrador debe comprobar la identidad del técnico por un medio independiente. | Medio de verificación obligatorio + confirmación expresa; queda registrado con el código |

**Prioridad:** Alta — Must Have.

## Notas de alcance

- HU19 se aplica a **todas** las tareas pendientes, también a las que crea el propio técnico, porque el modelo `Task` no distingue el origen y el criterio 7 exige que la API no tenga atajos. Es una decisión pendiente de validación humana (ver [validacion-hitl.md](validacion-hitl.md)).
- Las transiciones `IN_PROGRESS → COMPLETED` no cambian.
- El registro es exclusivo del rol `TECHNICIAN`. Un administrador que tenga tareas propias las inicia con el procedimiento asistido.
