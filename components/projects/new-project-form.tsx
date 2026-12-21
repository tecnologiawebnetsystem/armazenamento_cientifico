"use client"

import { useEffect, useRef, useState } from "react"
import useSWR from "swr"
import { PageHeader } from "@/components/shared/page-layout"
import { useRouter } from "next/navigation"
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  FolderOpenIcon,
  Loader2Icon,
  SearchIcon,
} from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { hasCompleteNetworkAreaForm, isRitmNumberVerified, isScientificAreaRequestId } from "@/lib/servicenow-ritm-validation"
import { toast } from "sonner"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Button } from "@/components/ui/button"
import { ProjectOperationAlertDialog } from "@/components/shared/project-operation-alert-dialog"
import { ResponsibleUserAutocomplete } from "@/components/projects/responsible-user-autocomplete"
import {
  Card,
  CardContent,
  CardFooter,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  createProject,
  getProjectCodePreview,
  ApiError,
  getProjectFolderAccess,
  recordAuditEvent,
  syncFolders,
  syncProjectGroups,
  queryServiceNowRitm,
} from "@/lib/api-client"
import { getFormFieldId, getFormFieldValue } from "@/lib/servicenow-form-field-value"
import type { PendingServiceNowRitm } from "@/lib/servicenow"
import type { SessionUser } from "@/lib/types"

type NewProjectFormProps = {
  currentUser: SessionUser
  onCancel?: () => void
  onCreated?: (projectId: string) => void
  onBusyChange?: (busy: boolean) => void
  onDirtyChange?: (dirty: boolean) => void
  compact?: boolean
  idPrefix?: string
  initialSnowNumber?: string
  initialParentFolder?: string
  initialResponsibleId?: string
  initialDescription?: string
  initialResponsibleArea?: string
  initialResponsibleAreaId?: string
  useSessionResponsibleFallback?: boolean
}

export function NewProjectForm({
  currentUser,
  onCancel,
  onCreated,
  onBusyChange,
  onDirtyChange,
  compact = false,
  idPrefix,
  initialSnowNumber = "",
  initialParentFolder = "",
  initialResponsibleId = "",
  initialDescription = "",
  initialResponsibleArea = "",
  initialResponsibleAreaId = "",
  useSessionResponsibleFallback = true,
}: NewProjectFormProps) {
  const router = useRouter()
  const fieldId = (id: string) => idPrefix ? `${idPrefix}-${id}` : id
  const [nome, setNome] = useState("")
  const [criadoEm, setCriadoEm] = useState(
    () => new Date().toISOString().slice(0, 10)
  )
  const [areaResponsavel, setAreaResponsavel] = useState(initialResponsibleArea)
  const [areaResponsavelId, setAreaResponsavelId] = useState(initialResponsibleAreaId)
  const [gestorProjeto, setGestorProjeto] = useState(
    initialResponsibleId ||
      (useSessionResponsibleFallback
        ? currentUser.chaveCav4 || currentUser.userId || ""
        : "")
  )
  const [numeroTarefaSnow, setNumeroTarefaSnow] = useState(initialSnowNumber)
  const ritmInputRef = useRef(initialSnowNumber.trim().toUpperCase())
  const [pastaMae, setPastaMae] = useState(initialParentFolder)
  const [descricao, setDescricao] = useState(initialDescription)
  const [isSearchingRitm, setIsSearchingRitm] = useState(false)
  const [ritmLookupStatus, setRitmLookupStatus] = useState<"incompatible" | "not-found" | "error" | null>(null)
  const [verifiedRitmNumber, setVerifiedRitmNumber] = useState(initialSnowNumber.trim().toUpperCase() || null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [operationAlert, setOperationAlert] = useState<{ title: string; description: string } | null>(null)
  const [isSyncingNetwork, setIsSyncingNetwork] = useState(false)
  const [syncingFolderName, setSyncingFolderName] = useState("")
  const [syncSummary, setSyncSummary] = useState<{
    projectId: string
    projectName: string
  } | null>(null)

  const codePreviewKey = areaResponsavelId && areaResponsavel
    ? ["project-code-preview", areaResponsavelId, areaResponsavel] as const
    : null
  const { data: codePreview, error: codePreviewError, isLoading: isCodePreviewLoading } = useSWR(
    codePreviewKey,
    ([, areaId, areaName]) => getProjectCodePreview(areaId, areaName),
    { revalidateOnFocus: false, shouldRetryOnError: false },
  )
  const isBusy = isSubmitting || isSyncingNetwork || syncSummary !== null
  const isCurrentRitmVerified = isRitmNumberVerified(numeroTarefaSnow, verifiedRitmNumber)
  const canCreateProject = !ritmLookupStatus && !isSearchingRitm && isCurrentRitmVerified && hasCompleteNetworkAreaForm([
    numeroTarefaSnow,
    nome,
    criadoEm,
    areaResponsavel,
    areaResponsavelId,
    gestorProjeto,
    pastaMae,
    descricao,
  ])

  useEffect(() => {
    onBusyChange?.(isBusy)
  }, [isBusy, onBusyChange])

  useEffect(() => {
    onDirtyChange?.(hasUnsavedChanges)
  }, [hasUnsavedChanges, onDirtyChange])

  useEffect(() => {
    if (!compact || !hasUnsavedChanges || isBusy) return

    function warnBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ""
    }

    function warnBeforeInternalNavigation(event: MouseEvent) {
      const target = event.target
      if (!(target instanceof Element)) return
      const link = target.closest<HTMLAnchorElement>("a[href]")
      if (!link || link.target === "_blank" || link.origin !== window.location.origin) return
      if (window.confirm("Há alterações não salvas. Deseja sair e descartá-las?")) return
      event.preventDefault()
      event.stopPropagation()
    }

    window.addEventListener("beforeunload", warnBeforeUnload)
    document.addEventListener("click", warnBeforeInternalNavigation, true)
    return () => {
      window.removeEventListener("beforeunload", warnBeforeUnload)
      document.removeEventListener("click", warnBeforeInternalNavigation, true)
    }
  }, [compact, hasUnsavedChanges, isBusy])

  function handleSyncSummaryClose() {
    if (!syncSummary) return
    if (onCreated) {
      onCreated(syncSummary.projectId)
      return
    }
    router.push(`/projetos/${syncSummary.projectId}`)
  }

  function clearRitmPrefilledFields() {
    setGestorProjeto(useSessionResponsibleFallback ? currentUser.chaveCav4 || currentUser.userId || "" : "")
    setPastaMae("")
    setNome("")
    setDescricao("")
    setAreaResponsavel("")
    setAreaResponsavelId("")
    setHasUnsavedChanges(true)
  }

  async function handleRitmLookup() {
    const ritmNumber = numeroTarefaSnow.trim().toUpperCase()
    if (!/^RITM\d{5,}$/.test(ritmNumber)) {
      toast.error("Informe um RITM válido", { description: "Use o formato RITM0012345." })
      return
    }

    ritmInputRef.current = ritmNumber
    setNumeroTarefaSnow(ritmNumber)
    setVerifiedRitmNumber(null)
    setRitmLookupStatus(null)
    setIsSearchingRitm(true)

    clearRitmPrefilledFields()

    try {
      const records: PendingServiceNowRitm[] = await queryServiceNowRitm(ritmNumber)
      if (ritmInputRef.current !== ritmNumber) return

      const record = records[0]
      if (!record) {
        setRitmLookupStatus("not-found")
        toast.error("RITM não localizado", { description: "Confira o número e tente novamente." })
        return
      }

      if (!isScientificAreaRequestId(getFormFieldId(record.dados_formulario, "item_action"))) {
        setRitmLookupStatus("incompatible")
        return
      }

      clearRitmPrefilledFields()
      const formData = record.dados_formulario
      const responsible = getFormFieldValue(formData, "opened_by") || getFormFieldValue(formData, "chave_cliente")
      const parentFolder = getFormFieldValue(formData, "CB_FORNECA_CAMINHO_DFS") || getFormFieldValue(formData, "caminho_dfs") || getFormFieldValue(formData, "dfs_path")
      const areaName = ["nome_area_rede", "nome_area", "nome_do_projeto", "project_name"]
        .map((field) => getFormFieldValue(formData, field))
        .find(Boolean)
      const actionDescription = getFormFieldValue(formData, "item_action")
      const responsibleArea = getFormFieldValue(formData, "CB_QUAL_AREA_DE_NEGOCIO")
      const responsibleAreaId = getFormFieldId(formData, "CB_QUAL_AREA_DE_NEGOCIO")

      if (responsible) setGestorProjeto(responsible)
      if (parentFolder) setPastaMae(parentFolder)
      if (areaName) setNome(areaName)
      if (actionDescription) setDescricao(actionDescription)
      if (responsibleArea) setAreaResponsavel(responsibleArea)
      if (responsibleAreaId) setAreaResponsavelId(responsibleAreaId)
      setVerifiedRitmNumber(ritmNumber)
      setHasUnsavedChanges(true)
      toast.success("Dados do RITM carregados", { description: "Confira os campos preenchidos antes de criar a área." })
    } catch (error) {
      if (ritmInputRef.current !== ritmNumber) return
      setRitmLookupStatus("error")
      const description = error instanceof ApiError ? error.message : "Não foi possível consultar o ServiceNow. Tente novamente."
      toast.error("Falha na consulta do RITM", { description })
    } finally {
      setIsSearchingRitm(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!canCreateProject) {
      setOperationAlert({
        title: "Verifique os campos obrigatórios",
        description: ritmLookupStatus === "incompatible"
          ? "Esse RITM não é uma solicitação para abertura de uma nova área de rede."
          : ritmLookupStatus === "not-found"
            ? "Nenhuma solicitação foi encontrada para esse RITM. Confira o número e faça uma nova busca."
            : ritmLookupStatus === "error"
              ? "A consulta do RITM falhou. Tente buscar novamente antes de criar a área."
              : !isCurrentRitmVerified
                ? "Busque e valide o RITM atual antes de criar a área de rede."
                : "Preencha todos os campos do formulário antes de criar a área de rede.",
      })
      return
    }
    setIsSubmitting(true)
    setSyncingFolderName(pastaMae.trim())
    setIsSyncingNetwork(true)
    try {
      const { project } = (await createProject({
        nome: nome.trim(),
        criadoEm,
        areaResponsavelId: areaResponsavelId.trim(),
        areaResponsavel: areaResponsavel.trim(),
        gestoresIds: [gestorProjeto.trim()],
        numeroTarefaSnow: numeroTarefaSnow.trim(),
        pastaMae: pastaMae.trim(),
        descricao: descricao.trim(),
        participantesIds: [],
      })) as { project: import("@/lib/types").Project }
      void recordAuditEvent({
        action: "criar",
        entity: "projeto",
        entity_id: project.id,
        details: {
          projeto: project.nome,
          codigo: project.codigo,
          areaResponsavel: project.areaResponsavel,
        },
      }).catch(() => undefined)

      setSyncingFolderName(project.pastaMae || pastaMae.trim())

      await syncFolders(project.id, [], "folders").catch(() => undefined)
      await syncProjectGroups(project.id).catch(() => undefined)
      await getProjectFolderAccess(project.id).catch(() => undefined)

      setHasUnsavedChanges(false)
      setSyncSummary({
        projectId: project.id,
        projectName: project.nome,
      })
      setIsSyncingNetwork(false)
    } catch (err: unknown) {
      setIsSyncingNetwork(false)
      if (err instanceof ApiError && err.status === 403) {
        setOperationAlert({
          title: "Não autorizado",
          description: "Seu perfil não tem permissão para criar esta área de rede. Se você acredita que deveria ter acesso, solicite a liberação ao administrador responsável pelo SIGAC.",
        })
      } else {
        const errorMessage = err instanceof Error ? err.message : ""
        const isUnauthorizedFolderPath =
          errorMessage.includes("AUDIT_FOLDER") ||
          errorMessage.includes("pasta permitida configurada")

        setOperationAlert({
          title: "Não foi possível criar a área de rede",
          description: isUnauthorizedFolderPath
            ? "A pasta informada não está em um local autorizado para armazenamento. Confira o caminho ou fale com o administrador para saber qual pasta utilizar."
            : errorMessage || "Ocorreu um erro inesperado ao criar a área de rede.",
        })
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <ProjectOperationAlertDialog
        open={operationAlert !== null}
        onOpenChange={(open) => {
          if (!open) setOperationAlert(null)
        }}
        title={operationAlert?.title ?? ""}
        description={operationAlert?.description ?? ""}
      />
      <Dialog open={isSyncingNetwork} onOpenChange={() => undefined}>
        <DialogContent
          className="overflow-hidden rounded-2xl border-border/80 p-0 shadow-2xl sm:max-w-2xl"
          showCloseButton={false}
        >
          <div className="h-1.5 bg-gradient-to-r from-petrobras-green via-petrobras-green to-petrobras-yellow" />
          <div className="flex items-start gap-5 px-6 py-7 sm:gap-6 sm:px-8 sm:py-9">
            <div className="relative flex size-14 shrink-0 items-center justify-center rounded-2xl bg-petrobras-green/10 text-petrobras-green ring-1 ring-petrobras-green/15 sm:size-16">
              <FolderOpenIcon className="size-7" aria-hidden="true" />
              <span className="absolute -right-1 -bottom-1 flex size-7 items-center justify-center rounded-full border-2 border-card bg-petrobras-green text-primary-foreground shadow-sm">
                <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <DialogHeader className="gap-2 text-left">
                <span className="w-fit rounded-full bg-petrobras-green/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-petrobras-green">
                  Sincronização em andamento
                </span>
                <DialogTitle className="text-xl font-semibold tracking-tight sm:text-2xl">
                  Preparando sua área de rede
                </DialogTitle>
                <DialogDescription className="text-sm leading-6 sm:text-base">
                  Estamos sincronizando somente esta pasta. Assim que o processo terminar, a área ficará disponível para acesso.
                </DialogDescription>
              </DialogHeader>
              <div className="mt-5 rounded-xl border border-border/70 bg-muted/35 p-3.5 sm:mt-6 sm:p-4">
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">Pasta em sincronização</p>
                <p className="break-all font-mono text-xs leading-5 text-foreground sm:text-sm">
                  {syncingFolderName || pastaMae.trim()}
                </p>
              </div>
              <div className="mt-5" role="progressbar" aria-label="Sincronizando pasta de rede" aria-valuetext="Em andamento">
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <span className="sigac-sync-progress block h-full w-2/5 rounded-full bg-petrobras-green" />
                </div>
                <p className="mt-2 text-xs text-muted-foreground" aria-live="polite">Aguarde enquanto verificamos os arquivos e permissões.</p>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={syncSummary !== null}
        onOpenChange={(open) => {
          if (!open) handleSyncSummaryClose()
        }}
      >
        <DialogContent className="sm:max-w-lg" showCloseButton={false}>
          <DialogHeader>
            <div className="flex size-12 items-center justify-center rounded-full bg-petrobras-green/10 text-petrobras-green">
              <CheckCircle2Icon className="size-6" aria-hidden="true" />
            </div>
            <DialogTitle>Área de rede criada com sucesso</DialogTitle>
            <DialogDescription>
              A área <strong>{syncSummary?.projectName}</strong> foi criada e
              está disponível.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            {onCreated ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={handleSyncSummaryClose}
                >
                  Voltar ao atendimento
                </Button>
                <Button
                  type="button"
                  className="w-full bg-petrobras-green text-primary-foreground hover:bg-petrobras-green/90 sm:w-auto"
                  onClick={() => syncSummary && router.push(`/projetos/${syncSummary.projectId}`)}
                >
                  Abrir área de rede
                </Button>
              </>
            ) : (
              <Button
                type="button"
                className="w-full bg-petrobras-green text-primary-foreground hover:bg-petrobras-green/90 sm:w-auto"
                onClick={handleSyncSummaryClose}
              >
                Abrir área de rede
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <form onSubmit={handleSubmit} className={compact ? "mx-auto flex min-h-0 w-full flex-1 flex-col" : "mx-auto flex w-full max-w-5xl flex-col gap-6"}>
        {!compact ? <PageHeader
          eyebrow="Cadastro de área de rede"
          title="Nova área de rede"
          description="Cadastre uma área de rede científica com governança, acesso e armazenamento organizados."
          imageSide="right"
        /> : null}
        <Card className={compact ? "sigac-surface flex min-h-0 flex-1 flex-col overflow-hidden" : "sigac-surface overflow-hidden"}>
          <CardContent className={compact ? "min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5" : "px-5 py-6 sm:px-8 sm:py-7"}>
            <FieldGroup className={compact ? "gap-4" : "gap-5"}>
              <section className="flex flex-col gap-3" aria-labelledby={fieldId("project-identification-heading")}>
                {compact ? <h3 id={fieldId("project-identification-heading")} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Identificação</h3> : null}
                <Field>
                  <FieldLabel htmlFor={fieldId("snow")}>Número do RITM</FieldLabel>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      id={fieldId("snow")}
                      value={numeroTarefaSnow}
                      onChange={(e) => { ritmInputRef.current = e.target.value.trim().toUpperCase(); setNumeroTarefaSnow(e.target.value); setHasUnsavedChanges(true) }}
                      placeholder="Ex.: RITM0012345"
                      required
                      aria-describedby={!compact ? fieldId("snow-help") : undefined}
                    />
                    {!compact ? (
                      <Button type="button" variant="outline" onClick={() => void handleRitmLookup()} disabled={isSearchingRitm || !numeroTarefaSnow.trim()} className="shrink-0 border-petrobras-green/30 text-petrobras-green hover:bg-petrobras-green/10">
                        {isSearchingRitm ? <Loader2Icon data-icon="inline-start" className="animate-spin" /> : <SearchIcon data-icon="inline-start" />}
                        {isSearchingRitm ? "Consultando..." : "Buscar RITM"}
                      </Button>
                    ) : null}
                  </div>
                  {!compact ? <FieldDescription id={fieldId("snow-help")}>A busca aceita identificadores RITM e preenche os dados encontrados na solicitação.</FieldDescription> : null}
                </Field>
              </section>
              {ritmLookupStatus ? (
                <Alert variant="destructive">
                  <AlertTriangleIcon aria-hidden="true" />
                  <AlertTitle>
                    {ritmLookupStatus === "incompatible" ? "RITM incompatível" : ritmLookupStatus === "not-found" ? "RITM não localizado" : "Falha na consulta do RITM"}
                  </AlertTitle>
                  <AlertDescription>
                    {ritmLookupStatus === "incompatible"
                      ? "Esse RITM não é uma solicitação para abertura de uma nova área de rede. Os demais campos estão desativados. Informe outro RITM e faça uma nova busca."
                      : ritmLookupStatus === "not-found"
                        ? "Nenhuma solicitação foi encontrada para esse número. Confira o RITM e faça uma nova busca. Os dados da busca anterior foram removidos."
                        : "Não foi possível consultar esse RITM. Os dados da busca anterior foram removidos; tente novamente."}
                  </AlertDescription>
                </Alert>
              ) : null}
              <fieldset disabled={Boolean(ritmLookupStatus) || isSearchingRitm} className="contents">
                <legend className="sr-only">Dados da nova área de rede</legend>
                <section className="flex flex-col gap-3" aria-label="Dados da área de rede">
                  <ResponsibleUserAutocomplete value={gestorProjeto} onChange={(value) => { setGestorProjeto(value); setHasUnsavedChanges(true) }} idPrefix={idPrefix} useSessionFallback={useSessionResponsibleFallback} />
                <Field>
                  <FieldLabel htmlFor={fieldId("nome")}>Área de Rede</FieldLabel>
                  <Input id={fieldId("nome")} value={nome} onChange={(e) => { setNome(e.target.value); setHasUnsavedChanges(true) }} placeholder="Ex.: Caracterização de Reservatórios" required />
                </Field>
                <Field className="rounded-xl border border-petrobras-green/35 bg-gradient-to-br from-petrobras-green/10 to-petrobras-yellow/10 p-3 shadow-sm shadow-petrobras-green/10 sm:p-4">
                  <FieldLabel htmlFor={fieldId("area")} className="font-semibold text-petrobras-green">Área responsável · ServiceNow</FieldLabel>
                  <Input
                    id={fieldId("area")}
                    value={areaResponsavel}
                    readOnly
                    aria-required="true"
                    placeholder="Busque um RITM para carregar a área"
                  />
                  {!(areaResponsavel && areaResponsavelId) ? (
                    <FieldDescription>
                      {areaResponsavel
                        ? "O JSON trouxe o nome da área, mas não seu identificador estável. Verifique o RITM."
                        : "A área será preenchida pelo campo CB_QUAL_AREA_DE_NEGOCIO ao consultar o RITM."}
                    </FieldDescription>
                  ) : null}
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor={fieldId("codigo")}>Código ou identificador único</FieldLabel>
                    <output
                      id={fieldId("codigo")}
                      aria-live="polite"
                      className="flex h-8 w-full min-w-0 items-center rounded-lg border border-input bg-transparent px-2.5 py-1 text-base text-foreground md:text-sm dark:bg-input/30"
                    >
                      {codePreview?.codigo ?? (isCodePreviewLoading ? "Calculando..." : codePreviewError ? "Será gerado ao salvar" : "Aguardando área do RITM")}
                    </output>
                    {codePreviewError ? (
                      <FieldDescription>
                        A prévia está indisponível; o identificador será gerado ao salvar.
                      </FieldDescription>
                    ) : null}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={fieldId("criadoEm")}>Data de criação</FieldLabel>
                    <Input id={fieldId("criadoEm")} type="date" value={criadoEm} onChange={(e) => { setCriadoEm(e.target.value); setHasUnsavedChanges(true) }} required />
                  </Field>
                </div>
                <FieldDescription className="md:whitespace-nowrap">
                  Prévia do próximo identificador; o código definitivo é reservado ao salvar.
                </FieldDescription>
              </section>
                <section className="flex flex-col gap-3 border-t border-border/60 pt-4" aria-labelledby={fieldId("project-storage-heading")}>
                  {compact ? <h3 id={fieldId("project-storage-heading")} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Armazenamento</h3> : null}
                  <Field>
                  <FieldLabel htmlFor={fieldId("pasta")}>Nome da pasta mãe do projeto</FieldLabel>
                  <Input id={fieldId("pasta")} value={pastaMae} onChange={(e) => { setPastaMae(e.target.value); setHasUnsavedChanges(true) }} placeholder="Ex.: presal-caracterizacao" required />
                </Field>
                <Field>
                  <FieldLabel htmlFor={fieldId("descricao")}>Descrição</FieldLabel>
                  <Textarea id={fieldId("descricao")} value={descricao} onChange={(e) => { setDescricao(e.target.value); setHasUnsavedChanges(true) }} placeholder="Descreva o objetivo e o escopo da área de rede." rows={compact ? 2 : 4} required />
                </Field>
                </section>
              </fieldset>
            </FieldGroup>
          </CardContent>
          <CardFooter className={compact ? "shrink-0 justify-end gap-2 border-t border-petrobras-green/15 bg-petrobras-green/5 px-4 py-3 sm:px-5" : "justify-end gap-2 border-t border-petrobras-green/15 bg-petrobras-green/5 px-5 py-4 sm:px-8"}>
            <Button
              type="button"
              variant="outline"
              className="border-petrobras-green/30 text-petrobras-green hover:bg-petrobras-green/10"
              onClick={() => (onCancel ? onCancel() : router.push("/projetos"))}
              disabled={isSubmitting}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              className="bg-petrobras-green text-primary-foreground hover:bg-petrobras-green/90"
              disabled={!canCreateProject || isSubmitting}
            >
              {isSubmitting && (
                <Loader2Icon
                  data-icon="inline-start"
                  className="animate-spin"
                />
              )}
              Criar área de rede
            </Button>
          </CardFooter>
        </Card>
      </form>
    </>
  )
}
