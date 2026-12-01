"use client"

import { useMemo, useState } from "react"
import useSWR, { useSWRConfig } from "swr"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { ApiError, getResponsibleAreas, updateProject } from "@/lib/api-client"
import { Building2Icon, CircleCheckIcon, ClipboardListIcon } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ProjectOperationAlertDialog } from "@/components/shared/project-operation-alert-dialog"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { Project, ProjectStatus } from "@/lib/types"

const statusOptions: { value: ProjectStatus; label: string }[] = [
  { value: "ativo", label: "Ativo" },
  { value: "encerrado", label: "Concluído" },
  { value: "pausado", label: "Pausado" },
]

export function ProjectInfoTab({
  project,
}: {
  project: Project
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [isEditing, setIsEditing] = useState(searchParams.get("editar") === "1")
  const [nome, setNome] = useState(project.nome)
  const [areaResponsavel, setAreaResponsavel] = useState(project.areaResponsavel)
  const { mutate } = useSWRConfig()
  const [pastaMae, setPastaMae] = useState(project.pastaMae)
  const [descricao, setDescricao] = useState(project.descricao)
  const [status, setStatus] = useState(project.status)
  const [saving, setSaving] = useState(false)
  const [operationAlert, setOperationAlert] = useState<{ title: string; description: string } | null>(null)
  const { data: responsibleAreasData } = useSWR("responsible-areas", getResponsibleAreas, { revalidateOnFocus: false })
  const responsibleAreas = useMemo(() => {
    const areas = responsibleAreasData?.areas ?? []
    const options = areas.map((area) => ({ value: area.id, label: area.nome })).filter((area) => area.value && area.label)
    if (areaResponsavel && !options.some((area) => area.value === areaResponsavel)) {
      options.push({ value: areaResponsavel, label: areaResponsavel })
    }
    return Array.from(new Map(options.map((area) => [area.value, area])).values()).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))
  }, [areaResponsavel, responsibleAreasData?.areas])

  const statusLabel = statusOptions.find((option) => option.value === status)?.label ?? status
  async function handleSave() {
    setSaving(true)
    try {
      const updated = await updateProject(project.id, { nome: nome.trim(), areaResponsavel, pastaMae, descricao, status })
      setNome(updated.project.nome)
      await mutate(["project", project.id])
      setIsEditing(false)
      router.refresh()
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 403) {
        setOperationAlert({
          title: "Não autorizado",
          description: "Seu perfil não tem permissão para alterar esta área de rede. Se você acredita que deveria ter acesso, solicite a liberação ao administrador responsável pelo SIGAC.",
        })
      } else {
        setOperationAlert({
          title: "Não foi possível salvar as alterações",
          description: error instanceof Error ? error.message : "Ocorreu um erro inesperado ao salvar as alterações.",
        })
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <ProjectOperationAlertDialog
        open={operationAlert !== null}
        onOpenChange={(open) => {
          if (!open) setOperationAlert(null)
        }}
        title={operationAlert?.title ?? ""}
        description={operationAlert?.description ?? ""}
      />
      <div className="grid gap-3 sm:grid-cols-3" aria-label="Resumo do projeto">
        <div className="flex items-center gap-3 border-l-4 border-petrobras-green bg-petrobras-green/5 px-4 py-3">
          <CircleCheckIcon className="size-5 text-petrobras-green" aria-hidden="true" />
          <div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Status atual</p><p className="font-semibold text-foreground">{statusLabel}</p></div>
        </div>
        <div className="flex items-center gap-3 border-l-4 border-petrobras-blue bg-petrobras-blue/5 px-4 py-3">
          <Building2Icon className="size-5 text-petrobras-blue" aria-hidden="true" />
          <div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Área responsável</p><p className="font-semibold text-foreground">{areaResponsavel || "Não informada"}</p></div>
        </div>
      </div>

      <Card className="overflow-hidden border-border/80 shadow-sm">
      <CardHeader className="border-b bg-muted/30 px-5 py-5 sm:px-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-petrobras-green">Área de rede científica</p>
            <div className="flex items-center gap-3"><div className="flex size-11 items-center justify-center rounded-xl bg-petrobras-green text-primary-foreground"><ClipboardListIcon className="size-6" aria-hidden="true" /></div><CardTitle className="text-2xl tracking-tight">{project.nome}</CardTitle></div>
            <CardDescription>
              {isEditing ? "Edite os dados da área de rede e salve as alterações." : "Visão geral dos dados desta área de rede em modo somente leitura."}
            </CardDescription>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {isEditing ? <><Button variant="outline" onClick={() => { setNome(project.nome); setIsEditing(false) }} disabled={saving}>Cancelar</Button><Button onClick={handleSave} disabled={saving || nome.trim().length < 2 || nome.trim().length > 200}>{saving ? "Salvando..." : "Salvar alterações"}</Button></> : <Button variant="outline" onClick={() => setIsEditing(true)}>Editar</Button>}
            <div className="flex items-center gap-2 rounded-full border border-petrobras-green/30 bg-petrobras-green/10 px-3 py-1.5 text-sm font-semibold text-petrobras-green">
            <span className="size-2 rounded-full bg-petrobras-green" aria-hidden="true" />
            {statusOptions.find((option) => option.value === status)?.label ?? status}
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6 px-5 py-6 sm:px-7">
        <div className="grid gap-5 md:grid-cols-[minmax(0,1.4fr)_minmax(220px,0.6fr)]">
          <Field>
            <FieldLabel htmlFor="nome">Área de Rede</FieldLabel>
            <Input id="nome" value={nome} onChange={(event) => setNome(event.target.value)} disabled={!isEditing} required minLength={2} maxLength={200} aria-invalid={isEditing && nome.trim().length < 2} className="h-11 bg-muted/50" />
          </Field>
          <Field>
            <FieldLabel htmlFor="id">Identificador</FieldLabel>
            <Input id="id" value={project.id} disabled className="h-11 font-mono text-muted-foreground" />
          </Field>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="caminho-pasta">Caminho da pasta mãe</FieldLabel>
            <Input id="caminho-pasta" value={pastaMae} onChange={(event) => setPastaMae(event.target.value)} disabled={!isEditing} placeholder="Ex.: \\servidor\\pasta-mae" className="h-11 bg-muted/50 font-mono text-sm" />
          </Field>
          <Field>
            <FieldLabel htmlFor="area">Área responsável</FieldLabel>
            <Select value={areaResponsavel || undefined} onValueChange={(value) => setAreaResponsavel(value ?? "")} disabled={!isEditing}>
              <SelectTrigger id="area" className="h-11 w-full bg-muted/50"><SelectValue placeholder="Selecione a área responsável" /></SelectTrigger>
              <SelectContent><SelectGroup>{responsibleAreas.map((area) => <SelectItem key={area.value} value={area.value}>{area.label}</SelectItem>)}</SelectGroup></SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="status">Status do projeto</FieldLabel>
            <Select value={status} onValueChange={(value) => setStatus(value as ProjectStatus)} disabled={!isEditing}>
              <SelectTrigger id="status" className="h-11 w-full"><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup>{statusOptions.map((opt) => <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>)}</SelectGroup></SelectContent>
            </Select>
          </Field>
        </div>

        <Field>
          <FieldLabel htmlFor="descricao">Descrição e contexto</FieldLabel>
          <Textarea id="descricao" rows={6} value={descricao} onChange={(event) => setDescricao(event.target.value)} disabled={!isEditing} className="resize-y bg-muted/50" />
          <FieldDescription className="flex flex-wrap gap-x-2 gap-y-1">
            <span>Criado em {new Date(project.criadoEm).toLocaleDateString("pt-BR")}</span>
            <span aria-hidden="true">·</span>

          </FieldDescription>
        </Field>
      </CardContent>

      </Card>
    </div>
  )
}
