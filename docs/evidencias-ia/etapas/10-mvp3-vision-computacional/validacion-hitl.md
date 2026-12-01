# Validación humana (HITL) — MVP3

**Estado: pendiente.** Ninguna decisión de este documento ha sido aprobada todavía por el equipo. La IA propuso valores por defecto para poder implementar; el equipo debe confirmarlos o cambiarlos y registrar aquí quién decidió y cuándo.

## 1. Decisiones tomadas por la IA que requieren aprobación

| # | Tema | Valor implementado | Alternativas | Dónde se cambia | Decisión del equipo |
|---|---|---|---|---|---|
| D1 | Alcance de HU19 | La verificación se exige para iniciar **cualquier** tarea pendiente, también las creadas por el propio técnico | Exigirla solo en tareas asignadas por un administrador (requiere guardar el origen de la tarea) | `task.routes.ts`, `biometricService.ts` | _Pendiente_ |
| D2 | Umbral de similitud | `FACE_MATCH_THRESHOLD=95` | 90 (menos rechazos de la persona correcta) · 99 (recomendación de AWS para casos de alto riesgo) | Variable de entorno | _Pendiente_ |
| D3 | Umbral de presencia real | `LIVENESS_MIN_CONFIDENCE=80` | 70 · 90 | Variable de entorno | _Pendiente_ |
| D4 | Vigencia del código | 30 minutos | 15 min · 24 h | `ENROLLMENT_CODE_TTL_MINUTES` | _Pendiente_ |
| D5 | Intentos por código | 5 intentos fallidos | 3 · 10 | `MAX_FAILED_ATTEMPTS` en `enrollmentCode.ts` | _Pendiente_ |
| D6 | Medios de verificación de identidad (HU20-8) | Documento en persona · videollamada con documento · registro de talento humano | Otros medios que defina el equipo | `identityCheckMethods` en `Biometric.ts` | _Pendiente_ |
| D7 | Almacenamiento | MongoDB con cifrado AES-256-GCM | Bucket S3 privado con SSE-KMS | `biometricService.ts` | _Pendiente_ |
| D8 | Conservación de `TaskStartLog` | Indefinida | Borrar o anonimizar tras N meses | Índice TTL en `Biometric.ts` | _Pendiente_ |
| D9 | Administradores con tareas propias | No se registran; inician con el procedimiento asistido | Permitir el registro a administradores | `biometrics.routes.ts` | _Pendiente_ |

## 2. Texto de autorización (HU18-3)

El texto se muestra en `front/src/biometrics/BiometricPanel.tsx` y su versión es `CONSENT_VERSION = '2026-12-v1'` en `biometricService.ts`. Los datos biométricos son **datos sensibles** según la Ley 1581 de 2012 (Colombia) y su decreto reglamentario 1377 de 2013, que exigen autorización previa, expresa e informada, y que se indique su carácter facultativo.

Revisar con el docente o con el área responsable de datos personales que el texto:

- [ ] Identifique al responsable del tratamiento y un canal de contacto.
- [ ] Indique la finalidad: verificar la identidad antes de iniciar tareas.
- [ ] Indique que la autorización es facultativa (incluido) y que existe una alternativa sin biometría (incluido).
- [ ] Mencione la transferencia a un proveedor en el exterior (AWS, EE. UU.).
- [ ] Indique los derechos del titular y cómo ejercerlos, incluida la eliminación (incluido).

Si el texto cambia, hay que incrementar `CONSENT_VERSION`: el backend rechaza las solicitudes con una versión anterior.

## 3. Prueba de extremo a extremo con AWS (no ejecutada)

Las pruebas automáticas simulan AWS. Con la cuenta configurada según la [guía de biometría](../../../documentacion/guia-biometria.md), el equipo debe ejecutar y registrar:

| # | Caso | Resultado esperado | Resultado | Responsable / fecha |
|---|---|---|---|---|
| E1 | Registro con código válido y buena iluminación | Rostro registrado; código consumido | | |
| E2 | Reutilizar el mismo código | Rechazado | | |
| E3 | 5 códigos incorrectos | El código queda revocado | | |
| E4 | Iniciar tarea con la misma persona | La tarea pasa a «En progreso» | | |
| E5 | Iniciar tarea con otra persona | Rechazado; la tarea sigue pendiente | | |
| E6 | Foto impresa o video en otra pantalla frente a la cámara | Rechazado por liveness | | |
| E7 | Cámara bloqueada o sin permiso | Mensaje claro y opción de reintentar | | |
| E8 | Eliminar el registro e intentar iniciar | Pide registrarse o el inicio asistido | | |
| E9 | Inicio asistido por el administrador | La tarea pasa a «En progreso» y queda en «Autorización de inicio» | | |
| E10 | Consumo en **Billing** tras las pruebas | Dentro del presupuesto o de los créditos | | |

## 4. Confirmaciones pendientes del planteamiento original

**Prueba de credenciales (1 de diciembre de 2026).** Con el usuario `techtrack-api`:

| Llamada | Resultado |
|---|---|
| `sts:GetCallerIdentity` | Correcta |
| `sts:GetFederationToken` (credenciales del navegador) | Correcta |
| `rekognition:CreateFaceLivenessSession` | `AccessDeniedException`: *explicit deny in a service control policy* |
| `rekognition:CompareFaces` | `AccessDeniedException`: *explicit deny in a service control policy* |

La cuenta pertenece a una AWS Organization cuya política de control de servicios (SCP) bloquea Rekognition. Ningún permiso IAM de la cuenta lo anula. Para continuar hay que pedir al administrador de la organización que permita Rekognition, actualizar el plan de la cuenta si la restricción viene del plan gratuito, o usar otra cuenta que no tenga esa SCP.

- [ ] Que los créditos promocionales cubren Amazon Rekognition (Face Liveness y CompareFaces).
- [ ] Que la cuenta tiene acceso a Face Liveness en `us-east-1`. **Bloqueado por la SCP de la organización (ver arriba).**
- [ ] Que existe un presupuesto con alerta en **Billing → Budgets**.
- [ ] Que las claves de AWS y `BIOMETRIC_ENCRYPTION_KEY` están solo en `back/.env` y en Vercel, y no en el repositorio.

## Registro de aprobaciones

| Fecha | Persona | Decisiones aprobadas o modificadas | Observaciones |
|---|---|---|---|
| | | | |
