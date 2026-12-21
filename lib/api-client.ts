import { AUDIT_ACTIONS } from "@/lib/audit"
import type {
  ActivityAction,
  ProjectReport,
  AccessMapResponse,
  DashboardSummary,
  FileNode,
  Project,
  ProjectMemberRecord,
  User,
  SessionUser,
  PlatformCatalogs,
  PlatformContext,
} from "@/lib/types"
import type { PendingServiceNowRitm, PendingServiceNowRitmPage, ServiceNowAccessOperationResult, ServiceNowQueryLog, ServiceNowTicketUpdateResult } from "@/lib/servicenow"

const configuredApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim()
// No desenvolvimento, chamadas relativas passam pelo rewrite do Next e evitam CORS entre :3000 e :8080.
const API_BASE_URL = (
  process.env.NODE_ENV === "development" ? "" : configuredApiBaseUrl || ""
).replace(/\/$/, "")
const API_FAILURE_COOLDOWN_MS = 15_000
let apiUnavailableUntil = 0

export const API_CONFIG = {
  baseUrl: API_BASE_URL,
  usingExternalBackend: true,
  mode: "fastapi",
} as const

export class ApiError extends Error {
  status: number
  requestId: string | null
  method: string
  path: string

  constructor(
    status: number,
    message: string,
    options: { requestId?: string | null; method?: string; path?: string } = {}
  ) {
    super(message)
    this.status = status
    this.requestId = options.requestId ?? null
    this.method = options.method ?? "GET"
    this.path = options.path ?? ""
    this.name = "ApiError"
  }
}

async function fetchRequest(
  url: string,
  init?: RequestInit
): Promise<Response> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 60_000)

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...init?.headers,
      },
      cache: "no-store",
    })
  } finally {
    window.clearTimeout(timeout)
  }
}

type ApiErrorBody = {
  message?: string
  detail?: string
  request_id?: string
}

export function isApiError(error: unknown, status?: number): error is ApiError {
  return (
    error instanceof ApiError &&
    (status === undefined || error.status === status)
  )
}

export async function queryServiceNowRitm(ritmNumber: string) {
  return request<PendingServiceNowRitm[]>(`/api/servicenow/ritms/${encodeURIComponent(ritmNumber)}/query`, { method: "POST" })
}

export async function getPendingServiceNowRitms(page = 1, status?: string) {
  const query = new URLSearchParams({ page: String(page) })
  if (status) query.set("status", status)
  return request<PendingServiceNowRitmPage>(`/api/servicenow/ritms/pending?${query}`)
}

export type ServiceNowRitmPresenceResponse = {
  analysts: Array<{ key: string; name: string }>
}

export type ProjectPresenceResponse = {
  analysts: Array<{ key: string; name: string }>
}

export function heartbeatProjectPresence(projectId: string, clientId: string) {
  return request<ProjectPresenceResponse>(
    `/api/projects/${encodeURIComponent(projectId)}/presence/heartbeat`,
    { method: "POST", body: JSON.stringify({ client_id: clientId }) },
  )
}

export function leaveProjectPresence(projectId: string, clientId: string) {
  return request<void>(
    `/api/projects/${encodeURIComponent(projectId)}/presence/${encodeURIComponent(clientId)}`,
    { method: "DELETE" },
  )
}

export function heartbeatServiceNowRitmPresence(ritmNumber: string, clientId: string) {
  return request<ServiceNowRitmPresenceResponse>(
    `/api/servicenow/ritms/${encodeURIComponent(ritmNumber)}/presence/heartbeat`,
    { method: "POST", body: JSON.stringify({ client_id: clientId }) },
  )
}

export function leaveServiceNowRitmPresence(ritmNumber: string, clientId: string) {
  return request<void>(
    `/api/servicenow/ritms/${encodeURIComponent(ritmNumber)}/presence/${encodeURIComponent(clientId)}`,
    { method: "DELETE" },
  )
}

export async function getServiceNowQueryHistory(params: { page?: number; limit?: number; ritmNumber?: string } = {}) {
  const query = new URLSearchParams()
  if (params.page) query.set("page", String(params.page))
  if (params.limit) query.set("limit", String(params.limit))
  if (params.ritmNumber) query.set("ritm_number", params.ritmNumber)
  return request<{ items: Array<Omit<ServiceNowQueryLog, "duration"> & { durationMs: number }>; page: number; limit: number; total: number; totalPages: number }>(`/api/servicenow/query-history?${query}`)
}

export async function processServiceNowGroup(ritmNumber: string, groupId: string) {
  return request<ServiceNowAccessOperationResult>(
    `/api/servicenow/ritms/${encodeURIComponent(ritmNumber)}/groups/${encodeURIComponent(groupId)}/operations`,
    { method: "POST" },
  )
}

export async function updateServiceNowRitmStatus(
  ritmNumber: string,
  status: "Concluído"
) {
  return request<ServiceNowTicketUpdateResult>(
    `/api/servicenow/ritms/${encodeURIComponent(ritmNumber)}/status`,
    {
      method: "PUT",
      body: JSON.stringify({ status }),
    }
  )
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (Date.now() < apiUnavailableUntil) {
    throw new ApiError(
      503,
      "A API está temporariamente indisponível. A nova tentativa será feita automaticamente em alguns segundos."
    )
  }
  let res: Response
  try {
    res = await fetchRequest(`${API_BASE_URL}${path}`, init)
  } catch (error) {
    apiUnavailableUntil = Date.now() + API_FAILURE_COOLDOWN_MS
    throw error
  }
  if (!res.ok) {
    const body = (await res
      .json()
      .catch(() => ({ message: res.statusText }))) as ApiErrorBody
    throw new ApiError(
      res.status,
      body.message ?? body.detail ?? "Erro inesperado na requisição",
      {
        requestId: res.headers.get("x-request-id") ?? body.request_id ?? null,
        method: init?.method ?? "GET",
        path,
      }
    )
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

/** Faz download binário usando exatamente a mesma base, cookies e tratamento de erro da API. */
export async function downloadFile(path: string): Promise<Blob> {
  const res = await fetchRequest(`${API_BASE_URL}${path}`, {
    headers: { Accept: "application/octet-stream" },
  })
  if (!res.ok) {
    const contentType = res.headers.get("content-type") ?? ""
    let message = res.statusText || "Não foi possível gerar o arquivo"
    if (contentType.includes("application/json")) {
      const body = await res.json().catch(() => null)
      if (typeof body === "string") message = body
      else if (body && typeof body === "object")
        message = body.message ?? body.detail ?? message
    } else {
      const text = await res.text().catch(() => "")
      if (text.trim()) message = text.trim()
    }
    throw new ApiError(res.status, `${message} (HTTP ${res.status})`)
  }
  return res.blob()
}

/* ---------------------------------- Auth --------------------------------- */

export async function login(email: string) {
  try {
    const response = await request<void>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email }),
    })
    await recordAuditEvent({
      action: AUDIT_ACTIONS.LOGIN,
      entity: "sessao",
    }).catch(() => undefined)
    return response
  } catch (error) {
    await recordAuditEvent({
      action: AUDIT_ACTIONS.LOGIN_FAILED,
      entity: "sessao",
      result: "erro",
      details: { motivo: "Falha de autenticação" },
    }).catch(() => undefined)
    throw error
  }
}

export async function getProfilePhoto() {
  return request<{
    photo: string | null
    status: string
    reason: string | null
  }>("/api/auth/profile-photo")
}

export async function logout() {
  await recordAuditEvent({
    action: AUDIT_ACTIONS.LOGOUT,
    entity: "sessao",
  }).catch(() => undefined)
  return request<void>("/api/auth/logout", { method: "POST" })
}

export function recordAuditEvent(event: {
  action: ActivityAction
  entity?: string
  entity_id?: string
  project_id?: string
  details?: Record<string, unknown>
  result?: string
}) {
  const details = {
    rota: window.location.pathname,
    ...event.details,
  }

  return request<void>("/api/audit/events", {
    method: "POST",
    body: JSON.stringify({
      entity: "interface",
      result: "sucesso",
      ...event,
      details,
    }),
  })
}

export function getSession() {
  return request<{ user: SessionUser | null }>("/api/auth/session")
}

export function getPlatformContext() {
  return request<PlatformContext>("/api/platform/context")
}

/* ------------------------------- Catálogos -------------------------------- */

export function getCatalogs() {
  return request<PlatformCatalogs>("/api/catalogos")
}

export type ConfigurationResource =
  | "menus"
  | "modules"
  | "permissions"
  | "menu_permissions"
  | "profiles"
  | "profile_permissions"
  | "profile_modules"
  | "project_statuses"
  | "responsible_areas"
  | "report_types"
  | "report_fields"
  | "dashboard_cards"
export type ConfigurationRow = Record<string, unknown> & { id?: string }
export type AuditFolderParameter = {
  name: "AUDIT_FOLDER"
  value: string | null
  environment: string
  source: "local" | "aws"
}
export function getAuditFolderParameter() {
  return request<AuditFolderParameter>("/api/configuration-parameters/audit-folder")
}
export function getConfigurations(resource: ConfigurationResource) {
  return request<ConfigurationRow[]>(`/api/configurations/${resource}`)
}
export function createConfiguration(
  resource: ConfigurationResource,
  data: Record<string, unknown>
) {
  return request<ConfigurationRow>(`/api/configurations/${resource}`, {
    method: "POST",
    body: JSON.stringify(data),
  })
}
export function updateConfiguration(
  resource: ConfigurationResource,
  id: string,
  data: Record<string, unknown>
) {
  return request<ConfigurationRow>(
    `/api/configurations/${resource}/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(data) }
  )
}
export function deleteConfiguration(
  resource: ConfigurationResource,
  id: string
) {
  return request<void>(
    `/api/configurations/${resource}/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  )
}

export function getResponsibleAreas() {
  return request<{ areas: import("@/lib/types").ResponsibleArea[] }>(
    "/api/projects/areas"
  )
}

/* -------------------------------- Projects -------------------------------- */

export function getProjects(
  params: {
    nome?: string
    status?: string
    area?: string
    page?: number
    limit?: number
  } = {}
) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(
    ([key, value]) =>
      value !== undefined && value !== "" && query.set(key, String(value))
  )
  return request<{
    projects: Project[]
    pagination?: {
      page: number
      limit: number
      total: number
      totalPages: number
    }
  }>(`/api/projects${query.size ? `?${query}` : ""}`)
}

/** Lista minimalista de todos os projetos da plataforma (para seleção em Solicitar Acesso). */
export function getAllProjectsDirectory() {
  return request<{
    projects: Pick<Project, "id" | "nome" | "areaResponsavel">[]
  }>("/api/projects?all=true")
}

export function getProject(id: string) {
  return request<{ project: Project }>(`/api/projects/${id}`)
}

export type ResponsibleCandidate = { userId: string }

export function searchResponsibleCandidates(search: string) {
  const params = new URLSearchParams({ search })
  return request<ResponsibleCandidate[]>(
    `/api/projects/responsible-candidates?${params.toString()}`
  )
}

export function getProjectCodePreview(areaResponsavelId: string, areaResponsavel: string) {
  return request<{ codigo: string }>("/api/projects/code-preview", {
    method: "POST",
    body: JSON.stringify({ areaResponsavelId, areaResponsavel }),
  })
}

export function createProject(data: {
  nome: string
  criadoEm: string
  areaResponsavelId: string
  areaResponsavel: string
  gestoresIds: string[]
  numeroTarefaSnow: string
  pastaMae: string
  descricao: string
  participantesIds: string[]
}) {
  return request<{ project: Project }>("/api/projects", {
    method: "POST",
    body: JSON.stringify(data),
  })
}

export function updateProject(id: string, data: Partial<Project>) {
  return request<{ project: Project }>(`/api/projects/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  })
}

export function deleteProject(id: string) {
  return request<void>(`/api/projects/${id}`, { method: "DELETE" })
}

export type FolderAccessStatus =
  | "conforme"
  | "nivel_divergente"
  | "somente_sigac"
  | "somente_rede"
  | "nao_verificado"
  | "papel_aplicacao"

export type ProjectFolderAccessEntry = {
  grupo: string
  identificador: string | null
  sid: string | null
  tipo: string
  nivelSigac: string | null
  nivelRede: string | null
  direitosRede: string | null
  negado: boolean
  herdado: boolean
  situacao: FolderAccessStatus
  acessoAmplo: boolean
  fonteDiretorio: string
  membros: Array<{ login: string; nome: string; email: string }>
  membrosFonte: string | null
  membrosTruncados: boolean
}

export type ProjectFolderAccess = {
  projectId: string
  projectName: string
  pasta: string
  aclStatus: "ok" | "indisponivel" | "sem_pasta"
  aclMensagem: string | null
  herancaBloqueada: boolean | null
  proprietario: string | null
  entries: ProjectFolderAccessEntry[]
  alertas: string[]
  avisos: string[]
  consultadoEm: string
}

export function getProjectFolderAccess(projectId: string) {
  return request<ProjectFolderAccess>(
    `/api/projects/${projectId}/folder-access`
  )
}

export function getProjectAccessMap(projectId: string) {
  return request<{
    project: Project
    projectId: string
    groups: Array<{
      nome: string
      fonte: string
      identificadores: string[]
      nivel: string
      principalType: "group" | "role"
    }>
    members: ProjectMemberRecord[]
    source: string
    consultedAt: string
    gaps?: string[]
  }>(`/api/projects/${projectId}/access-map`)
}

export async function getProjectMembers(projectId: string) {
  const response = await request<
    { members?: ProjectMemberRecord[] } | ProjectMemberRecord[]
  >(`/api/projects/${encodeURIComponent(projectId)}/members`)
  return {
    members: Array.isArray(response) ? response : (response.members ?? []),
  }
}

export type ProjectMemberCandidate = {
  id: string
  userId: string
  perfilId: string | null
  perfilNome: string | null
  perfilRole: string | null
}

export function searchProjectMemberCandidates(
  projectId: string,
  search: string
) {
  const params = new URLSearchParams({ search })
  return request<ProjectMemberCandidate[]>(
    `/api/projects/${encodeURIComponent(projectId)}/member-candidates?${params}`
  )
}

export function addProjectMember(
  projectId: string,
  data: { userId: string; papel: string }
) {
  return request<ProjectMemberRecord>(
    `/api/projects/${encodeURIComponent(projectId)}/members`,
    { method: "POST", body: JSON.stringify(data) }
  )
}

export function updateProjectMember(
  projectId: string,
  userId: string,
  data: { papel: string }
) {
  return request<ProjectMemberRecord>(
    `/api/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
    { method: "PATCH", body: JSON.stringify(data) }
  )
}

export function deleteProjectMember(projectId: string, userId: string) {
  return request<void>(
    `/api/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
    { method: "DELETE" }
  )
}

/* --------------------------------- Folders -------------------------------- */

export function getFolders(projectId: string) {
  return request<{
    folders: FileNode[]
    source: "tabela" | "rede" | "tabela-fallback"
  }>(`/api/folders?projectId=${encodeURIComponent(projectId)}`)
}

export type FolderSyncScope = "all" | "folders" | "groups"

export type FolderSyncResult = {
  folders: FileNode[]
  inserted: number
  updated: number
  source: "rede" | "tabela"
  acl?: {
    folder: string
    groups: number
    inserted: number
    skipped: number
    members: number
    errors: string[]
    warnings?: string[]
  } | null
}

export function syncFolders(
  projectId: string,
  folders: FileNode[],
  scope: FolderSyncScope = "all"
) {
  return request<FolderSyncResult>(
    `/api/folders/sync?projectId=${encodeURIComponent(projectId)}&scope=${scope}`,
    {
      method: "POST",
      body: JSON.stringify({
        folders: folders
          .filter((folder) => folder.tipo !== "arquivo")
          .map((folder) => ({
            id: folder.id,
            name: folderNameForSync(folder),
            parent_id: folder.parentId,
            kind: "pasta",
            size_bytes: folder.tamanho ?? 0,
          })),
      }),
    }
  )
}

export function syncProjectGroups(projectId: string) {
  return syncFolders(projectId, [], "groups")
}

function folderNameForSync(folder: FileNode) {
  return folder.nome ?? folder.name ?? "Pasta sem nome"
}

/* -------------------------------- Dashboard -------------------------------- */

export function getDashboardSummary() {
  return request<DashboardSummary>("/api/dashboard/summary")
}

/* --------------------------------- Reports --------------------------------- */

export type ConfiguredReportField = {
  id: string
  report_code: string
  field_key: string
  label: string
  source_key: string
  display_order: number
  active: boolean
}

export function getReportFields(reportCode: string) {
  return request<{ reportCode: string; fields: ConfiguredReportField[] }>(
    `/api/report-fields?report_code=${encodeURIComponent(reportCode)}`
  )
}

export function getAccessMap() {
  return request<AccessMapResponse>("/api/access-map")
}

export function getAccessMapExportUrl(params: {
  format: string
  fields: string
  q?: string
  type?: string
  level?: string
  view?: string
}) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(
    ([key, value]) => value && query.set(key, value)
  )
  return `${API_BASE_URL}/api/access-map/export?${query.toString()}`
}

export function getInconsistencyReport(
  params: { area?: string; gestorId?: string; tipo?: string } = {}
) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(
    ([key, value]) => value && query.set(key, value)
  )
  return request<import("@/lib/types").InconsistencyReport>(
    `/api/reports/inconsistencies${query.size ? `?${query.toString()}` : ""}`
  )
}

export function getProjectReport(
  params: { status?: string; area?: string; gestorId?: string } = {}
) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(
    ([key, value]) => value && query.set(key, value)
  )
  return request<ProjectReport>(
    `/api/reports${query.size ? `?${query.toString()}` : ""}`
  )
}

export type ReportGroupAssignment = {
  id: string
  grupo: string
  identificador: string
  tipo: "group" | "role"
  nivel: "leitura" | "escrita" | "administrador"
  projetoId: string
  projeto: string
  codigo: string
  area: string
}

export function getReportGroups(
  params: {
    q?: string
    area?: string
    principalType?: "group" | "role"
    nivel?: "leitura" | "escrita" | "administrador"
  } = {}
) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(
    ([key, value]) => value && query.set(key, value)
  )
  return request<{ total: number; grupos: ReportGroupAssignment[] }>(
    `/api/reports/groups${query.size ? `?${query.toString()}` : ""}`
  )
}

export type ReportMemberLink = {
  projetoId: string | null
  projeto: string | null
  codigo: string | null
  area: string | null
  grupo: string | null
  papel: string | null
  nivel: string | null
  adicionadoEm: string | null
}

export type ReportMember = {
  id: string
  usuario: string
  nome: string
  email: string
  perfil: string | null
  vinculos: ReportMemberLink[]
}

export function getReportMembers(params: { q?: string; area?: string } = {}) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => value && query.set(key, value))
  return request<{ total: number; membros: ReportMember[] }>(
    `/api/reports/members${query.size ? `?${query.toString()}` : ""}`
  )
}

export function getProjectReportExportPath(params: {
  format: "csv" | "txt" | "pdf"
  fields: string[]
  status?: string
  area?: string
  gestorId?: string
}) {
  const query = new URLSearchParams({
    format: params.format,
    fields: params.fields.join(","),
  })
  if (params.status) query.set("status", params.status)
  if (params.area) query.set("area", params.area)
  if (params.gestorId) query.set("gestorId", params.gestorId)
  return `/api/reports/export?${query.toString()}`
}

/* --------------------------- Directory lookup ---------------------------- */

export async function getUsers() {
  const response = await request<User[] | { users: User[] }>("/api/users")
  return { users: Array.isArray(response) ? response : (response.users ?? []) }
}

/* ------------------------------ Activity logs ------------------------------ */

export type ActivityLogQuery = Record<string, string | number | undefined>

type ApiActivityLog = {
  id: string
  user_id?: string | null
  user_name?: string | null
  user_email?: string | null
  action?: string | null
  entity?: string | null
  entity_id?: string | null
  details?: unknown
  result?: string | null
  correlation_id?: string | null
  http_method?: string | null
  route?: string | null
  duration_ms?: number | null
  ip_address?: string | null
  project_id?: string | null
  project_name?: string | null
  created_at: string
}

export async function getActivityLogs(params: ActivityLogQuery = {}) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(
    ([key, value]) =>
      value !== undefined && value !== "" && query.set(key, String(value))
  )
  if (!query.has("page")) query.set("page", "1")
  if (!query.has("limit")) query.set("limit", "25")
  const response = await request<{
    items: ApiActivityLog[]
    page: number
    limit: number
    total: number
    total_pages: number
  }>(`/api/audit/logs?${query}`)
  return {
    logs: response.items.map((log) => ({
      id: log.id,
      user: null,
      userId: log.user_id ?? "",
      userName: log.user_name ?? log.user_id ?? null,
      userEmail: log.user_email ?? null,
      acao: log.action ?? "evento",
      entidade: log.entity ?? "interface",
      entidadeId: log.entity_id ?? "",
      detalhes:
        typeof log.details === "string"
          ? log.details
          : JSON.stringify(log.details ?? {}, null, 2),
      resultado:
        log.result === "informativo" ? ("informativo" as const) : log.result === "erro" ? ("erro" as const) : ("sucesso" as const),
      correlacaoId: log.correlation_id,
      metodoHttp: log.http_method,
      rota: log.route,
      duracaoMs: log.duration_ms,
      ipAddress: log.ip_address,
      projetoId: log.project_id,
      projetoNome: log.project_name,
      criadoEm: log.created_at,
    })),
    pagination: {
      page: response.page,
      limit: response.limit,
      total: response.total,
      totalPages: response.total_pages,
    },
  }
}

export type ActivityLogIntegrity = {
  status: "valido" | "divergente" | "sem_eventos_encadeados"
  verified_events: number
  legacy_events: number
  mismatches: number
  requested_limit: number
  scanned_events: number
  coverage: "completa_desde_ativacao" | "janela_recente"
  first_sequence: number | null
}

export function verifyActivityLogIntegrity(limit = 1000) {
  return request<ActivityLogIntegrity>(`/api/audit/integrity?limit=${limit}`)
}
