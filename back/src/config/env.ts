import { z } from 'zod'

const environmentSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI es obligatoria.'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET debe tener al menos 32 caracteres.'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  // Las funciones de voz son opcionales: sin clave, la API responde 503 solo en esas rutas.
  ASSEMBLYAI_API_KEY: z.string().optional(),
  ELEVENLABS_API_KEY: z.string().optional(),
  ELEVENLABS_VOICE_ID: z.string().min(1).default('JBFqnCBsd6RMkjVDRZzb'),
  ELEVENLABS_MODEL_ID: z.string().min(1).default('eleven_multilingual_v2'),
  // Biometría (opcional). Sin estas tres variables solo queda el inicio asistido por un administrador.
  // No se usan los nombres AWS_* porque Vercel los reserva para su propia plataforma.
  REKOGNITION_ACCESS_KEY_ID: z.string().optional(),
  REKOGNITION_SECRET_ACCESS_KEY: z.string().optional(),
  BIOMETRIC_ENCRYPTION_KEY: z.string().optional().refine(
    (value) => !value || Buffer.from(value, 'base64').length === 32,
    'BIOMETRIC_ENCRYPTION_KEY debe ser una clave de 32 bytes en base64.',
  ),
  REKOGNITION_REGION: z.string().min(1).default('us-east-1'),
  // Si se define, el navegador recibe credenciales de este rol (AssumeRole); si no, de GetFederationToken.
  REKOGNITION_LIVENESS_ROLE_ARN: z.string().optional(),
  LIVENESS_MIN_CONFIDENCE: z.coerce.number().min(50).max(100).default(80),
  FACE_MATCH_THRESHOLD: z.coerce.number().min(80).max(100).default(95),
  ENROLLMENT_CODE_TTL_MINUTES: z.coerce.number().int().min(5).max(24 * 60).default(30),
})

export const env = environmentSchema.parse(process.env)