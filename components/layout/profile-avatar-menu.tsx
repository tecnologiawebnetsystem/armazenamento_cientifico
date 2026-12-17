"use client"

import { BriefcaseBusinessIcon, Building2Icon, ChevronDownIcon, KeyRoundIcon, LogOutIcon, MailIcon, ShieldCheckIcon } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import useSWR from "swr"
import { getProfilePhoto, logout } from "@/lib/api-client"
import { roleLabel } from "@/hooks/use-permissions"
import type { User } from "@/lib/types"

function initials(name: string) {
  return name.trim().split(/\s+/).map((part) => part[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "US"
}

export function ProfileAvatarMenu({ user, onLogout }: { user: User; onLogout: () => void }) {
  const { data: profilePhoto } = useSWR(`/api/profile-photo/${user.email || user.chaveCav4}`, getProfilePhoto, {
    revalidateOnFocus: false,
  })
  const avatarUrl = profilePhoto?.photo || user.avatarUrl
  const profileFields = [
    { label: "E-mail", value: user.email, icon: MailIcon, tone: "blue" },
    { label: "Cargo", value: user.cargo, icon: BriefcaseBusinessIcon, tone: "green" },
    { label: "Área / departamento", value: user.area, icon: Building2Icon, tone: "blue" },
    { label: "Perfil SIGAC", value: roleLabel(user.role), icon: ShieldCheckIcon, tone: "green" },
    { label: "Chave SIGAC", value: user.chaveCav4, icon: KeyRoundIcon, tone: "yellow" },
  ].filter((field) => Boolean(field.value))

  async function handleLogout() {
    await logout()
    onLogout()
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`Abrir perfil de ${user.nome}`} className="group flex items-center gap-2 rounded-xl border border-transparent px-1.5 py-1 outline-none transition-all hover:border-petrobras-green/25 hover:bg-petrobras-green/10 focus-visible:ring-2 focus-visible:ring-petrobras-yellow/60 md:pl-2">
        <Avatar className="size-10 rounded-full ring-2 ring-petrobras-green/30 ring-offset-2 ring-offset-card">
          <AvatarImage src={avatarUrl || "/images/default-avatar.png"} alt={user.avatarUrl ? `Foto de ${user.nome}` : `Avatar padrão de ${user.nome}`} />
          <AvatarFallback className="rounded-full bg-petrobras-green text-xs font-bold text-white">{initials(user.nome)}</AvatarFallback>
        </Avatar>
        <span className="hidden max-w-44 truncate text-left text-sm font-semibold text-foreground md:flex md:flex-col md:gap-0.5">
          <span className="truncate">{user.nome}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">{roleLabel(user.role)}</span>
        </span>
        <ChevronDownIcon className="hidden size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180 md:block" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={10} className="w-[min(23rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border-petrobras-green/20 bg-card p-0 text-card-foreground shadow-[0_18px_45px_color-mix(in_oklch,var(--petrobras-green)_18%,transparent)]">
        <div className="relative bg-petrobras-green px-5 py-4 text-white">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-petrobras-green via-petrobras-yellow to-petrobras-blue" aria-hidden="true" />
          <p className="text-base font-bold leading-tight text-balance">{user.nome || "Usuário corporativo"}</p>
          <p className="mt-1 text-xs text-white/85">Informações disponíveis no seu acesso</p>
        </div>

        <section aria-label="Dados do perfil" className="flex flex-col gap-2.5 px-4 py-4">
          {profileFields.map(({ label, value, icon: Icon, tone }) => (
            <div key={label} className={`flex min-w-0 items-center gap-3 rounded-xl border px-3 py-3 ${tone === "blue" ? "border-petrobras-blue/20 bg-petrobras-blue/5" : tone === "yellow" ? "border-petrobras-yellow/45 bg-petrobras-yellow/15" : "border-petrobras-green/20 bg-petrobras-green/5"}`}>
              <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${tone === "blue" ? "bg-petrobras-blue/10 text-petrobras-blue ring-petrobras-blue/20" : tone === "yellow" ? "bg-petrobras-yellow/25 text-foreground ring-petrobras-yellow/45" : "bg-petrobras-green/10 text-petrobras-green ring-petrobras-green/20"}`}>
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">{label}</p>
                <p className={`mt-0.5 break-words font-semibold leading-snug text-foreground ${label === "E-mail" ? "text-xs" : "text-sm"}`}>{value}</p>
              </div>
            </div>
          ))}
        </section>

        <DropdownMenuSeparator className="m-0" />
        <div className="p-1.5">
          <DropdownMenuItem onClick={handleLogout} variant="destructive" className="h-10 cursor-pointer gap-2.5 rounded-lg px-3 text-sm font-semibold">
            <LogOutIcon />
            Sair
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
