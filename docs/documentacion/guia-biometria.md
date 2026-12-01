# Guía de biometría facial — TechTrack MVP3

Configuración, funcionamiento y operación de la verificación facial con **Amazon Rekognition** (Face Liveness y CompareFaces). Historias cubiertas: HU18, HU19 y HU20.

## 1. Funcionamiento general

```text
Administrador                      Técnico                              TechTrack API                     AWS
     │ verifica identidad por un         │                                     │                              │
     │ medio independiente (HU20-8)      │                                     │                              │
     ├─ Emitir código ──────────────────────────────────────────────────────► │ guarda solo el hash          │
     │ entrega XXXX-XXXX en persona ───► │                                     │                              │
     │                                   ├─ código + autorización (HU18) ────► │ valida código e intentos     │
     │                                   │                                     ├─ CreateFaceLivenessSession ─► │
     │                                   │ ◄── sessionId + credenciales 15 min ┤  STS (solo StartFaceLiveness) │
     │                                   ├─ video de la cámara ──────────────────────────────────────────────► │
     │                                   ├─ «terminé» ──────────────────────► ├─ GetFaceLivenessSessionResults►│
     │                                   │                                     │ cifra la imagen (AES-256-GCM) │
     │                                   │                                     │ y la guarda en MongoDB        │
     │                                   │                                     │                              │
     │                                   ├─ «Iniciar tarea» (HU19) ─────────► │ nueva sesión ligada a la tarea │
     │                                   ├─ video + «terminé» ──────────────► ├─ liveness + CompareFaces ───► │
     │                                   │ ◄── tarea IN_PROGRESS o rechazo ───┤ registra el resultado mínimo │
```

- El navegador **nunca** recibe las claves de AWS. Recibe credenciales temporales (15 minutos) que solo permiten `rekognition:StartFaceLivenessSession`.
- La decisión siempre la toma el backend: `PATCH /api/tasks/:id/status` rechaza `PENDING → IN_PROGRESS` con 403. Solo `POST /api/tasks/:id/start` (verificación facial) o `POST /api/admin/tasks/:id/start` (inicio asistido) pueden iniciar una tarea.
- Cada `sessionId` se usa una sola vez y queda ligado al usuario, al propósito (registro o inicio) y a la tarea.
- **Sin las variables de AWS**, la verificación responde 503 y la única forma de iniciar tareas es el inicio asistido por un administrador.

## 2. Configurar AWS (una vez)

### 2.1 Cuenta y región

1. Crear la cuenta en <https://aws.amazon.com/free/> con el **Free plan** y entrar a <https://console.aws.amazon.com/>.
2. Seleccionar la región **US East (N. Virginia) `us-east-1`**, que admite Face Liveness.
3. En **Billing → Budgets**, crear un presupuesto mensual (p. ej. US$5) con alerta por correo. Es la protección real contra un consumo inesperado.

### 2.2 Usuario IAM con permisos mínimos

No uses las claves de la cuenta raíz. En **IAM → Users → Create user** crea `techtrack-api`, sin acceso a la consola, y asígnale esta política en línea (**Add permissions → Create inline policy → JSON**):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "TechTrackFaceVerification",
      "Effect": "Allow",
      "Action": [
        "rekognition:CreateFaceLivenessSession",
        "rekognition:GetFaceLivenessSessionResults",
        "rekognition:CompareFaces",
        "rekognition:StartFaceLivenessSession"
      ],
      "Resource": "*"
    },
    {
      "Sid": "TemporaryBrowserCredentials",
      "Effect": "Allow",
      "Action": "sts:GetFederationToken",
      "Resource": "*"
    }
  ]
}
```

`StartFaceLivenessSession` debe estar en la política del usuario porque las credenciales temporales de `GetFederationToken` solo pueden tener los permisos que ya tiene quien las emite; TechTrack las restringe además a esa única acción.

Después, en **Security credentials → Create access key → Application running outside AWS**, copia el *Access key ID* y el *Secret access key*. El secreto solo se muestra una vez.

> **Alternativa con rol (opcional).** Si prefieres no usar `GetFederationToken`, crea un rol con permiso `rekognition:StartFaceLivenessSession`, cuya relación de confianza permita `sts:AssumeRole` al usuario `techtrack-api`, y define `REKOGNITION_LIVENESS_ROLE_ARN` con su ARN. En ese caso el usuario necesita `sts:AssumeRole` en lugar de `sts:GetFederationToken`.

### 2.3 Clave de cifrado de las referencias faciales

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Guárdala en un gestor de secretos del equipo. **Si se pierde o cambia, las referencias guardadas no se pueden descifrar** y cada técnico deberá registrarse otra vez con un código nuevo.

## 3. Variables de entorno del backend

| Variable | Obligatoria | Uso |
|---|---|---|
| `REKOGNITION_ACCESS_KEY_ID` | Sí, para activar | Clave del usuario IAM `techtrack-api` |
| `REKOGNITION_SECRET_ACCESS_KEY` | Sí, para activar | Secreto del usuario IAM |
| `BIOMETRIC_ENCRYPTION_KEY` | Sí, para activar | 32 bytes en base64 (sección 2.3) |
| `REKOGNITION_REGION` | No (`us-east-1`) | Región de Rekognition |
| `REKOGNITION_LIVENESS_ROLE_ARN` | No | Usa `AssumeRole` en lugar de `GetFederationToken` |
| `LIVENESS_MIN_CONFIDENCE` | No (`80`) | Confianza mínima de presencia real (50–100) |
| `FACE_MATCH_THRESHOLD` | No (`95`) | Similitud mínima de CompareFaces (80–100) |
| `ENROLLMENT_CODE_TTL_MINUTES` | No (`30`) | Vigencia de los códigos de registro |

No se usan los nombres `AWS_ACCESS_KEY_ID` ni `AWS_REGION` porque **Vercel los reserva** para su propia plataforma. Ninguna de estas variables debe llevar el prefijo `VITE_`.

En local se agregan a `back/.env`; en Vercel, al proyecto de la API (**Settings → Environment Variables**), y luego se vuelve a desplegar.

## 4. Operación

**Registrar a un técnico (HU18 + HU20)**

1. El administrador comprueba la identidad del técnico por un medio independiente: documento en persona, videollamada con documento o registro de talento humano.
2. En **Supervisión → Registro biométrico**, pulsa **Emitir código**, indica el medio usado y confirma la verificación. El código (`XXXX-XXXX`) se muestra **una sola vez**; emitir otro invalida el anterior.
3. El técnico entra a **Verificación facial**, escribe el código, lee y acepta la autorización y pulsa **Validar código y abrir la cámara**.
4. Sigue el óvalo en pantalla. Si la prueba de presencia falla, el código sigue vigente y puede reintentar. Al terminar, el código queda consumido.

**Iniciar una tarea (HU19)**: «Iniciar tarea» en el detalle, o elegir «En progreso» en el estado, abre la verificación. Si se aprueba, la tarea pasa a «En progreso». Si falla, conserva su estado y se puede reintentar.

**Inicio asistido (HU19-6)**: para quien no usa biometría o no puede verificarse, el administrador pulsa **Inicio asistido** en la tarea pendiente, confirma que verificó la identidad y escribe el motivo.

**Eliminar el registro (HU18-6)**: el técnico pulsa **Eliminar mi registro** en «Verificación facial». Se borra la referencia cifrada.

## 5. Reglas de seguridad implementadas

| Riesgo | Control |
|---|---|
| Vincular un rostro ajeno a una cuenta | Código ligado al técnico, emitido tras verificación independiente; sesión autenticada; solo rol `TECHNICIAN` |
| Fuerza bruta del código | 31⁸ combinaciones, 5 intentos fallidos por código (reservados de forma atómica), revocación al agotarlos y cupo de 20 operaciones biométricas cada 15 min por cuenta |
| Robo de la base de datos | Referencia facial cifrada con AES-256-GCM; la clave vive fuera de MongoDB. El código se guarda como HMAC-SHA256 |
| Foto, video o máscara frente a la cámara | Face Liveness con umbral de confianza configurable |
| Omitir la cámara con una petición directa | `PATCH /status` no permite iniciar; `/start` exige un `sessionId` creado por el backend, sin usar, del mismo usuario y tarea |
| Reutilizar una verificación | El `sessionId` se consume de forma atómica; la tarea solo cambia si sigue `PENDING` |
| Credenciales de AWS en el navegador | Solo credenciales STS de 15 minutos limitadas a `StartFaceLivenessSession` |
| Exceso de datos personales | Sin copia en S3 (`AuditImagesLimit: 0`), sin puntuaciones en el registro de inicio y borrado a pedido |

## 6. Costos y límites

Face Liveness y CompareFaces se cobran por uso. Como referencia, al escribir esta guía un registro cuesta una verificación de liveness, y un inicio de tarea, una verificación de liveness más una comparación. **Consulta los precios vigentes en <https://aws.amazon.com/rekognition/pricing/>** y confirma en **Billing → Credits** que los créditos promocionales cubren Rekognition. El presupuesto de la sección 2.1 es obligatorio antes de las pruebas.

Requisitos del navegador: HTTPS o `localhost`, permiso de cámara, al menos 320×240 a 15 fps y acceso a `cdn.jsdelivr.net` y `tfhub.dev`, desde donde el componente de AWS descarga su modelo de detección facial. El componente pesa ~300 KB comprimido y solo se descarga al abrir la cámara.

## 7. Solución de problemas

| Síntoma | Causa probable |
|---|---|
| «La verificación facial no está configurada en el servidor» (503) | Falta alguna de las tres variables obligatorias |
| «El servicio de verificación facial no está disponible» (502) | Claves incorrectas, permisos IAM faltantes o región sin Face Liveness. El log del backend muestra la operación y el nombre del error de AWS |
| Error de cámara en el navegador | Permiso denegado, sin HTTPS o cámara por debajo del mínimo |
| «Tu registro biométrico no se puede leer» | Cambió `BIOMETRIC_ENCRYPTION_KEY`; emitir un código nuevo y volver a registrar |
| El rostro no coincide siendo la misma persona | Iluminación muy distinta a la del registro; reintentar. Si persiste, revisar `FACE_MATCH_THRESHOLD` (decisión HITL) |
