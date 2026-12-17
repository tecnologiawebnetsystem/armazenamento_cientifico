"use client"

import { useEffect, useState } from "react"
import useSWR from "swr"
import useSWRMutation from "swr/mutation"
import { EyeIcon } from "lucide-react"
import {
  heartbeatProjectPresence,
  leaveProjectPresence,
  type ProjectPresenceResponse,
} from "@/lib/api-client"

type ProjectPresenceProps = {
  projectId: string
}

function createClientId() {
  if (typeof window !== "undefined" && window.crypto?.randomUUID) {
    return window.crypto.randomUUID()
  }
  return "00000000-0000-4000-8000-000000000000"
}

export function ProjectPresence({ projectId }: ProjectPresenceProps) {
  const [clientId] = useState(createClientId)
  const { data } = useSWR<ProjectPresenceResponse>(
    ["project-presence", projectId, clientId],
    ([, currentProject, currentClient]) =>
      heartbeatProjectPresence(String(currentProject), String(currentClient)),
    {
      refreshInterval: 5_000,
      refreshWhenHidden: false,
      refreshWhenOffline: false,
      revalidateOnFocus: true,
      shouldRetryOnError: false,
    },
  )
  const { trigger: leavePresence } = useSWRMutation(
    ["project-presence-leave", projectId, clientId],
    ([, currentProject, currentClient]) =>
      leaveProjectPresence(String(currentProject), String(currentClient)),
  )

  useEffect(() => () => {
    void leavePresence(undefined, { throwOnError: false })
  }, [leavePresence])

  const analysts = data?.analysts ?? []
  if (analysts.length === 0) return null

  return (
    <p
      role="status"
      aria-live="polite"
      className="mb-4 inline-flex max-w-full items-center gap-2 rounded-lg border border-petrobras-blue/15 bg-petrobras-blue/5 px-3 py-2 text-sm text-muted-foreground"
    >
      <EyeIcon aria-hidden="true" className="size-4 shrink-0 text-petrobras-blue" />
      <span>Também visualizando esta área:</span>
      <span className="truncate font-semibold text-foreground">
        {analysts.map((analyst) => analyst.key).join(", ")}
      </span>
    </p>
  )
}
