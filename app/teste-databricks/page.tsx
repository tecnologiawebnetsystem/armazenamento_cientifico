import { redirect } from "next/navigation"

export default async function LegacyDatabricksPage({
  searchParams,
}: {
  searchParams: Promise<{ ritm?: string | string[] }>
}) {
  const { ritm } = await searchParams
  const query =
    typeof ritm === "string" ? `?ritm=${encodeURIComponent(ritm)}` : ""
  redirect(`/sigac-aida${query}`)
}
