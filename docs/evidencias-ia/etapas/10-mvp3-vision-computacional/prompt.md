# Prompt original — MVP3

**Herramienta:** Claude Code (extensión de VS Code), modelo Claude Opus 5.5.
**Fecha:** 1 de diciembre de 2026.
**Rama de trabajo:** `feat/biometria-rekognition`, creada desde `main` (`92abf9d`).

El usuario pegó dos documentos y agregó una instrucción breve. Se conservan tal como se entregaron.

## Documento 1 — Historias de usuario

El texto completo de HU18, HU19 y HU20, con sus criterios y prioridades, está en [historias-usuario.md](historias-usuario.md). Esas tablas agregan la columna «Implementación», que no venía en el original.

## Documento 2 — Planteamiento del MVP3

> **MVP3 – TechTrack | Visión computacional**
>
> Para el Taller 3 vamos a implementar **Amazon Rekognition (AWS)**, una de las tecnologías presentadas en la Clase 10.
>
> **¿Qué vamos a desarrollar?**
>
> Vamos a incorporar un sistema de **verificación biométrica facial para iniciar tareas asignadas**.
>
> El funcionamiento sería el siguiente:
>
> 1. El técnico registra previamente su rostro de forma voluntaria.
> 2. El administrador le asigna una tarea, como ya sucede en TechTrack.
> 3. Cuando el técnico presione «Iniciar tarea», deberá verificar su identidad utilizando la cámara.
> 4. AWS comprobará que sea una persona real mediante **Face Liveness** y comparará su rostro con el registrado mediante **CompareFaces**.
> 5. Si la verificación es satisfactoria, TechTrack permitirá iniciar la tarea. También tendremos un procedimiento alternativo para quienes no utilicen biometría.
>
> **¿Cómo acceder a AWS?**
>
> 1. Ingresar a https://aws.amazon.com/free/
> 2. Crear una cuenta de AWS o iniciar sesión si ya tienen una.
> 3. Durante el registro, seleccionar **Free plan**.
> 4. Entrar a https://console.aws.amazon.com/
> 5. Buscar **Amazon Rekognition** en la barra superior.
> 6. Seleccionar la región **US East (N. Virginia)**.
>
> **¿Qué necesitamos?**
>
> - Una cuenta de AWS con acceso a Amazon Rekognition.
> - Créditos gratuitos disponibles o un presupuesto controlado para las pruebas.
> - Una cámara web para registrar y verificar el rostro.
> - Configurar los permisos y credenciales de AWS de manera segura.
> - Integrar Face Liveness y CompareFaces con nuestro frontend React y backend Express.
> - Disponer de un almacenamiento privado para las referencias faciales.
> - Documentar las historias de usuario, los prompts, las pruebas y las decisiones HITL.
>
> **¿Tenemos que pagar?**
>
> AWS ofrece créditos promocionales para cuentas nuevas. Ya verificamos que una cuenta recién creada dispone de **US$100 y aproximadamente seis meses de vigencia**.
>
> Las verificaciones biométricas tienen costo por uso, pero podríamos cubrir las pruebas con los créditos disponibles, siempre que el servicio sea elegible. Aún debemos confirmar el acceso a Face Liveness y las condiciones de facturación.
>
> **Objetivo:** mejorar la seguridad y trazabilidad de las tareas asignadas, incorporando visión computacional sin reemplazar las funcionalidades de los MVP anteriores.

## Instrucción del usuario

> y puede usar este […] Si necesitas algo me dices

No se entregaron credenciales de AWS. Toda la integración con AWS se probó con un servicio simulado (ver [trazabilidad.md](trazabilidad.md)).
