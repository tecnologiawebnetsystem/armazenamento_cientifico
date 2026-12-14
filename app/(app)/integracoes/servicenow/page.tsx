import type { Metadata } from "next"
import { ServiceNowPage } from "@/components/servicenow/servicenow-page"

export const metadata: Metadata = {
  title: "Atendimento ServiceNow | SIGAC",
  description: "Gerencie RITMs pendentes, valide solicitações de acesso e acompanhe o fluxo de atendimento do SIGAC.",
}

export default function ServiceNowRoute() {
  return <ServiceNowPage />
}
