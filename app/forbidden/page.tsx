import Link from "next/link"
import { ShieldX } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

export default function ForbiddenPage() {
  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/30 p-6">
      <section className="w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-background shadow-sm">
        <div
          aria-hidden="true"
          className="h-1.5 bg-gradient-to-r from-petrobras-green via-petrobras-green to-petrobras-yellow"
        />
        <div className="flex flex-col gap-6 p-6 sm:p-8">
          <header>
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-petrobras-green">
              Acesso ao SIGAC
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              Acesso não autorizado
            </h1>
          </header>

          <Alert className="border-petrobras-yellow/50 bg-petrobras-yellow/10 text-foreground [&>svg]:text-petrobras-green">
            <ShieldX aria-hidden="true" />
            <AlertTitle className="font-semibold">Seu perfil não tem permissão</AlertTitle>
            <AlertDescription className="leading-6 text-foreground/80">
              Seu perfil atual não está autorizado a acessar este recurso. Se você acredita que
              deveria ter acesso, solicite a liberação ao administrador responsável pelo SIGAC.
            </AlertDescription>
          </Alert>

          <Link
            href="/"
            className="inline-flex h-10 w-fit items-center justify-center rounded-lg bg-petrobras-green px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-petrobras-green/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrobras-yellow focus-visible:ring-offset-2"
          >
            Voltar ao início
          </Link>
        </div>
      </section>
    </main>
  )
}
