import {
  getActivityLogs,
  getPendingServiceNowRitms,
  getServiceNowQueryHistory,
  processServiceNowGroup,
  queryServiceNowRitm,
  updateServiceNowRitmStatus,
} from "@/lib/api-client"

export type ServiceNowRequestStatus = "Aberto" | "Em processamento" | "Concluído" | "Falha"
export type AccessOperation = "concessao" | "revogacao"

export interface ServiceNowResponsible {
  name: string
  email: string
  role: string
}

export interface ServiceNowAccessGroup {
  id: string
  name: string
  permission: "Leitura" | "Leitura e gravação"
  currentAccess: "Com acesso" | "Sem acesso"
  members: number
  operation: AccessOperation
  status: "Pendente" | "Concluído"
}

export interface ServiceNowOperationRun {
  status: "Pendente" | "Processando" | "Concluído" | "Falha"
  attempts: number
  attemptedAt?: string
  failureCategory?: "Integração" | "Regra de acesso" | "Permissão"
  message?: string
}

export interface ServiceNowAuditEntry {
  id: string
  ritmNumber: string
  timestamp: string
  category: "Consulta" | "Concessão" | "Revogação" | "Atualização"
  title: string
  description: string
  status: "Concluído" | "Pendente" | "Falha"
  actor: string
  groupId?: string
  correlationId?: string
  action?: string
}

export interface ServiceNowNetworkArea {
  name: string
  path: string
  description: string
  responsibleArea: string
  attributes: Array<{ label: string; value: string }>
}

export interface ServiceNowRitm {
  ritmNumber: string
  requestNumber: string
  requestedBy: string
  requestedAt: string
  status: ServiceNowRequestStatus
  networkArea: ServiceNowNetworkArea
  responsibles: ServiceNowResponsible[]
  accessGroups: ServiceNowAccessGroup[]
  queryInfo?: {
    source: string
    queriedAt: string
    durationMs?: number
    correlationId?: string
  }
}

export interface ServiceNowQueryLog {
  id: string
  ritmNumber: string
  timestamp: string
  status: "Sucesso" | "Não encontrado" | "Falha de integração"
  duration: string
  actor: string
  message?: string
  correlationId?: string
}

export interface ServiceNowAccessOperationRequest {
  ritmNumber: string
  requestNumber: string
  groupId: string
  operation: AccessOperation
  networkArea: ServiceNowNetworkArea
  responsibles: ServiceNowResponsible[]
}

export interface ServiceNowAccessOperationResult {
  operationId: string
  status: "Concluído" | "Falha"
  completedAt: string
  failureCategory?: "Integração" | "Regra de acesso" | "Permissão"
  message: string
}

export interface ServiceNowTicketUpdateRequest {
  ritmNumber: string
  status: "Concluído"
}

export interface ServiceNowTicketUpdateResult {
  status: "Concluído" | "Falha"
  updatedAt: string
  failureCategory?: "Integração" | "Regra de acesso" | "Permissão"
  message: string
}

export type PendingServiceNowRitm = {
  IDENTIFICADOR_PAI: string
  Status: string
  Atendente: unknown
  cat_operacional_n2: unknown
  cat_operacional_n3: unknown
  mesa_atendimento: unknown
  motivo_cancelamento: unknown
  impacto: unknown
  data_atualizacao: unknown
  data_registro: unknown
  dados_formulario: unknown
  notas_de_trabalho: unknown
  origemConsultaManual?: boolean
}

export type PendingServiceNowRitmPage = {
  items: PendingServiceNowRitm[]
  page: number
  limit: 15
  hasNext: boolean
}

export interface ServiceNowGateway {
  findRitm(ritmNumber: string): Promise<ServiceNowRitm | null>
  listPendingRitms(page: number): Promise<PendingServiceNowRitmPage>
  listQueryLogs(): Promise<ServiceNowQueryLog[]>
  listAuditEvents(): Promise<ServiceNowAuditEntry[]>
  processAccessOperation(input: ServiceNowAccessOperationRequest): Promise<ServiceNowAccessOperationResult>
  updateRitmStatus(input: ServiceNowTicketUpdateRequest): Promise<ServiceNowTicketUpdateResult>
}

const validRequestStatuses = new Set<ServiceNowRequestStatus>(["Aberto", "Em processamento", "Concluído", "Falha"])
const validPermissions = new Set<ServiceNowAccessGroup["permission"]>(["Leitura", "Leitura e gravação"])

export function validateServiceNowRitmPayload(payload: unknown): { data: ServiceNowRitm | null; issues: string[] } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { data: null, issues: ["A resposta do ServiceNow não é um objeto válido."] }
  }

  const request = payload as Partial<ServiceNowRitm>
  const issues: string[] = []
  if (typeof request.ritmNumber !== "string" || !/^RITM\d{5,}$/i.test(request.ritmNumber)) issues.push("Número do RITM ausente ou inválido.")
  if (typeof request.requestNumber !== "string" || !request.requestNumber.trim()) issues.push("Número da solicitação ausente.")
  if (typeof request.requestedBy !== "string" || !request.requestedBy.trim()) issues.push("Solicitante ausente.")
  if (typeof request.requestedAt !== "string" || Number.isNaN(Date.parse(request.requestedAt))) issues.push("Data da solicitação ausente ou inválida.")
  if (!validRequestStatuses.has(request.status as ServiceNowRequestStatus)) issues.push("Status do RITM não reconhecido.")
  if (!request.networkArea || typeof request.networkArea !== "object") {
    issues.push("Dados da área de rede ausentes.")
  } else {
    if (typeof request.networkArea.name !== "string" || !request.networkArea.name.trim()) issues.push("Nome da área de rede ausente.")
    if (typeof request.networkArea.path !== "string" || !request.networkArea.path.trim()) issues.push("Caminho da área de rede ausente.")
    if (typeof request.networkArea.responsibleArea !== "string" || !request.networkArea.responsibleArea.trim()) issues.push("Área responsável ausente.")
    if (!Array.isArray(request.networkArea.attributes) || request.networkArea.attributes.length === 0 || request.networkArea.attributes.some((attribute) => !attribute || typeof attribute.label !== "string" || !attribute.label.trim() || typeof attribute.value !== "string" || !attribute.value.trim())) issues.push("Atributos necessários da área de rede ausentes ou inválidos.")
  }
  if (!Array.isArray(request.responsibles) || request.responsibles.length === 0 || request.responsibles.some((person) => !person || typeof person.name !== "string" || !person.name.trim() || typeof person.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(person.email) || typeof person.role !== "string" || !person.role.trim())) issues.push("A lista de responsáveis está vazia ou possui nome, e-mail ou função inválidos.")
  if (!Array.isArray(request.accessGroups) || request.accessGroups.length === 0 || request.accessGroups.some((group) => !group || typeof group.id !== "string" || !group.id || typeof group.name !== "string" || !group.name.trim() || !validPermissions.has(group.permission) || !["concessao", "revogacao"].includes(group.operation) || !Number.isInteger(group.members) || group.members < 0)) issues.push("A lista de grupos está vazia ou possui atributos inválidos.")

  return { data: issues.length === 0 ? request as ServiceNowRitm : null, issues }
}

function durationLabel(durationMs: number) {
  return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(durationMs / 1000)} s`
}

export const serviceNowGateway: ServiceNowGateway = {
  async findRitm(ritmNumber) {
    return queryServiceNowRitm(ritmNumber)
  },
  async listPendingRitms(page) {
    return getPendingServiceNowRitms(page)
  },
  async listQueryLogs() {
    const result = await getServiceNowQueryHistory({ page: 1, limit: 100 })
    return result.items.map((item) => ({
      id: item.id,
      ritmNumber: item.ritmNumber,
      timestamp: item.timestamp,
      status: item.status,
      duration: durationLabel(item.durationMs),
      actor: item.actor,
      message: item.message,
      correlationId: item.correlationId,
    }))
  },
  async listAuditEvents() {
    try {
      const [ritmLogs, groupLogs] = await Promise.all([
        getActivityLogs({ page: 1, limit: 100, entity: "servicenow_ritm" }),
        getActivityLogs({ page: 1, limit: 100, entity: "servicenow_access_group" }),
      ])
      return [...ritmLogs.logs, ...groupLogs.logs]
        .filter((log) => log.acao.startsWith("servicenow_"))
        .map((log): ServiceNowAuditEntry => {
          const failed = log.resultado === "erro"
          const isQuery = log.acao === "servicenow_ritm_query"
          const isSelection = log.acao === "servicenow_ritm_selected"
          const isGroupOperation = log.entidade === "servicenow_access_group"
          const [ritmNumber, groupId] = isGroupOperation ? log.entidadeId.split(":", 2) : [log.entidadeId, undefined]
          return {
            id: log.id,
            ritmNumber,
            timestamp: log.criadoEm,
            category: isQuery || isSelection ? "Consulta" : "Atualização",
            title: isSelection ? "Selecionou RITM no grid" : isQuery ? "Pesquisou RITM" : isGroupOperation ? "Solicitou operação de acesso" : "Solicitou atualização do status",
            description: failed ? "A solicitação não foi concluída; consulte o histórico para verificar o motivo." : "Solicitação confirmada pelo backend.",
            status: failed ? "Falha" : "Concluído",
            actor: log.userId || log.userName || "Chave de usuário indisponível",
            groupId,
            correlationId: log.correlacaoId ?? undefined,
            action: log.acao,
          }
        })
    } catch {
      return []
    }
  },
  async processAccessOperation(input) {
    return processServiceNowGroup(input.ritmNumber, input.groupId)
  },
  async updateRitmStatus(input) {
    return updateServiceNowRitmStatus(input.ritmNumber, input.status)
  },
}
