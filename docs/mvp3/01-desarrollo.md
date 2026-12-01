# MVP3 — Desarrollo e integración de visión computacional

## Propósito y versión documentada

El MVP3 incorporó la verificación de identidad al inicio de las intervenciones de TechTrack. Se plantearon tres historias: registrar voluntariamente el rostro del técnico, verificarlo antes de iniciar una tarea y autorizar el registro mediante un código temporal emitido por un administrador.

Esta entrega documenta la implementación integrada en `main`, commit `ee04566cde86f7bf2720db6e6a9f1ae169cc3bf7`, revisada el 1 de diciembre de 2026. La rama `feat/biometria-rekognition`, commit `1cfe59af2914ee9b17630abb40bedb03505941a4`, está incluida en esa versión. No se combinó con el desarrollo local anterior. La preparación documental no modificó código, pruebas, dependencias ni configuración.

## Tecnologías y arquitectura

| Tecnología | Función y razón de su uso |
|---|---|
| React y AWS Amplify | Mantener la interfaz existente e incorporar `FaceLivenessDetectorCore` para guiar la captura facial desde el navegador. El componente se carga bajo demanda. |
| Express y TypeScript | Validar solicitudes, consentimiento, permisos y resultados en el backend, siguiendo la organización modular del proyecto. |
| Rekognition Face Liveness | Evaluar presencia real antes de aceptar una referencia o comparar una identidad; su integración real quedó pendiente de validación. |
| Rekognition CompareFaces | Comparar la referencia registrada con la imagen obtenida en una nueva sesión de presencia. |
| AWS STS | Entregar credenciales temporales de 15 minutos, limitadas a `StartFaceLivenessSession`, sin enviar al navegador las claves permanentes del backend. |
| MongoDB y AES-256-GCM | Guardar la referencia cifrada junto con la asociación al usuario y el consentimiento, sin incorporar S3. La clave de cifrado se configura fuera de la base de datos. |
| JWT | Conservar la autenticación existente y comprobar usuario, rol y vigencia de la sesión. |

El navegador solicita una sesión al backend y transmite la captura al servicio de AWS. El backend consulta el resultado, aplica los umbrales configurados y decide si registra el rostro o permite iniciar la tarea. La interfaz no decide la aprobación biométrica. Se conservaron los módulos de equipos, tareas, documentación, evidencias, supervisión y voz de MVP1 y MVP2; sus regresiones se describen en [Pruebas](02-pruebas.md).

```mermaid
flowchart LR
    A[Administrador: verifica identidad] --> B[Código temporal]
    B --> C[Técnico: código y consentimiento]
    C --> D[Registro facial: Amplify y Face Liveness]
    D --> E[Referencia cifrada en MongoDB]
    E --> F[Nueva verificación: Face Liveness y CompareFaces]
    F --> G{Decisión del backend}
    G -->|Aprobada| H[Inicio de tarea]
    G -->|Rechazada| I[Tarea pendiente]
```

El diagrama describe el flujo implementado; no constituye evidencia de ejecución completa con AWS real.

## HU18 — Registro biométrico facial

Como técnico de soporte, quiero registrar voluntariamente mi rostro mediante una autorización previa para verificar mi identidad antes de iniciar tareas.

El registro exige autenticación, rol `TECHNICIAN`, código vigente asociado al usuario y aceptación expresa del consentimiento en su versión actual. El backend crea una sesión de Face Liveness y entrega las credenciales temporales necesarias para la captura con Amplify. Al completar el proceso, consulta el resultado en AWS y exige un estado satisfactorio, confianza suficiente e imagen de referencia.

La referencia se cifra con AES-256-GCM y se guarda en un perfil único por usuario. Se conserva la versión y fecha del consentimiento. La consulta de estado no devuelve la imagen; el técnico puede eliminar su propio perfil. La identidad se obtiene de la sesión autenticada, no de un identificador de técnico enviado para registrar a otra persona.

Un resultado de presencia rechazado impide guardar el rostro. Existe, sin embargo, una limitación de consistencia entre consumir el código y persistir la referencia, descrita en la [evaluación final](03-evaluacion-final.md).

## HU19 — Verificación facial para iniciar tareas

Como técnico, quiero verificar mi identidad antes de iniciar una tarea para garantizar que soy la persona autorizada.

«Iniciar tarea» abre el diálogo de verificación. El backend comprueba propiedad y estado pendiente, crea una sesión vinculada al usuario, propósito y tarea, y consume esa sesión una sola vez. Consulta Face Liveness y compara la captura con la referencia descifrada mediante CompareFaces. Los umbrales predeterminados son 80 para presencia y 95 para similitud.

La transición `PENDING → IN_PROGRESS` usa una actualización condicionada por propietario y estado. La ruta directa `PATCH /api/tasks/:id/status` rechaza ese inicio sin verificación. Un rechazo biométrico conserva la tarea pendiente y registra un resultado mínimo, sin imágenes ni puntuaciones. El administrador dispone de inicio asistido con confirmación independiente de identidad y motivo. La transición posterior `IN_PROGRESS → COMPLETED` se mantiene.

La implementación aplica biometría a todas las tareas pendientes, incluidas las creadas por el técnico; el planteamiento inicial se centraba en tareas asignadas por un administrador. Esta diferencia no fue modificada.

## HU20 — Código temporal de un solo uso

Como administrador, quiero generar un código temporal para autorizar el registro biométrico del técnico.

El administrador selecciona al técnico y declara cómo comprobó su identidad por un medio independiente. El código se genera con aleatoriedad criptográfica, tiene ocho caracteres en formato `XXXX-XXXX` y se muestra una vez. MongoDB conserva un HMAC-SHA256 calculado con el secreto configurado, no el código en claro. La comparación utiliza tiempo constante.

El código se asocia al técnico y vence, por defecto, a los **30 minutos**, frente a los **10 minutos** propuestos inicialmente. Se reservan los intentos de forma atómica, con un máximo de cinco fallidos; al agotarlos se revoca el código. La reemisión revoca los anteriores y el registro satisfactorio marca el código como utilizado. Las limitaciones ante escrituras fallidas y emisiones simultáneas siguen pendientes.

## Evidencias de IA y supervisión humana

Los registros existentes atribuyen la implementación a un proceso asistido por Claude Code. Se conservan sin duplicarlos:

- [Prompt de implementación](../evidencias-ia/etapas/10-mvp3-vision-computacional/prompt.md).
- [Respuesta registrada de la IA y decisiones de diseño](../evidencias-ia/etapas/10-mvp3-vision-computacional/respuesta-ia.md).
- [Historias y criterios de aceptación](../evidencias-ia/etapas/10-mvp3-vision-computacional/historias-usuario.md).
- [Trazabilidad histórica](../evidencias-ia/etapas/10-mvp3-vision-computacional/trazabilidad.md).
- [Registro HITL y antecedente de AWS](../evidencias-ia/etapas/10-mvp3-vision-computacional/validacion-hitl.md).
- [Guía técnica de biometría](../mvp1/documentacion/guia-biometria.md).

En la revisión final, el usuario decidió utilizar exclusivamente `main`, conservar los archivos privados, validar producción sin escrituras y no corregir automáticamente los hallazgos. Posteriormente autorizó esta entrega documental y su commit local. Estas decisiones constan en la conversación de revisión; no equivalen a aprobar los parámetros ni el tratamiento de datos del registro HITL histórico, cuya tabla de aprobaciones permanece vacía.
