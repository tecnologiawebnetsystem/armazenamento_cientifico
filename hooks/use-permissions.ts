import { usePlatformContext } from "@/hooks/use-platform-context"
import type { Role } from "@/lib/types"

export type Capability = string

export function normalizeRole(role: Role | string | null | undefined): string {
  const aliases: Record<string, string> = {
    administrador: "admin",
    adm: "admin",
    anl: "analista",
    res: "responsavel",
    "responsável": "responsavel",
    pat: "patrocinador",
    aud: "auditor",
    sol: "solicitante",
  }
  const value = String(role ?? "").trim().toLowerCase()
  return aliases[value] ?? value
}

export function hasCapability(permissions: string[] | undefined, capability: Capability): boolean {
  return Boolean(permissions?.includes(capability))
}

export function hasEffectiveCapability(permissions: string[] | undefined, capability: Capability): boolean {
  return hasCapability(permissions, capability)
}

export function usePermissions() {
  const context = usePlatformContext()
  const permissions = context.data?.permissions ?? []

  return {
    ...context,
    permissions,
    role: context.data?.user?.perfil_nome ? normalizeRole(context.data.user.perfil_nome) : null,
    hasCapability: (capability: Capability) => hasCapability(permissions, capability),
  }
}

export function roleLabel(role: Role | string | null | undefined) {
  switch (normalizeRole(role)) {
    case "admin": return "Administrador"
    case "analista": return "Analista"
    case "responsavel": return "Responsável"
    case "patrocinador": return "Patrocinador"
    case "auditor": return "Auditor"
    case "solicitante": return "Solicitante"
    default: return String(role ?? "Permissão não informada")

  }
}

export function roleDescription(role: Role) {
  switch (normalizeRole(role)) {
    case "admin": return "Gerencia módulos e parâmetros administrativos do sistema."
    case "analista": return "Gerencia áreas de rede, relatórios, auditoria e mapa de acessos."
    case "responsavel": return "Consulta áreas de rede, relatórios e mapa de acessos."
    case "patrocinador": return "Acompanha áreas de rede, relatórios e mapa de acessos."
    case "auditor": return "Consulta registros de logs, auditoria e mapa de acessos."
    case "solicitante": return "Não possui acesso ao SIGAC."
    default: return ""
  }
}

export const allRoles: Role[] = ["admin", "analista", "responsavel", "patrocinador", "auditor", "solicitante"]

export function useCan(capability: Capability) {
  const { hasCapability } = usePermissions()
  return hasCapability(capability)
}

export function Can({ capability, children }: { capability: Capability; children: React.ReactNode }) {
  const allowed = useCan(capability)
  return allowed ? children : null
}
