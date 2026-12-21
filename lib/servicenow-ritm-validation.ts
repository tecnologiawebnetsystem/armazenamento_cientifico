export function isScientificAreaRequestId(value: unknown) {
  return typeof value === "string" && value.trim() === "solicitacao_area_cientifica"
}

export function hasCompleteNetworkAreaForm(values: readonly unknown[]) {
  return values.length > 0 && values.every((value) => typeof value === "string" && value.trim().length > 0)
}
