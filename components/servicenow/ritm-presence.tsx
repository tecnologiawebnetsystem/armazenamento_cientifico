"use client"

import { useEffect, useState } from "react"
import useSWR from "swr"
import useSWRMutation from "swr/mutation"
import { EyeIcon } from "lucide-react"
import {
  heartbeatServiceNowRitmPresence,
  leaveServiceNowRitmPresence,
  type ServiceNowRitmPresenceResponse,
} from "@/lib/api-client"

type RitmPresenceProps = {
  ritmNumber: string
}

function createClientId() {
  if (typeof window !== "undefined" && window.crypto?.randomUUID) {
    return window.crypto.randomUUID()
  }
  return "00000000-0000-4000-8000-000000000000"
}

export function RitmPresence({ ritmNumber }: RitmPresenceProps) {
  const [clientId] = useState(createClientId)
  const { data } = useSWR<ServiceNowRitmPresenceResponse>(
    ["servicenow-ritm-presence", ritmNumber, clientId],
    ([, currentRitm, currentClientId]) =>
      heartbeatServiceNowRitmPresence(String(currentRitm), String(currentClientId)),
    {
      refreshInterval: 5_000,
      refreshWhenHidden: false,
      refreshWhenOffline: false,
      revalidateOnFocus: true,
      shouldRetryOnError: false,
    },
  )
  const { trigger: leavePresence } = useSWRMutation(
    ["servicenow-ritm-presence-leave", ritmNumber, clientId],
    ([, currentRitm, currentClientId]) =>
      leaveServiceNowRitmPresence(String(currentRitm), String(currentClientId)),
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
      className="mt-2 inline-flex max-w-full items-center gap-2 rounded-lg border border-petrobras-blue/15 bg-petrobras-blue/5 px-2.5 py-1.5 text-xs text-muted-foreground"
    >
      <EyeIcon aria-hidden="true" className="size-3.5 shrink-0 text-petrobras-blue" />
      <span>Também visualizando:</span>
      <span className="truncate font-semibold text-foreground">
        {analysts.map((analyst) => analyst.key).join(", ")}
      </span>
    </p>
  )
}
