import type {
  AdminActivity, AdminBiometricTechnician, AdminEquipment, AuthResult, BiometricStatus, Equipment, IdentityCheckMethod,
  LivenessStart, Task, TaskStatus, User, VoiceDocumentationDraft, VoiceTaskDraft,
} from './types'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api'

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
    this.name = 'ApiError'
  }
}

/** Centraliza el manejo de errores HTTP y adjunta el token cuando hay sesión. */
async function sendRequest<T>(path: string, options: RequestInit = {}, token?: string, signal?: AbortSignal): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const response = await fetch(`${API_URL}${path}`, { ...options, headers, signal })
  const payload = await response.json().catch(() => ({})) as { message?: string }
  signal?.throwIfAborted()
  if (!response.ok) throw new ApiError(payload.message ?? 'Ocurrió un error al procesar la solicitud.', response.status)
  return payload as T
}

function audioBody(audio: Blob) {
  const body = new FormData()
  body.append('audio', audio, 'dictado')
  return body
}

/** Cada espacio autenticado tiene su propio transporte cancelable. */
export function createApi(signal?: AbortSignal) {
  const request = <T>(path: string, options: RequestInit = {}, token?: string) => sendRequest<T>(path, options, token, signal)
  return {
    transcribeAudio: (token: string, audio: Blob) =>
      request<{ text: string }>('/voice/transcribe', { method: 'POST', body: audioBody(audio) }, token).then(({ text }) => text),
    dictateTaskDraft: (token: string, audio: Blob) =>
      request<VoiceTaskDraft>('/voice/task-draft', { method: 'POST', body: audioBody(audio) }, token),
    dictateAssignmentDraft: (token: string, audio: Blob) =>
      request<VoiceTaskDraft>('/voice/assignment-draft', { method: 'POST', body: audioBody(audio) }, token),
    dictateDocumentationDraft: (token: string, audio: Blob) =>
      request<VoiceDocumentationDraft>('/voice/documentation-draft', { method: 'POST', body: audioBody(audio) }, token),
    synthesizeSpeech: async (token: string, text: string) => {
      const response = await fetch(`${API_URL}/voice/speech`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ text }), signal })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as { message?: string }
        throw new ApiError(payload.message ?? 'No se pudo generar la lectura.', response.status)
      }
      const blob = await response.blob()
      signal?.throwIfAborted()
      return blob
    },
    register: (data: { name: string; email: string; password: string }) =>
      request<AuthResult>('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
    login: (data: { email: string; password: string }) =>
      request<AuthResult>('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
    me: async (token: string): Promise<User> => {
      const { user } = await request<{ user: Omit<User, '_id'> & { id: string } }>('/auth/me', {}, token)
      return { _id: user.id, name: user.name, email: user.email, role: user.role }
    },
    logout: (token: string) => request<{ message: string }>('/auth/logout', { method: 'POST' }, token),
    listTasks: (token: string) => request<{ tasks: Task[] }>('/tasks', {}, token).then(({ tasks }) => tasks),
    getTask: (token: string, id: string) => request<{ task: Task }>(`/tasks/${id}`, {}, token).then(({ task }) => task),
    getEvidenceImage: async (token: string, path: string) => {
      const response = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as { message?: string }
        throw new ApiError(payload.message ?? 'No se pudo cargar la evidencia.', response.status)
      }
      const blob = await response.blob()
      signal?.throwIfAborted()
      return blob
    },
    evidenceUrl: (path: string) => `${API_URL}${path}`,
    uploadEvidence: (token: string, id: string, image: File) => {
      const body = new FormData()
      body.append('image', image)
      return request<{ message: string; task: Task }>(`/tasks/${id}/evidence`, { method: 'POST', body }, token)
    },
    createTask: (token: string, data: { title: string; description: string; equipmentId: string }) =>
      request<{ task: Task }>('/tasks', { method: 'POST', body: JSON.stringify(data) }, token).then(({ task }) => task),
    updateTaskDocumentation: (token: string, id: string, data: Pick<Task, 'problemReported' | 'diagnosis' | 'activities' | 'result' | 'recommendations'>) =>
      request<{ message: string; task: Task }>(`/tasks/${id}/documentation`, { method: 'PATCH', body: JSON.stringify(data) }, token),
    updateTaskStatus: (token: string, id: string, status: TaskStatus) =>
      request<{ task: Task }>(`/tasks/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }, token).then(({ task }) => task),
    listEquipment: (token: string) => request<{ equipment: Equipment[] }>('/equipment', {}, token).then(({ equipment }) => equipment),
    getEquipmentHistory: (token: string, id: string) => request<{ equipment: Equipment; tasks: Task[] }>(`/equipment/${id}/history`, {}, token),
    listAdminActivities: (token: string) => request<{ activities: AdminActivity[] }>('/admin/activities', {}, token).then(({ activities }) => activities),
    getAdminTechnicians: (token: string) => request<{ technicians: User[]; equipment: AdminEquipment[] }>('/admin/technicians', {}, token),
    createAssignedTask: (token: string, data: { title: string; description: string; technicianId: string; equipmentId: string }) =>
      request<{ message: string; task: AdminActivity }>('/admin/tasks', { method: 'POST', body: JSON.stringify(data) }, token),
    getAdminTask: (token: string, id: string) => request<{ task: AdminActivity }>(`/admin/tasks/${id}`, {}, token).then(({ task }) => task),
    // MVP3: verificación facial (HU18, HU19, HU20).
    getBiometricStatus: (token: string) => request<BiometricStatus>('/biometrics/me', {}, token),
    startEnrollment: (token: string, data: { code: string; consent: boolean; consentVersion: string }) =>
      request<LivenessStart>('/biometrics/enrollment/session', { method: 'POST', body: JSON.stringify(data) }, token),
    completeEnrollment: (token: string, sessionId: string) =>
      request<{ message: string }>('/biometrics/enrollment/complete', { method: 'POST', body: JSON.stringify({ sessionId }) }, token),
    deleteBiometrics: (token: string) => request<{ message: string }>('/biometrics/me', { method: 'DELETE' }, token),
    startTaskVerification: (token: string, taskId: string) =>
      request<LivenessStart>(`/tasks/${taskId}/start/session`, { method: 'POST' }, token),
    completeTaskStart: (token: string, taskId: string, sessionId: string) =>
      request<{ message: string; task: Task }>(`/tasks/${taskId}/start`, { method: 'POST', body: JSON.stringify({ sessionId }) }, token),
    getAdminBiometrics: (token: string) =>
      request<{ configured: boolean; technicians: AdminBiometricTechnician[] }>('/admin/biometrics', {}, token),
    issueEnrollmentCode: (token: string, technicianId: string, data: { identityCheckMethod: IdentityCheckMethod; identityConfirmed: boolean; note: string }) =>
      request<{ message: string; code: string; expiresAt: string }>(`/admin/technicians/${technicianId}/enrollment-code`, { method: 'POST', body: JSON.stringify(data) }, token),
    adminStartTask: (token: string, taskId: string, data: { identityConfirmed: boolean; reason: string }) =>
      request<{ message: string; task: AdminActivity }>(`/admin/tasks/${taskId}/start`, { method: 'POST', body: JSON.stringify(data) }, token),
    createEquipment: (token: string, data: Omit<Equipment, '_id' | 'createdAt'>) =>
      request<{ equipment: Equipment }>('/equipment', { method: 'POST', body: JSON.stringify(data) }, token).then(({ equipment }) => equipment),
  }
}

export const api = createApi()
