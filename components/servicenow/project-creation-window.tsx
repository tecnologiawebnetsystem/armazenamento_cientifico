"use client"

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import { GripVerticalIcon, LocateFixedIcon, Maximize2Icon, MinusIcon, XIcon } from "lucide-react"
import { NewProjectForm } from "@/components/projects/new-project-form"
import { getRitmColorTheme } from "@/components/servicenow/ritm-color-theme"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { SessionUser } from "@/lib/types"

type ProjectCreationWindowProps = {
  ritmNumber: string
  initialSnowNumber: string
  initialParentFolder: string
  initialResponsibleId: string
  initialDescription: string
  initialResponsibleArea: string
  initialResponsibleAreaId: string
  idPrefix: string
  currentUser: SessionUser
  windowIndex: number
  minimizedIndex: number
  isMinimized: boolean
  onMinimize: () => void
  onRestore: () => void
  onClose: () => void
}

export function ProjectCreationWindow({
  ritmNumber,
  initialSnowNumber,
  initialParentFolder,
  initialResponsibleId,
  initialDescription,
  initialResponsibleArea,
  initialResponsibleAreaId,
  idPrefix,
  currentUser,
  windowIndex,
  minimizedIndex,
  isMinimized,
  onMinimize,
  onRestore,
  onClose,
}: ProjectCreationWindowProps) {
  const [isBusy, setIsBusy] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  const [isDiscardConfirmationOpen, setIsDiscardConfirmationOpen] = useState(false)
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)
  const colorTheme = getRitmColorTheme(ritmNumber)
  const dialogRef = useRef<HTMLDivElement>(null)
  const dragStart = useRef<{ pointerX: number; pointerY: number; left: number; top: number } | null>(null)

  function requestClose(force = false) {
    if (!force && isDirty) {
      setIsDiscardConfirmationOpen(true)
      return
    }
    onClose()
  }

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("button")) return
    const popup = dialogRef.current
    if (!popup) return
    const bounds = popup.getBoundingClientRect()
    dragStart.current = { pointerX: event.clientX, pointerY: event.clientY, left: bounds.left, top: bounds.top }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const getMaxTop = useCallback(() => {
    const headerHeight = dialogRef.current?.querySelector('[role="group"]')?.getBoundingClientRect().height ?? 56
    return Math.max(8, window.innerHeight - headerHeight - 8)
  }, [])

  function moveDialog(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragStart.current) return
    const start = dragStart.current
    const bounds = dialogRef.current?.getBoundingClientRect()
    const width = bounds?.width ?? 400
    const maxLeft = Math.max(8, window.innerWidth - width - 8)
    setPosition({
      left: Math.min(Math.max(8, start.left + event.clientX - start.pointerX), maxLeft),
      top: Math.min(Math.max(8, start.top + event.clientY - start.pointerY), getMaxTop()),
    })
  }

  function moveDialogWithKeyboard(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget || !event.altKey) return
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return
    event.preventDefault()
    const bounds = dialogRef.current?.getBoundingClientRect()
    if (!bounds) return
    const maxLeft = Math.max(8, window.innerWidth - bounds.width - 8)
    const maxTop = getMaxTop()
    const step = event.shiftKey ? 48 : 20
    setPosition((current) => {
      const left = current?.left ?? bounds.left
      const top = current?.top ?? bounds.top
      return {
        left: Math.min(Math.max(8, left + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0)), maxLeft),
        top: Math.min(Math.max(8, top + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0)), maxTop),
      }
    })
  }

  function stopDrag(event: ReactPointerEvent<HTMLDivElement>) {
    dragStart.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }

  function toggleMinimized() {
    setPosition(null)
    if (isMinimized) onRestore()
    else onMinimize()
  }

  useEffect(() => {
    if (!position) return
    function keepDialogInViewport() {
      const bounds = dialogRef.current?.getBoundingClientRect()
      if (!bounds) return
      setPosition((current) => current ? {
        left: Math.min(Math.max(8, current.left), Math.max(8, window.innerWidth - bounds.width - 8)),
        top: Math.min(Math.max(8, current.top), getMaxTop()),
      } : null)
    }
    window.addEventListener("resize", keepDialogInViewport)
    return () => window.removeEventListener("resize", keepDialogInViewport)
  }, [position, getMaxTop])

  const dialogStyle = position
    ? { left: position.left, top: position.top, transform: "none", translate: "0 0" }
    : isMinimized
      ? { left: "1rem", top: "auto", bottom: 16 + minimizedIndex * 72, transform: "none", translate: "0 0" }
      : { left: `calc(50% + min(${windowIndex * 28}px, 4vw))`, top: `calc(50% + min(${windowIndex * 28}px, 3vh))` }

  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open) requestClose() }} modal={false} disablePointerDismissal>
        <DialogContent
          ref={dialogRef}
          className={isMinimized
            ? `w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden p-3 shadow-2xl sm:max-w-sm ${colorTheme.container}`
            : "flex max-h-[calc(100dvh-1rem)] w-[min(42rem,calc(100vw-1.5rem))] flex-col gap-3 overflow-hidden border-petrobras-green/20 p-3 shadow-2xl sm:max-w-2xl sm:p-4"}
          style={dialogStyle}
          showOverlay={false}
          showCloseButton={false}
        >
          <div
            role="group"
            aria-label={`Controles do formulário de nova área de rede para o RITM ${ritmNumber}. Use Alt e as setas para mover; Shift aumenta o deslocamento.`}
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"
            tabIndex={0}
            onKeyDown={moveDialogWithKeyboard}
            onPointerDown={startDrag}
            onPointerMove={moveDialog}
            onPointerUp={stopDrag}
            onPointerCancel={stopDrag}
            className={`flex touch-none cursor-move items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 ${colorTheme.header}`}
          >
            <GripVerticalIcon aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">Nova Área de Rede</span>
            <Badge variant="outline" className={`shrink-0 px-2 py-1 font-mono text-[11px] ${colorTheme.badge}`}>RITM {ritmNumber}</Badge>
            {!isMinimized ? <Tooltip>
              <TooltipTrigger
                render={
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Centralizar formulário do RITM ${ritmNumber}`} disabled={isBusy} onClick={() => setPosition(null)} className="shrink-0">
                    <LocateFixedIcon aria-hidden="true" />
                  </Button>
                }
              />
              <TooltipContent>Centralizar formulário na tela</TooltipContent>
            </Tooltip> : null}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={isMinimized ? `Expandir formulário do RITM ${ritmNumber}` : `Minimizar formulário do RITM ${ritmNumber}`}
              disabled={isBusy}
              onClick={toggleMinimized}
              className="shrink-0"
            >
              {isMinimized ? <Maximize2Icon aria-hidden="true" /> : <MinusIcon aria-hidden="true" />}
            </Button>
            {!isBusy ? <Button type="button" variant="ghost" size="icon-sm" aria-label={`Fechar formulário do RITM ${ritmNumber}`} onClick={() => requestClose()} className="shrink-0"><XIcon aria-hidden="true" /></Button> : null}
          </div>
          <DialogHeader className="sr-only">
            <DialogTitle>Nova Área de Rede — RITM {ritmNumber}</DialogTitle>
            <DialogDescription>Cadastre uma nova área de rede vinculada ao RITM selecionado.</DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col" hidden={isMinimized}>
            <NewProjectForm
              currentUser={currentUser}
              useSessionResponsibleFallback={false}
              compact
              idPrefix={idPrefix}
              initialSnowNumber={initialSnowNumber}
              initialParentFolder={initialParentFolder}
              initialResponsibleId={initialResponsibleId}
              initialDescription={initialDescription}
              initialResponsibleArea={initialResponsibleArea}
              initialResponsibleAreaId={initialResponsibleAreaId}
              onCancel={() => requestClose()}
              onCreated={() => requestClose(true)}
              onBusyChange={setIsBusy}
              onDirtyChange={setIsDirty}
            />
          </div>
        </DialogContent>
      </Dialog>
      <AlertDialog open={isDiscardConfirmationOpen} onOpenChange={setIsDiscardConfirmationOpen}>
        <AlertDialogContent className="rounded-2xl border-petrobras-green/15 shadow-[var(--sigac-shadow-hover)]">
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar alterações?</AlertDialogTitle>
            <AlertDialogDescription>Há alterações não salvas neste formulário do RITM {ritmNumber}. Se fechar agora, elas serão perdidas.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setIsDiscardConfirmationOpen(false)
                requestClose(true)
              }}
            >
              Descartar alterações
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
