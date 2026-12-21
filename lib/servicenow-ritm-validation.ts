export function isScientificAreaRequestId(value: unknown) {
  return typeof value === "string" && value.trim() === "solicitacao_area_cientifica"
}

export function isRitmNumberVerified(current: string, verified: string | null) {
  return verified !== null && verified.length > 0 && current.trim().toUpperCase() === verified.trim().toUpperCase()
}

export function hasCompleteNetworkAreaForm(values: readonly unknown[]) {
  return values.length > 0 && values.every((value) => typeof value === "string" && value.trim().length > 0)
}
