# MVP3 — Pruebas y validación funcional

## Alcance y procedencia de los resultados

La revisión final del 1 de diciembre de 2026 utilizó el código de `main`, commit `ee04566cde86f7bf2720db6e6a9f1ae169cc3bf7`. Se consultaron los archivos de pruebas y los reportes temporales de esa ejecución. Este documento resume sus resultados; los reportes temporales no se incorporan al repositorio ni se presentan como artefactos permanentes de la entrega.

Se distinguen tres niveles de evidencia: automatización con servicios simulados; comprobaciones funcionales locales y de producción; y validación biométrica real. Esta última no se completó. Las pruebas nuevas y modificaciones exploradas durante la auditoría anterior se descartaron: las cifras siguientes corresponden a las suites originales de `main`.

## Pruebas automatizadas

| Comprobación | Comando | Resultado de la revisión final |
|---|---|---|
| Dependencias backend | `npm ci --prefix back` | Instalación correcta desde el archivo de bloqueo |
| Dependencias frontend | `npm ci --prefix front` | Instalación correcta; advertencias de compatibilidad entre dependencias |
| Backend | `npm test --prefix back` | **133 aprobadas, 0 fallidas, 0 omitidas** |
| Regresión en Chromium | `npm run test:regression --prefix front` | **43 aprobadas, 0 fallidas**; ejecución completa sin omisiones reportadas |
| Compilación backend | `npm run build --prefix back` | Aprobada; incluye comprobación TypeScript |
| Compilación frontend | `npm run build --prefix front` | Aprobada; incluye TypeScript y Vite |
| Lint | `npm run lint --prefix front` | Sin errores; una advertencia `react(set-state-in-effect)` |
| Formato del diff | `git diff --check` | Sin errores en la revisión del código |

La ejecución inicial dentro del sandbox produjo 23 fallos de conexión `fetch failed` en pruebas HTTP locales. Al permitir acceso a loopback, las 133 pruebas pasaron sin modificar sus aserciones. Esos fallos iniciales correspondieron a la restricción del entorno de ejecución.

La [trazabilidad histórica](../evidencias-ia/etapas/10-mvp3-vision-computacional/trazabilidad.md) registra 52 pruebas backend y 21 escenarios de navegador de una ejecución anterior. Se conserva como antecedente; no sustituye las cifras medidas en la revisión final.

### Cobertura y límites

**Las pruebas biométricas automatizadas utilizaron simulaciones de AWS. No comprobaron reconocimiento facial real.** Las pruebas HTTP sustituyen los modelos de Mongoose; Chromium intercepta las solicitudes y utiliza una API simulada, sin Atlas. Las imágenes de prueba son datos sintéticos, no rostros de participantes.

| Aspecto | Evidencia en las pruebas | Límite de la comprobación |
|---|---|---|
| Autenticación y roles | Rechazo sin sesión, restricciones administrativas y registro exclusivo del técnico | No reproduce todos los permisos de producción |
| Código temporal | Formato, HMAC, normalización, vigencia, estados inactivos, intentos y reemisión | No prueba atomicidad entre documentos en MongoDB real |
| Registro biométrico | Consentimiento obligatorio, referencia cifrada, asociación al usuario y eliminación propia | Resultado de AWS y persistencia simulados |
| Face Liveness | Estados, confianza mínima, referencia requerida y rechazo sin guardar | No utiliza cámara ni evalúa presencia humana real |
| CompareFaces | Comparación de referencia y captura; umbral de aprobación y rechazo | Similitud proporcionada por una simulación |
| Inicio autorizado | Bloqueo de `PATCH /status`, filtros de propiedad y actualización condicionada por estado | No demuestra todas las carreras con una base real |
| Sesiones | Rechazo de sesión usada, ajena o incompatible con la tarea; filtros de consumo único | Los casos HTTP usan dobles de persistencia |
| Errores e inicio asistido | Mensajes, reintento, confirmación de identidad, motivo y registro del inicio | Sin autorización ni transición real en producción |
| MVP1 y MVP2 | Regresiones de sesiones, tareas, asignación, documentación, evidencias, historial y voz | AssemblyAI y ElevenLabs no se validaron como servicios reales en este recorrido |

Fuentes: [pruebas unitarias biométricas](../../back/src/modules/biometrics/biometric-units.test.ts), [pruebas HTTP biométricas](../../back/src/modules/biometrics/biometric-routes.test.ts), [regresión backend](../../back/src/regression.test.ts) y [regresión Chromium](../../front/tests/regression.mjs). Los comandos y suites adicionales se encuentran en [backend](../../back/package.json) y [frontend](../../front/package.json).

## Pruebas manuales y validación funcional del equipo

Según el relato aportado por el equipo para esta entrega, durante el desarrollo y las revisiones iniciales se hicieron comprobaciones manuales de la aplicación, y los flujos disponibles mostraron inicialmente un comportamiento satisfactorio. No se dispone de un registro detallado de esos recorridos; por ello no se asignan pasos, fechas, participantes ni resultados biométricos específicos a esa fase.

Posteriormente, en la revisión final, se comprobó [TechTrack en producción](https://tech-track-a27t.vercel.app/) mediante navegador real. El usuario introdujo las credenciales directamente y permitió revisar sucesivamente las sesiones de administrador y técnico. No se copiaron credenciales ni tokens al informe.

| Funcionalidad | Rol | Entorno | Resultado y evidencia observada | Error o estado pendiente |
|---|---|---|---|---|
| Inicio de sesión | ADMIN y TECHNICIAN | Producción | Ambas sesiones cargaron sus espacios; observación directa en navegador | Sin incidencia observada |
| Técnicos, equipos y actividades | ADMIN | Producción | Listados disponibles; supervisión mostró 17 actividades | No se modificaron datos |
| Asignación | ADMIN | Producción | Formulario y selección de técnico y equipo visibles | No se creó una tarea |
| Código biométrico | ADMIN | Producción | Formulario exige medio y confirmación independiente de identidad; acción final deshabilitada inicialmente | Se cerró sin emitir código |
| Inicio asistido | ADMIN | Producción | Diálogo exige identidad confirmada y motivo | Se cerró sin autorizar el inicio |
| Consulta de tareas | TECHNICIAN | Producción | Tres tareas visibles, una pendiente | Sin cambios de estado |
| Inicio facial | TECHNICIAN | Producción | «Iniciar tarea» abrió el diálogo y mostró la alternativa asistida | Se cerró antes de solicitar verificación |
| Registro facial | TECHNICIAN | Producción | Consentimiento y formulario presentes; mensaje de servicio no habilitado | Código, consentimiento y apertura de cámara desactivados |
| Restricciones administrativas | TECHNICIAN | Producción | Supervisión y emisión de códigos no visibles | Peticiones administrativas directas autenticadas no ejecutadas; rechazo comprobado mediante simulación |
| Consola | Ambos | Producción | Sin errores ni advertencias observados durante el recorrido | No equivale a monitoreo exhaustivo |
| Interfaz inicial | Sin sesión | Local | Pantalla de acceso cargada sin errores de consola observados | Recorrido local autenticado completo pendiente |
| API y MongoDB | Sin sesión | Local con Atlas | API arrancó; `GET /api/health` respondió 200 con conexión confirmada | No se hicieron escrituras funcionales en Atlas |
| Protección de rutas | Sin sesión | Local | Técnicos, biometría administrativa, actividades, tareas y biometría propia respondieron 401 | Permisos reales por rol pendientes en API directa |

La API local se inició con creación automática de índices y colecciones desactivada. La configuración disponible apuntaba a Atlas y carecía de las tres variables que activan la biometría de esta implementación. No se modificó para completar el recorrido. Los servidores locales de la revisión se detuvieron al finalizar.

Estas comprobaciones muestran integración de los módulos en la interfaz, comunicación con el backend publicado y continuidad de las consultas tradicionales. No demuestran emisión, registro facial, inicio asistido ni comparación de identidad reales. No se guardaron capturas de rostros, videos ni datos privados de las cuentas como evidencias versionadas.

## Hallazgos y pruebas reales pendientes

Una comprobación adicional en memoria, sin modificar `main` ni conectar con servicios externos, reprodujo dos comportamientos: si falla la escritura de la referencia después de consumir el código, este queda utilizado; y dos emisiones concurrentes pueden generar dos códigos sin revocación posterior entre ellos. Son reproducciones con persistencia simulada, no pruebas de carga sobre MongoDB. Su impacto se resume en la [evaluación final](03-evaluacion-final.md).

Con autorización para costos y datos de prueba, falta ejecutar: emisión de código, registro voluntario con cámara, rechazo de reutilización, asignación de tarea, inicio con identidad correcta, rechazo con identidad incorrecta, inicio asistido y revisión del consumo. También quedan pendientes eliminación real y permisos de cámara. Ninguno de esos casos se declara aprobado con AWS real.
