export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED'

export type User = {
  _id: string
  name: string
  email: string
  role: 'TECHNICIAN' | 'ADMIN'
}

export type Equipment = {
  _id: string
  assetTag: string
  name: string
  type: string
  brand: string
  model: string
  serialNumber: string
  createdAt: string
}

export type Task = {
  _id: string
  title: string
  description: string
  problemReported: string
  diagnosis: string
  activities: string
  result: string
  recommendations: string
  evidence?: TaskEvidence[]
  equipment: Equipment | string
  status: TaskStatus
  statusHistory: { status: TaskStatus; changedAt: string }[]
  createdAt: string
  updatedAt: string
}

export type TaskEvidence = {
  _id: string
  filename: string
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
  size: number
  uploadedAt: string
  url: string
}

export type AdminActivity = Task & { owner: Pick<User, '_id' | 'name' | 'email'>; startLog?: TaskStartLogEntry[] }
export type AdminEquipment = Equipment & { owner: string }

export type AuthResult = { token: string; user: User }

export type Documentation = Pick<Task, 'problemReported' | 'diagnosis' | 'activities' | 'result' | 'recommendations'>

export type VoiceTaskDraft = {
  text: string
  draft: { title: string; description: string; equipmentId: string | null; technicianId: string | null }
}

export type VoiceDocumentationDraft = { text: string; sections: Partial<Documentation> }

// ---------- MVP3: biometría con Amazon Rekognition ----------

export type BiometricStatus = {
  configured: boolean
  enrolled: boolean
  enrolledAt: string | null
  consentAt: string | null
  consentVersion: string
}

/** Sesión de Face Liveness creada por el backend y credenciales temporales para transmitir el video. */
export type LivenessStart = {
  sessionId: string
  region: string
  credentials: { accessKeyId: string; secretAccessKey: string; sessionToken: string; expiration: string }
}

export type IdentityCheckMethod = 'IN_PERSON_ID' | 'VIDEO_CALL_ID' | 'HR_RECORD'

export type AdminBiometricTechnician = Pick<User, '_id' | 'name' | 'email'> & {
  enrolledAt: string | null
  activeCode: { expiresAt: string; attemptsLeft: number } | null
}

export type TaskStartLogEntry = {
  _id: string
  method: 'FACE' | 'ADMIN'
  outcome: 'APPROVED' | 'REJECTED'
  reason: string
  note: string
  authorizedBy: { name: string } | null
  createdAt: string
}
