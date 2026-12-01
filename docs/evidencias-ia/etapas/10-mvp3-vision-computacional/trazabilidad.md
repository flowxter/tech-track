# Trazabilidad — MVP3 (HU18, HU19, HU20)

Rama `feat/biometria-rekognition`, base `main` (`92abf9d`). Pruebas ejecutadas el 1 de diciembre de 2026 en Windows 11, con Node.js 24.11.1 y Edge mediante Playwright.

## Resultado de las pruebas

| Suite | Comando | Resultado |
|---|---|---|
| Backend (unitarias + HTTP) | `npm test --prefix back` | **52/52** aprobadas (19 nuevas del MVP3) |
| Navegador (regresión completa) | `node front/tests/regression.mjs` | **21/21** aprobados (3 nuevos del MVP3; los 18 anteriores siguen aprobados) |
| Compilación | `npm run build --prefix back` y `--prefix front` | Sin errores |
| Lint | `npx oxlint` en `front/` | Sin advertencias nuevas |

Las pruebas HTTP levantan Express en loopback, simulan los modelos de Mongoose y sustituyen AWS con un servicio simulado. **No validan la integración real con Rekognition** (ver [validacion-hitl.md](validacion-hitl.md), sección 3).

## Criterio → implementación → prueba

| Criterio | Implementación | Prueba |
|---|---|---|
| HU18-1 Autenticado | `requireAuth`, `requireTechnician` | HTTP: rutas biométricas sin token → 401; administrador → 403 |
| HU18-2 Código de HU20 | `startEnrollment` → `redeemEnrollmentCode` | Navegador: el botón exige el código |
| HU18-3 Autorización expresa | `startSchema` (`consent: true` + versión) | HTTP: sin consentimiento → 400 sin consultar el código. Navegador: el botón exige la casilla y envía la versión |
| HU18-4 Presencia real | `evaluateLiveness` | Unitaria: estados y umbral. HTTP: liveness bajo → 422, sin guardar el rostro ni consumir el código |
| HU18-5 Asociada y segura | `BiometricProfile` + `encryptBiometric` | Unitaria: cifrado, integridad y clave ajena. HTTP: lo guardado no es la imagen en claro |
| HU18-6 Eliminación | `DELETE /api/biometrics/me` | HTTP: borra el perfil del usuario autenticado |
| HU19-1 Solicita verificación | `handleStatusChange` abre `TaskStartVerification` | Navegador: «Iniciar tarea» y el selector abren la verificación sin llamar a `/status` |
| HU19-2 Liveness + CompareFaces | `completeTaskVerification` | HTTP: se compara la referencia registrada con la capturada. Unitaria: umbrales |
| HU19-3 PENDING → IN_PROGRESS | `moveToInProgress` (atómico) | HTTP: aprobado → una sola transición |
| HU19-4 Fallo conserva estado | Rechazo 422 antes de escribir | HTTP: similitud 70 → sin transición. Navegador: la tarea sigue pendiente |
| HU19-5 Errores y reintento | `FaceCheck`, `livenessErrors.ts` | Navegador: el error se muestra con «Reintentar verificación» |
| HU19-6 Alternativa administrativa | `startTaskByAdmin`, `AssistedStartForm` | HTTP: exige confirmación y motivo, y registra `ADMIN`. Navegador: flujo completo |
| HU19-7 Sin atajos por API | 403 en `PATCH /status`; `claimLivenessSession` | HTTP: `PATCH` → 403 sin guardar; `sessionId` usado o ajeno → 400 |
| HU19-8 Registro mínimo | `TaskStartLog` | HTTP: aprobado y rechazado quedan registrados sin datos biométricos |
| HU20-1 Ligado a un técnico | Ruta por `:id` con rol `TECHNICIAN` | HTTP: emisión correcta |
| HU20-2 Único, temporal, un uso | `generateEnrollmentCode`, `expiresAt`, `usedAt` | Unitaria: formato, 500 códigos distintos y estados inactivos |
| HU20-3 Antes del registro | Sesión de cámara solo con código válido | HTTP y navegador |
| HU20-4 Se invalida al usarse | `usedAt` atómico en `completeEnrollment` | HTTP: el código se consume al completar |
| HU20-5 Vencidos/incorrectos | Filtro de vigencia + HMAC en tiempo constante | Unitaria: código o secreto incorrectos |
| HU20-6 Límite de intentos | Reserva atómica, 5 intentos, revocación + cupo | HTTP: «queda 1 intento» y luego revocación `TOO_MANY_ATTEMPTS` |
| HU20-7 Reemisión invalida | `updateMany` → `REISSUED` | HTTP: revoca los anteriores. Navegador: aviso en el formulario |
| HU20-8 Verificación independiente | `identityCheckMethod` + `identityConfirmed` | HTTP: sin confirmación → 400. Navegador: el botón exige método y confirmación |

## Regresión de los MVP anteriores

- `back/src/regression.test.ts`: el caso D06 ahora simula también `TaskStartLog`, porque el detalle administrativo incluye el registro de inicio. Las aserciones originales no cambiaron.
- `front/tests/regression.mjs`: los 18 escenarios de D01–D06 y de voz siguen aprobados sin cambios en sus aserciones.
- Cambio de comportamiento intencional: un técnico ya no puede pasar una tarea de `PENDING` a `IN_PROGRESS` con `PATCH /status`. `IN_PROGRESS → COMPLETED` no cambia.
