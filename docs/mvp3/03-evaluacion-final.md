# MVP3 — Evaluación final y lecciones aprendidas

## Hallazgo posterior: acceso a Amazon Rekognition

El equipo avanzó en la implementación y en comprobaciones funcionales iniciales antes de poder completar la validación biométrica real. Durante la revisión del entorno publicado se observó el mensaje: **«Amazon Rekognition no está configurado en el servidor»**. En la vista del técnico también se indicó que la verificación facial no estaba habilitada, y el formulario permaneció desactivado.

Este mensaje confirma que la aplicación no considera completa su configuración biométrica; por sí solo no diagnostica una SCP. Separadamente, el [registro HITL existente](../evidencias-ia/etapas/10-mvp3-vision-computacional/validacion-hitl.md), fechado el 1 de diciembre de 2026, documenta resultados de llamadas realizadas anteriormente:

| Operación | Resultado registrado |
|---|---|
| `sts:GetCallerIdentity` | Correcta |
| `sts:GetFederationToken` | Correcta; emisión de credenciales temporales |
| `rekognition:CreateFaceLivenessSession` | `AccessDeniedException: explicit deny in a service control policy` |
| `rekognition:CompareFaces` | `AccessDeniedException: explicit deny in a service control policy` |

La instrucción final del equipo aporta además que las credenciales eran válidas, que la región `us-east-1` estaba disponible y que otras operaciones de Rekognition estaban permitidas. También informa de la exploración de otra cuenta, con restricciones del plan gratuito y de región que impedían continuar directamente. Estos detalles se recogen como antecedentes comunicados por el equipo; no se dispone en esta revisión de sus registros técnicos completos ni se repitieron esas llamadas.

La secuencia relatada por el equipo distingue la observación de configuración incompleta en producción y el diagnóstico de permisos de la cuenta AWS. El repositorio ya conservaba el antecedente de SCP cuando comenzó la revisión final; no debe interpretarse que todas las comprobaciones AWS se ejecutaron nuevamente durante esa revisión.

Una denegación explícita de una Service Control Policy de AWS Organizations no se resuelve añadiendo permisos IAM al mismo usuario. Debe revisarse con el administrador de la organización. STS puede emitir credenciales y, aun así, las acciones necesarias de Rekognition permanecer bloqueadas. Es importante separar configuración incompleta, permisos IAM, emisión STS y restricciones SCP al diagnosticar el problema.

El bloqueo impidió completar las verificaciones en las condiciones disponibles. No constituye un error confirmado del frontend o backend, pero tampoco permite afirmar que la integración con AWS funciona de extremo a extremo. La vigencia del bloqueo no se volvió a comprobar con llamadas reales durante la revisión final.

## Estado de implementación, validación e integración

| Aspecto | Estado final |
|---|---|
| Implementación | HU18, HU19 y HU20 desarrolladas e integradas en `main`; interfaz, rutas y servicios presentes |
| Validación automatizada | 133 pruebas backend y 43 escenarios Chromium aprobados, con AWS y persistencia simulados donde correspondía |
| Validación funcional | Acceso real con ambos roles, consultas, formularios y diálogos comprobados sin modificar producción |
| Validación biométrica real | Pendiente por configuración y restricciones de acceso a las operaciones necesarias de Rekognition |
| MVP1 y MVP2 | Regresiones aprobadas y consultas tradicionales disponibles; sin nueva certificación de los proveedores reales de voz |

La integración se conservó sobre React, Express, MongoDB y JWT. El inicio de tareas cambió intencionalmente: una tarea pendiente requiere verificación facial o autorización administrativa; el resto del flujo de documentación y cierre mantiene sus rutas. Las pruebas proporcionan evidencia de compatibilidad, con los límites detallados en [Pruebas](02-pruebas.md).

## Limitaciones y hallazgos pendientes

| Hallazgo | Consecuencia y seguimiento |
|---|---|
| Consumo del código antes de guardar el rostro | Un fallo posterior de persistencia puede dejar el código gastado sin un registro nuevo válido. Requiere revisar consistencia y recuperación. |
| Emisiones simultáneas | La revocación y creación separadas pueden dejar dos códigos vigentes. Requiere validar y controlar concurrencia en persistencia real. |
| Vigencia de 30 minutos | Difiere de los 10 minutos propuestos. El equipo debe decidir el valor; no se cambió. |
| Biometría en todas las tareas pendientes | Incluye tareas propias del técnico, además de las asignadas por administrador. Debe confirmarse el alcance. |
| Enlaces documentales anteriores | El README referencia una ruta antigua de la guía biométrica. Se conserva el hallazgo para corrección futura; los enlaces de esta entrega apuntan a los archivos existentes. |

La compilación frontend advirtió del tamaño del componente facial y el lint reportó una advertencia de actualización de estado en un efecto. La consulta de dependencias de la revisión informó cinco vulnerabilidades en backend y dos en frontend; no se aplicaron actualizaciones. Son asuntos de mantenimiento que deben distinguirse del impedimento inmediato de demostrar la biometría real.

Las decisiones de consentimiento, umbrales y conservación de datos del registro HITL histórico siguen pendientes de aprobación formal. Esta entrega no completa ni inventa responsables, firmas o aprobaciones.

## Reflexión y lecciones aprendidas

La asistencia de IA permitió acelerar el diseño, la integración de componentes y la elaboración de pruebas. La supervisión humana fue necesaria para contrastar las propuestas con el alcance de las historias, revisar resultados y decidir qué operaciones podían realizarse sin afectar producción ni utilizar datos biométricos reales.

Las pruebas automatizadas facilitaron detectar regresiones y comprobar decisiones del backend de forma repetible. Las comprobaciones manuales mostraron cómo se presentan los flujos a usuarios de ambos roles. Ambos tipos de validación aportan evidencia, pero cumplen funciones distintas: una respuesta simulada de AWS no demuestra que la cuenta tenga acceso al servicio, que la cámara funcione en condiciones reales o que la identidad sea reconocida correctamente.

El hallazgo de AWS evidenció una limitación que las simulaciones no detectaban. Integrar una API requiere tanto código como disponibilidad, configuración y permisos del proveedor. Verificar estas condiciones desde etapas tempranas habría permitido identificar antes el riesgo para la demostración. Ante una restricción externa, HITL permite decidir cómo proceder, autorizar costos y proteger los datos sin confundir una implementación terminada con una validación completa.

## Conclusión para la entrega académica

El MVP3 alcanzó una implementación funcional a nivel de código, interfaz y pruebas automatizadas, con las limitaciones de consistencia señaladas. **No se pudo demostrar completamente el reconocimiento facial con AWS real**, por lo que no se presenta como un MVP plenamente validado en producción.

La evaluación de preparación para una demostración completa es **NO LISTO** mientras no puedan ejecutarse el registro y el inicio facial reales. Esto no invalida el trabajo de implementación ni las pruebas aprobadas: delimita la evidencia disponible para HU18–HU20.

Para presentar al profesor, el equipo puede mostrar la arquitectura, los tres flujos de interfaz, las regresiones aprobadas y el diagnóstico documentado del impedimento externo. Debe indicar expresamente qué se simuló. Para completar la demostración, lo indispensable es:

1. Revisar con el administrador de AWS Organizations las restricciones sobre `CreateFaceLivenessSession` y `CompareFaces`, y completar la configuración en un entorno autorizado.
2. Confirmar presupuesto y obtener autorización para las llamadas con costo y el uso voluntario de biometría real. No cambiar de plan, cuenta ni despliegue automáticamente.
3. Ejecutar con cuentas y datos de prueba el recorrido pendiente descrito en [Pruebas](02-pruebas.md), registrar resultados sin imágenes ni secretos y revisar el consumo.
4. Actualizar la conclusión únicamente cuando exista evidencia de ejecución real, o acordar con el docente una entrega que declare explícitamente esta limitación.
