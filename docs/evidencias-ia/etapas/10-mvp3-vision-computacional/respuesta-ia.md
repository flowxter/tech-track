# Respuesta de la IA — Implementación del MVP3

Resumen de lo que hizo Claude Code a partir del [prompt](prompt.md). El detalle por criterio está en [trazabilidad.md](trazabilidad.md); las decisiones que requieren validación humana, en [validacion-hitl.md](validacion-hitl.md).

## Proceso seguido

1. **Análisis del código existente.** Se revisaron el backend (Express 5, Mongoose, módulos por carpeta, servicios externos opcionales con 503 como en el módulo de voz), el frontend (React 19, `TechTrackApp.tsx`), las pruebas y el despliegue en Vercel. Se ejecutó la suite base del backend antes de modificar nada.
2. **Verificación de dependencias.** Se comprobó en npm que `@aws-amplify/ui-react-liveness@3.7.0` admite React 19 y expone `FaceLivenessDetectorCore` con un `credentialProvider` propio, lo que evita configurar Cognito o Amplify Auth.
3. **Diseño** siguiendo los patrones del proyecto (sección siguiente).
4. **Implementación** del backend, el frontend y la documentación.
5. **Verificación:** compilación de ambos proyectos, lint, 52 pruebas del backend, 21 escenarios de navegador y revisión visual con capturas.

## Decisiones de diseño

| Decisión | Motivo |
|---|---|
| El navegador recibe credenciales STS de 15 minutos limitadas a `StartFaceLivenessSession` | Face Liveness transmite el video desde el navegador; así no se exponen las claves y no hace falta configurar Cognito |
| La referencia facial se guarda en MongoDB, cifrada con AES-256-GCM | Cumple con el «almacenamiento privado» sin agregar un bucket S3; la clave vive fuera de la base de datos |
| Sin `OutputConfig` y con `AuditImagesLimit: 0` | AWS devuelve la imagen de referencia en memoria y no deja copias en S3 |
| Variables `REKOGNITION_*` en lugar de `AWS_*` | Vercel reserva los nombres `AWS_*` |
| Biometría opcional: sin variables responde 503 | Mismo patrón que la voz; la aplicación sigue funcionando con el inicio asistido |
| El código se guarda como HMAC-SHA256 y cada intento se reserva de forma atómica | Una base de datos filtrada no revela códigos y las solicitudes en paralelo no superan el límite de intentos |
| El código solo se consume al completar el registro | Si falla la prueba de vida (luz, cámara), el técnico puede reintentar sin pedir otro código |
| El `sessionId` queda ligado al usuario, al propósito y a la tarea, y se consume una vez | Impide reutilizar una verificación aprobada o usarla para otra tarea (HU19-7) |
| `PATCH /status` rechaza `PENDING → IN_PROGRESS` con 403 | Única vía para iniciar: verificación facial o inicio asistido |
| El registro de inicio guarda códigos de motivo, sin puntuaciones ni imágenes | Registro mínimo (HU19-8) y minimización de datos sensibles |
| El componente de AWS se carga bajo demanda y con estilos en `@layer` | Pesa ~300 KB comprimido por TensorFlow, y sus reglas globales no deben alterar la interfaz de TechTrack |

## Archivos

**Backend**

| Archivo | Responsabilidad |
|---|---|
| `back/src/models/Biometric.ts` | `BiometricProfile`, `EnrollmentCode`, `LivenessSession` (con TTL) y `TaskStartLog` |
| `back/src/modules/biometrics/rekognitionClient.ts` | Cliente de Rekognition y STS; traduce los errores de AWS a 502 sin filtrar detalles |
| `back/src/modules/biometrics/biometricService.ts` | Flujos de registro, verificación, inicio asistido y emisión de códigos |
| `back/src/modules/biometrics/biometricCrypto.ts` | Cifrado y descifrado AES-256-GCM |
| `back/src/modules/biometrics/enrollmentCode.ts` | Generación, normalización y comparación de códigos |
| `back/src/modules/biometrics/verificationDecision.ts` | Reglas de aprobación (puras, sin AWS) y mensajes |
| `back/src/modules/biometrics/biometrics.routes.ts` | Rutas del técnico y cupo de uso |
| `back/src/modules/tasks/task.routes.ts` | Bloqueo en `PATCH /status` y rutas `/start/session` y `/start` |
| `back/src/modules/admin/admin.routes.ts` | Estado biométrico, emisión de códigos, inicio asistido y registro en el detalle |
| `back/src/config/env.ts`, `back/.env.example` | Variables nuevas, todas opcionales |

**Frontend**

| Archivo | Responsabilidad |
|---|---|
| `front/src/biometrics/LivenessCapture.tsx` | Envoltorio de `FaceLivenessDetectorCore` en español (carga diferida) |
| `front/src/biometrics/FaceCheck.tsx` | Flujo común preparar → cámara → decisión, con reintento |
| `front/src/biometrics/BiometricPanel.tsx` | Vista «Verificación facial» del técnico |
| `front/src/biometrics/TaskStartDialogs.tsx` | Verificación para iniciar la tarea e inicio asistido |
| `front/src/biometrics/AdminBiometrics.tsx` | Estado por técnico y emisión de códigos |
| `front/src/biometrics/livenessErrors.ts` | Mensajes de error de cámara y conexión |
| `front/src/TechTrackApp.tsx`, `api.ts`, `types.ts`, `TechTrackApp.css` | Integración, contratos y estilos |

**Pruebas:** `back/src/modules/biometrics/biometric-units.test.ts`, `back/src/modules/biometrics/biometric-routes.test.ts`, tres escenarios nuevos en `front/tests/regression.mjs` y ajustes mínimos en `back/src/regression.test.ts`.

## Lo que no se pudo verificar

No hubo credenciales de AWS, así que **no se ejecutó ninguna llamada real a Rekognition ni a STS**, ni se probó la cámara con el componente de AWS. Las pruebas sustituyen AWS con un servicio simulado que respeta el mismo contrato. Antes de dar por aceptado el MVP falta la prueba de extremo a extremo de la sección 3 de [validacion-hitl.md](validacion-hitl.md).
