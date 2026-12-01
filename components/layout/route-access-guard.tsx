"use client"

import { usePathname, useRouter } from "next/navigation"
import { ShieldXIcon } from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { usePermissions } from "@/hooks/use-permissions"
import { routeMatches } from "@/lib/role-access"

export function RouteAccessGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { menus, permissions, role, isReady, error } = usePermissions()
  const hasServiceNowPermission = pathname === "/integracoes/servicenow" && (role === "admin" || permissions.includes("integracao-servicenow"))
  const isAuthorized = menus.some((menu) => routeMatches(pathname, menu.rota)) || hasServiceNowPermission
  const fallbackRoute = menus[0]?.rota ?? "/forbidden"

  if (error) {
    return <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm leading-6 text-foreground">Não foi possível confirmar suas permissões. Atualize a página para tentar novamente.</p>
  }

  if (!isReady) {
    return <p role="status" aria-live="polite" className="rounded-lg border border-border bg-card p-4 text-sm leading-6 text-muted-foreground">Verificando seu acesso ao módulo…</p>
  }

  if (!isAuthorized) {
    return (
      <>
        <div aria-hidden="true" className="min-h-[45vh]" />
        <AlertDialog open>
          <AlertDialogContent className="overflow-hidden border border-petrobras-yellow/40 p-0 shadow-xl sm:max-w-md">
            <div aria-hidden="true" className="h-1.5 bg-gradient-to-r from-petrobras-green via-petrobras-green to-petrobras-yellow" />
            <div className="flex flex-col gap-5 p-5 sm:p-6">
              <AlertDialogHeader className="gap-3">
                <AlertDialogMedia className="mb-0 rounded-xl bg-petrobras-yellow/15 text-petrobras-green">
                  <ShieldXIcon aria-hidden="true" />
                </AlertDialogMedia>
                <div className="flex flex-col gap-2">
                  <AlertDialogTitle className="text-lg font-semibold">Acesso não autorizado</AlertDialogTitle>
                  <AlertDialogDescription className="text-sm leading-6 text-foreground/75">
                    Seu perfil não tem permissão para acessar esta página. Solicite a liberação ao administrador responsável pelo SIGAC.
                  </AlertDialogDescription>
                </div>
              </AlertDialogHeader>
              <AlertDialogFooter className="-mx-5 -mb-5 border-t-petrobras-yellow/20 bg-petrobras-yellow/5 sm:-mx-6 sm:-mb-6">
                <AlertDialogAction
                  onClick={() => router.replace(fallbackRoute)}
                  className="bg-petrobras-green text-primary-foreground hover:bg-petrobras-green/90 focus-visible:ring-petrobras-yellow"
                >
                  Ir para uma área autorizada
                </AlertDialogAction>
              </AlertDialogFooter>
            </div>
          </AlertDialogContent>
        </AlertDialog>
      </>
    )
  }

  return children
}
