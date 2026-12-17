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

  const analystNames = analysts.map((analyst) => analyst.name.trim() || analyst.key)

  return (
    <p
      role="status"
      aria-live="polite"
      className="mt-2 flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs leading-5 text-foreground"
    >
      <EyeIcon aria-hidden="true" className="size-3.5 shrink-0 text-warning-foreground" />
      <span>
        <span className="font-semibold">Também estão vendo este RITM:</span>{" "}
        {analystNames.join(", ")}.
      </span>
      <span className="text-muted-foreground">
        Combine antes de fazer alterações. Este aviso indica visualização, não processamento.
      </span>
    </p>
  )
}
