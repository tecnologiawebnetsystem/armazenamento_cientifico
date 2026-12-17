"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"
import { ApiError, getProject, recordAuditEvent } from "@/lib/api-client"
import { useSession } from "@/hooks/use-session"

let auditDisabledUntil = 0

function reportAuditFailure(error: unknown) {
  if (error instanceof ApiError && error.status === 404) return
  if (typeof window !== "undefined") {
    auditDisabledUntil = Date.now() + 30_000
  }
}

function canSendAudit() {
  return Date.now() >= auditDisabledUntil
}
export function ActivityTracker() {
  const pathname = usePathname()
  const { user, isLoading: sessionLoading } = useSession()

  useEffect(() => {
    if (sessionLoading || !user || !canSendAudit()) return
    const projectMatch = pathname.match(/^\/projetos\/([^/]+)$/)
    if (projectMatch) {
      void getProject(decodeURIComponent(projectMatch[1]))
        .then((project) => recordAuditEvent({ action: "visualizar_pagina", entity: "pagina", entity_id: project.project.nome, details: { rota: pathname, projeto_nome: project.project.nome, projeto: project.project.nome, codigo: project.project.codigo } }))
        .catch(reportAuditFailure)
      return
    }
    void recordAuditEvent({ action: "visualizar_pagina", entity: "pagina", entity_id: pathname, details: { rota: pathname } }).catch(reportAuditFailure)
  }, [pathname, sessionLoading, user])

  useEffect(() => {
    if (sessionLoading || !user) return
    const handleSubmit = (event: SubmitEvent) => {
      if (!canSendAudit()) return
      const form = event.target instanceof HTMLFormElement ? event.target : null
      if (!form) return
      void recordAuditEvent({
        action: "enviar_formulario",
        entity: "formulario",
        entity_id: form.id || form.getAttribute("name") || undefined,
        details: {
          evento: "submit",
          formulario: form.id || form.getAttribute("name") || "sem_identificador",
          quantidade_campos: form.elements.length,
        },
      }).catch(() => undefined)
    }

    const handleDownloadClick = (event: MouseEvent) => {
      if (!canSendAudit()) return
      const anchor = event.target instanceof Element ? event.target.closest("a") as HTMLAnchorElement | null : null
      if (!anchor?.download && !anchor?.href) return
      const href = anchor.href
      if (anchor.download || /\.(pdf|csv|xlsx?|txt)(?:[?#]|$)/i.test(href)) {
        const filename = anchor.download || new URL(href).pathname.split("/").pop() || "arquivo"
        void recordAuditEvent({
          action: "download",
          entity: "arquivo",
          entity_id: filename.slice(0, 36),
          details: { nome: filename.slice(0, 120), rota_origem: window.location.pathname },
        }).catch(() => undefined)
      }
    }

    const handleError = (event: ErrorEvent) => {
      if (!canSendAudit()) return
      void recordAuditEvent({
        action: "erro_frontend",
        entity: "aplicacao",
        result: "erro",
        details: { tipo_erro: event.error instanceof Error ? event.error.name : "Erro de interface", rota: window.location.pathname },
      }).catch(() => undefined)
    }

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (!canSendAudit()) return
      void recordAuditEvent({
        action: "erro_frontend",
        entity: "aplicacao",
        result: "erro",
        details: { tipo_erro: event.reason instanceof Error ? event.reason.name : "Falha assíncrona", rota: window.location.pathname, tipo: "unhandled_rejection" },
      }).catch(() => undefined)
    }

    document.addEventListener("click", handleDownloadClick, true)
    document.addEventListener("submit", handleSubmit, true)
    window.addEventListener("error", handleError)
    window.addEventListener("unhandledrejection", handleUnhandledRejection)
    return () => {
      document.removeEventListener("click", handleDownloadClick, true)
      document.removeEventListener("submit", handleSubmit, true)
      window.removeEventListener("error", handleError)
      window.removeEventListener("unhandledrejection", handleUnhandledRejection)
    }
  }, [sessionLoading, user])

  return null
}
