import type { ReactNode } from "react"
import Image from "next/image"
import { cn } from "@/lib/utils"
import { BackButton } from "@/components/navigation/back-button"

type PageLayoutProps = {
  children: ReactNode
  className?: string
  back?: boolean
}

export function PageLayout({ children, className, back = false }: PageLayoutProps) {
  return (
    <div className={cn("flex flex-col gap-8 pb-4", className)}>
      {back ? <BackButton /> : null}
      {children}
    </div>
  )
}

type PageHeaderProps = {
  eyebrow?: string
  title: string
  description?: string
  actions?: ReactNode
  className?: string
  imageSide?: "left" | "right"
  imageSrc?: string
  imageLayout?: "side" | "full"
  tone?: "default" | "petrobras-yellow"
}

export function PageHeader({ eyebrow, title, description, actions, className, imageSide, imageSrc = "/images/dashboard-team-banner.png", imageLayout = "side", tone = "default" }: PageHeaderProps) {
  const imagePosition = imageSide === "left" ? "left-0" : "right-0"
  const imageGradient = tone === "petrobras-yellow"
    ? "bg-gradient-to-r from-petrobras-yellow/10 via-petrobras-yellow/20 to-petrobras-yellow/35"
    : imageLayout === "full"
      ? "bg-gradient-to-r from-card/75 via-card/45 to-transparent"
      : imageSide === "left"
        ? "bg-gradient-to-r from-card/55 via-card/85 to-card"
        : "bg-gradient-to-r from-card via-card/90 to-card/15"

  return (
    <header
      style={tone === "petrobras-yellow" ? { backgroundColor: "color-mix(in oklch, var(--petrobras-yellow) 16%, var(--card))" } : undefined}
      className={cn("sigac-grid sigac-surface relative isolate flex min-h-[220px] flex-col justify-center gap-4 overflow-hidden rounded-[1.5rem] border border-border/70 p-6 shadow-sm sm:min-h-[240px] sm:p-7 lg:min-h-[260px] lg:p-8 sm:flex-row sm:items-center sm:justify-between", className)}
    >
      {imageSide ? (
        <>
          <div aria-hidden="true" className={cn("pointer-events-none absolute", imageLayout === "full" ? "inset-0 w-full" : cn("inset-y-0 w-full sm:w-2/3", imagePosition))}>
            <Image
              src={imageSrc}
              alt=""
              fill
              sizes={imageLayout === "full" ? "100vw" : "(min-width: 1024px) 80vw, 100vw"}
              className={cn(
                "opacity-85",
                imageLayout === "full"
                  ? "object-contain"
                  : cn("object-cover", imageSide === "left" ? "object-left" : "object-right")
              )}
            />
          </div>
          <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0", imageGradient)} />
        </>
      ) : null}
      <div className="relative z-10 flex max-w-3xl flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-sm border border-primary/20 bg-primary/8 px-2.5 py-1 text-[10px] font-bold tracking-[0.18em] text-primary uppercase"><span className="size-1.5 rounded-full bg-primary" />SIGAC</span>
          <span aria-hidden="true" className="h-4 w-px bg-border" />
          <span className="text-xs font-medium text-muted-foreground">{eyebrow ?? title}</span>
        </div>
        <div className="space-y-2">
          <h1 className="sigac-page-title font-heading text-2xl font-semibold tracking-[-0.03em] text-balance sm:text-3xl lg:text-[2.15rem]">{title}</h1>
          {description ? <p className="max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p> : null}
        </div>
      </div>
      {actions ? <div className="relative z-10 flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
    </header>
  )
}

export function PageSection({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return <section aria-label={label} className={cn("flex flex-col gap-4", className)}>{children}</section>
}

export function PageToolbar({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-card/70 p-3 shadow-sm sm:flex-row sm:flex-wrap sm:items-center">{children}</div>
}
