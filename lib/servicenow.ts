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
  id?: unknown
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
  findRitm(ritmNumber: string): Promise<PendingServiceNowRitm[]>
  listPendingRitms(page: number, status?: string): Promise<PendingServiceNowRitmPage>
  listQueryLogs(): Promise<ServiceNowQueryLog[]>
  listAuditEvents(): Promise<ServiceNowAuditEntry[]>
  processAccessOperation(input: ServiceNowAccessOperationRequest): Promise<ServiceNowAccessOperationResult>
  updateRitmStatus(input: ServiceNowTicketUpdateRequest): Promise<ServiceNowTicketUpdateResult>
}

function durationLabel(durationMs: number) {
  return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(durationMs / 1000)} s`
}

export const serviceNowGateway: ServiceNowGateway = {
  async findRitm(ritmNumber) {
    return queryServiceNowRitm(ritmNumber)
  },
  async listPendingRitms(page, status) {
    return getPendingServiceNowRitms(page, status)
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
