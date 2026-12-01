import { randomUUID } from 'node:crypto'
import {
  CompareFacesCommand, CreateFaceLivenessSessionCommand, GetFaceLivenessSessionResultsCommand, RekognitionClient,
} from '@aws-sdk/client-rekognition'
import { AssumeRoleCommand, GetFederationTokenCommand, STSClient } from '@aws-sdk/client-sts'
import { HttpError } from '../../utils/HttpError'
import type { LivenessResult } from './verificationDecision'

export type StreamingCredentials = { accessKeyId: string; secretAccessKey: string; sessionToken: string; expiration: string }

export type FaceService = {
  region: string
  createLivenessSession(): Promise<string>
  getLivenessResult(sessionId: string): Promise<LivenessResult>
  /** Mayor similitud (0-100) entre el rostro registrado y el capturado, o null si no hay rostro comparable. */
  compareFaces(registered: Buffer, captured: Buffer): Promise<number | null>
  /** Credenciales de 15 minutos que solo permiten transmitir video a una sesión de Face Liveness. */
  issueStreamingCredentials(userId: string): Promise<StreamingCredentials>
}

type Options = { region: string; accessKeyId: string; secretAccessKey: string; livenessRoleArn?: string }

// Lo único que el navegador puede hacer con las credenciales temporales.
const STREAMING_POLICY = JSON.stringify({
  Version: '2012-10-17',
  Statement: [{ Effect: 'Allow', Action: 'rekognition:StartFaceLivenessSession', Resource: '*' }],
})

/** Traduce fallos de AWS a un 502 sin filtrar detalles internos al cliente. */
async function callAws<T>(operation: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    const name = error instanceof Error ? error.name : 'UnknownError'
    console.error(`Amazon Rekognition/STS falló en ${operation}: ${name}.`)
    throw new HttpError(502, 'El servicio de verificación facial no está disponible. Intenta de nuevo en unos minutos.')
  }
}

export function createRekognitionFaceService({ region, accessKeyId, secretAccessKey, livenessRoleArn }: Options): FaceService {
  const credentials = { accessKeyId, secretAccessKey }
  const rekognition = new RekognitionClient({ region, credentials })
  const sts = new STSClient({ region, credentials })

  return {
    region,
    async createLivenessSession() {
      const output = await callAws('CreateFaceLivenessSession', () => rekognition.send(new CreateFaceLivenessSessionCommand({
        ClientRequestToken: randomUUID(),
        // Sin OutputConfig, la imagen de referencia vuelve en memoria y no queda copia en S3.
        Settings: { AuditImagesLimit: 0 },
      })))
      if (!output.SessionId) throw new HttpError(502, 'El servicio de verificación facial no devolvió una sesión.')
      return output.SessionId
    },
    async getLivenessResult(sessionId) {
      const output = await callAws('GetFaceLivenessSessionResults', () => rekognition.send(new GetFaceLivenessSessionResultsCommand({ SessionId: sessionId })))
      const bytes = output.ReferenceImage?.Bytes
      return { status: output.Status ?? 'UNKNOWN', confidence: output.Confidence ?? 0, referenceImage: bytes ? Buffer.from(bytes) : null }
    },
    async compareFaces(registered, captured) {
      try {
        const output = await rekognition.send(new CompareFacesCommand({
          SourceImage: { Bytes: registered },
          TargetImage: { Bytes: captured },
          SimilarityThreshold: 50,
          QualityFilter: 'AUTO',
        }))
        const similarities = (output.FaceMatches ?? []).map((match) => match.Similarity ?? 0)
        return similarities.length ? Math.max(...similarities) : null
      } catch (error) {
        // Rekognition responde InvalidParameterException cuando no encuentra un rostro: es un "no coincide".
        if (error instanceof Error && error.name === 'InvalidParameterException') return null
        return callAws('CompareFaces', () => Promise.reject(error))
      }
    },
    async issueStreamingCredentials(userId) {
      const output = await callAws('STS', () => livenessRoleArn
        ? sts.send(new AssumeRoleCommand({ RoleArn: livenessRoleArn, RoleSessionName: `techtrack-${userId}`, DurationSeconds: 900, Policy: STREAMING_POLICY }))
        : sts.send(new GetFederationTokenCommand({ Name: `tt-${userId}`.slice(0, 32), DurationSeconds: 900, Policy: STREAMING_POLICY })))
      const issued = output.Credentials
      if (!issued?.AccessKeyId || !issued.SecretAccessKey || !issued.SessionToken || !issued.Expiration) {
        throw new HttpError(502, 'No se pudieron emitir las credenciales de la cámara.')
      }
      return { accessKeyId: issued.AccessKeyId, secretAccessKey: issued.SecretAccessKey, sessionToken: issued.SessionToken, expiration: issued.Expiration.toISOString() }
    },
  }
}
