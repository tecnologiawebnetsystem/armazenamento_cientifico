import { getBackendSession } from "@/lib/session"
import { ProjectsList } from "@/components/projects/projects-list"
export default async function ProjetosPage() {
  const user = await getBackendSession()
  const canCreate = Boolean(user?.permissions?.includes("projeto.criar"))

  return (
    <div className="flex flex-col gap-6">
      <ProjectsList canCreate={canCreate} />
    </div>
  )
}
