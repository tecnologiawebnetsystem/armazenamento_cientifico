/**
 * Tipos de domínio da Plataforma de Armazenamento Científico.
 *
 * Estes tipos espelham o contrato persistente implementado pelo backend FastAPI
 * e consumido pelo frontend através do cliente HTTP único.
 */

/**
 * Perfis de acesso da plataforma (profiles.role), alinhados ao CAV4:
 * - `admin`        → ADM, Administrador (gerencia módulos e parâmetros do sistema)
 * - `analista`     → ANL, Analista (gerencia áreas de rede, relatórios, auditoria e mapa de acessos)
 * - `responsavel`  → RES, Responsável (consulta áreas de rede, relatórios e mapa de acessos)
 * - `patrocinador` → PAT, Patrocinador (consulta áreas de rede, relatórios e mapa de acessos)
 * - `auditor`      → AUD, Auditor (logs, auditoria e mapa de acessos)
 * - `solicitante`  → SOL, Solicitante (sem acesso ao SIGAC)
 */
export type Role =
  "admin" | "analista" | "responsavel" | "patrocinador" | "auditor" | "solicitante"

/** Papel global ou de participação dentro de um projeto. */
export type ProjectMemberRole = Role

export type ProjectStatus = "ativo" | "em_implantacao" | "pausado" | "encerrado"

export interface User {
  id: string
  userId?: string
  nome: string
  email: string
  cargo: string
  area: string
  avatarUrl?: string
  ultimoLogin?: string | null
  /** Papel efetivo resolvido a partir dos papéis corporativos do CAV4. */
  role: Role
  /** Claims recebidos do CAV4, mantidos para diagnóstico e UI contextual. */
  roles?: string[]
  permissions?: string[]
  perfilId?: string
  perfilNome?: string
  perfilRole?: string | null
  chaveCav4?: string | null
  criadoEm: string
}

export interface ProjectMember {
  projectId: string
  userId: string
  papel?: ProjectMemberRole | string | null
  adicionadoEm: string
}

export interface ProjectMemberUser {
  id: string
  userId: string
  nome?: string | null
  email?: string | null
  perfilId?: string | null
  perfilNome?: string | null
  perfilRole?: string | null
}

export interface ProjectMemberRecord extends ProjectMember {
  user: ProjectMemberUser
}

export interface Project {
  /** Chave técnica interna (surrogate key). */
  id: string
  nome: string
  /** Código/identificador único de negócio informado no cadastro. */
  codigo: string
  /** Área (gerência) responsável pelo projeto. */
  areaResponsavel: string
  /** Gestores do projeto — um projeto pode ter mais de um gerente. */
  gestoresIds: string[]
  /** Nomes dos responsáveis pela área de rede, quando retornados pelo mapa. */
  responsaveis?: string[]
  /** Grupo do Azure AD com acesso de escrita no projeto. */
  grupoAdEscrita: string
  /** Grupo do Azure AD com acesso de leitura no projeto. */
  grupoAdLeitura: string
  /** Role do Identidade com permissão de escrita. */
  roleIdentidadeEscrita: string
  /** Role do Identidade com permissão de leitura. */
  roleIdentidadeLeitura: string
  /** Número da tarefa do ServiceNow (Snow) que originou a demanda. */
  numeroTarefaSnow: string
  /** Caminho da pasta mãe do projeto no repositório de arquivos. */
  pastaMae: string
  descricao: string
  status: ProjectStatus
  /** Data de criação do projeto (informada no cadastro). */
  criadoEm: string
  atualizadoEm: string
  /** Preenchido pela API a partir de ProjectMember. */
  participantesIds?: string[]
  totalMembrosAcesso?: number
  armazenamentoUsadoMb?: number
}

export interface FileNode {
  id: string
  projectId: string
  parentId: string | null
  tipo: "pasta" | "arquivo"
  nome: string
  name?: string
  tamanho?: number
  mimeType?: string
  criadoPor: string
  criadoEm: string
  atualizadoEm: string
}

export type SessionUser = User

export interface ResponsibleArea {
  id: string
  nome: string
  prefixo: string
  next_number?: number
  proximoCodigo?: string
}

export interface PlatformMenu {
  id: string
  nome: string
  rota: string
  icone: string
  ordem: number
  parent_id?: string | null
}

export interface DashboardCardConfig {
  id: string
  key: string
  titulo: string
  descricao: string
  metrica: string
  rota: string
  ordem: number
}

export interface PlatformContext {
  user: {
    id: string
    email: string
    nome: string
    perfil_id: string
    perfil_nome: string
  } | null
  permissions: string[]
  modules: Array<{
    id: string
    nome: string
    rota: string
    icone: string
    ordem: number
  }>
  menus: PlatformMenu[]
  dashboardCards: DashboardCardConfig[]
}

export interface PlatformCatalogs {
  areas: ResponsibleArea[]
  perfis: Array<{ id: string; nome: string; descricao?: string }>
  modulos: Array<{
    id: string
    nome: string
    rota: string
    icone: string
    ordem: number
    ativo: boolean
  }>
  permissoes: Array<{
    id: string
    modulo_id: string
    nome: string
    descricao: string
    ativo: boolean
  }>
  statusProjetos: Array<{
    id: string
    codigo: string
    nome: string
    cor: string
    ordem: number
    ativo: boolean
    permite_edicao: boolean
  }>
  tiposRelatorios: Array<{
    id: string
    codigo: string
    nome: string
    descricao: string
    formatos: string
    ativo: boolean
  }>
}

/** Ação registrada na trilha de auditoria da plataforma. */
export type ActivityAction =
  | "login"
  | "logout"
  | "criar-projeto"
  | "editar-projeto"
  | "excluir-projeto"
  | "adicionar-membro"
  | "atualizar-membro"
  | "remover-membro"
  | "criar-solicitacao-acesso"
  | "aprovar-solicitacao"
  | "negar-solicitacao"
  | "atualizar-papel-usuario"
  | "atualizar-matriz-permissoes"
  | "atualizar-parametros"
  | "consultar-mapa-acessos"
  | "consultar-area-rede"
  | "consultar-grupos-projeto"
  | "consultar-membros-projeto"
  | "exportar-logs"
  | "exportar-relatorio"
  | "login-falha"
  | "sessao-expirada"
  | "alterar-senha"
  | "ativar-projeto"
  | "pausar-projeto"
  | "alterar-responsaveis"
  | "sincronizacao-inicio"
  | "sincronizacao-sucesso"
  | "sincronizacao-falha"
  | "ler-pasta"
  | "upload-arquivo"
  | "download-arquivo"
  | "excluir-arquivo"
  | "alterar-tamanho-pasta"
  | "conceder-acesso"
  | "remover-acesso"
  | "alterar-permissoes"
  | "criar-grupo"
  | "alterar-membros-grupo"
  | "alterar-permissoes-grupo"
  | "gerar-relatorio"
  | "download-relatorio"
  | "alterar-configuracoes"
  | "acesso-negado"
  | "tentativa-invalida"
  | "acao-administrativa"
  | "erro-rede"
  | "timeout"
  | "pasta-indisponivel"
  | "erro-banco"
  | "erro-integracao"
  | "cav4_authorization" // ← adicionar
  | "conceder-papel" // ← opcional, para o futuro
  | "revogar-papel" // ← opcional, para o futuro
  | string

export interface ActivityLog {
  id: string
  userId: string
  userName?: string | null
  userEmail?: string | null
  acao: ActivityAction
  entidade: string
  entidadeId: string
  detalhes: string
  criadoEm: string
  resultado?: "sucesso" | "erro" | "informativo"
  correlacaoId?: string | null
  metodoHttp?: string | null
  rota?: string | null
  duracaoMs?: number | null
  ipAddress?: string | null
  projetoId?: string | null
  projetoNome?: string | null
}

export interface AccessMapRow {
  userId: string
  groupId?: string
  groupName?: string
  groupAccessLevel?: string
  userName: string
  userEmail: string
  userRole: Role
  area: string
  projectId: string
  projectName: string
  projectStatus: ProjectStatus
  resourceId: string
  resourceName: string
  resourceType: "pasta" | "arquivo" | "grupo" | "role"
  accessLevel: ProjectMemberRole | string
  lastViewedAt: string
}

export interface ProjectAccessMapGroup {
  nome: string
  fonte: string
  identificadores: string[]
  nivel: string
  principalType: "group" | "role"
}

export interface ProjectAccessMapResponse {
  project?: Project
  projectId: string
  groups: ProjectAccessMapGroup[]
  members: ProjectMemberRecord[]
  source: string
  consultedAt: string
}

export interface DashboardSummary {
  projects: Project[]
  totalMembros: number
  totalMapas: number
  armazenamentoMb: number
  pendencias: number
  activity: ActivityLog[]
  source: "database"
  consultedAt: string
}

export interface AccessMapResponse {
  source: "database"
  consultedAt: string
  summary: {
    users: number
    projects: number
    folders: number
    files: number
    groups?: number
    relationships: number
  }
  rows: AccessMapRow[]
}

export interface ReportInconsistency {
  areaId: string
  area: string
  projetoId?: string
  projeto?: string
  codigo?: string
  status?: string
  grupo?: string
  tipo: "area-sem-projeto" | "projeto-sem-grupo" | "grupo-incompleto"
  descricao: string
}

export interface InconsistencyReport {
  total: number
  inconsistencias: ReportInconsistency[]
}

export interface ProjectReport {
  filtros: {
    periodoDe?: string
    periodoAte?: string
    status?: ProjectStatus | "todos"
    area?: string
    projectId?: string
    gestorId?: string
  }
  indicadores: {
    totalProjetos: number
    ativos: number
    suspensos: number
    concluidos: number
    armazenamentoUsadoMb: number
    totalMembros: number
    totalMapas: number
  }
  porArea: { area: string; total: number }[]
  porStatus: { status: ProjectStatus; total: number }[]
  projetos: (Project & {
    totalMapas: number
    totalMembros: number
    responsaveis?: string[]
    parentFolder?: string | null
  })[]
}
