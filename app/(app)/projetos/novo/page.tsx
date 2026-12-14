import { redirect } from "next/navigation"
import { getBackendSession } from "@/lib/session"
import { NewProjectForm } from "@/components/projects/new-project-form"
import { PageLayout } from "@/components/shared/page-layout"

export default async function NovoProjetoPage() {
  const user = await getBackendSession()
  if (!user) redirect("/login")

  const canCreate = Boolean(user.permissions?.includes("projeto.criar"))
  if (!canCreate) redirect("/projetos")

  return (
    <PageLayout className="mx-auto w-full max-w-4xl">
      <NewProjectForm currentUser={user} />
    </PageLayout>
  )
}
