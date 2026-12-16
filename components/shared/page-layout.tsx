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
  variant?: "default" | "administrative"
  imageSide?: "left" | "right"
  imageSrc?: string
  imageLayout?: "side" | "full"
}

export function PageHeader({ eyebrow, title, description, actions, className, variant = "default", imageSide, imageSrc = "/images/dashboard-team-banner.png", imageLayout = "side" }: PageHeaderProps) {
  const isAdministrative = variant === "administrative"
  const imagePosition = imageSide === "left" ? "left-0" : "right-0"
  const imageGradient = isAdministrative
    ? imageSide === "left"
      ? "bg-gradient-to-r from-petrobras-blue/15 via-petrobras-blue/80 to-petrobras-blue"
      : "bg-gradient-to-r from-petrobras-blue via-petrobras-blue/80 to-petrobras-blue/15"
    : imageLayout === "full"
      ? "bg-gradient-to-r from-card/75 via-card/45 to-transparent"
      : imageSide === "left"
        ? "bg-gradient-to-r from-card/55 via-card/85 to-card"
        : "bg-gradient-to-r from-card via-card/80 to-card/10"

  return (
    <header className={cn("sigac-surface relative isolate flex min-h-[150px] flex-col justify-center gap-4 overflow-hidden rounded-[1.5rem] border border-border/70 px-6 py-6 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-10 sm:py-7", imageSide && "min-h-[210px] sm:min-h-[230px] lg:min-h-[240px]", isAdministrative && "sigac-admin-hero", className)}>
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
      ) : (
        <div className="pointer-events-none absolute inset-y-0 right-0 w-1/3 bg-gradient-to-l from-primary/6 to-transparent" aria-hidden="true" />
      )}
      <div className="relative z-10 min-w-0 flex-1">
        {eyebrow ? <p className={cn("mb-4 font-mono text-[10px] font-semibold tracking-[0.24em] uppercase", isAdministrative ? "sigac-admin-hero__eyebrow" : "text-primary")}>{eyebrow}</p> : null}
        <h1 className={cn("sigac-page-title font-heading text-2xl font-semibold tracking-[-0.03em] text-balance sm:text-3xl lg:text-[2.15rem]", isAdministrative && "sigac-admin-hero__title")}>{title}</h1>
        {description ? <p className={cn("mt-2 max-w-3xl text-sm leading-6", isAdministrative ? "sigac-admin-hero__description" : "text-muted-foreground")}>{description}</p> : null}
      </div>
      {actions ? <div className="relative flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
    </header>
  )
}

export function PageSection({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return <section aria-label={label} className={cn("flex flex-col gap-4", className)}>{children}</section>
}

export function PageToolbar({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-card/70 p-3 shadow-sm sm:flex-row sm:flex-wrap sm:items-center">{children}</div>
}
