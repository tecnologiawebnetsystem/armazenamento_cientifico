function normalizeFormFieldKey(key: string) {
  return key.toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "")
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

const fieldValueKeys = ["displayvalue", "display", "fieldvalue", "answer", "answertext", "value", "valor", "rawvalue", "text"]
const fieldNameKeys = ["name", "key", "field", "fieldname", "variablename", "variable", "element", "label", "question", "questionname", "internalname"]

function displayText(candidate: unknown): string {
  if (typeof candidate === "string" || typeof candidate === "number") return String(candidate).trim()
  if (!isRecord(candidate)) return ""

  const properties = Object.fromEntries(Object.entries(candidate).map(([key, value]) => [normalizeFormFieldKey(key), value]))
  if (normalizeFormFieldKey(String(properties.classname ?? "")) === "sysuser") {
    const id = displayText(properties.id)
    if (id) return id
  }
  for (const key of fieldValueKeys) {
    const text = displayText(properties[key])
    if (text) return text
  }
  return ""
}

function getFieldValue(properties: Record<string, unknown>) {
  for (const key of fieldValueKeys) {
    const text = displayText(properties[key])
    if (text) return text
  }
  return ""
}

export function getFormFieldId(value: unknown, fieldName: string) {
  const targetKey = normalizeFormFieldKey(fieldName)
  const visited = new WeakSet<object>()

  function find(item: unknown): string {
    if (typeof item === "string") {
      try {
        return find(JSON.parse(item))
      } catch {
        return ""
      }
    }
    if (Array.isArray(item)) {
      for (const entry of item) {
        const result = find(entry)
        if (result) return result
      }
      return ""
    }
    if (!isRecord(item) || visited.has(item)) return ""
    visited.add(item)

    const properties = Object.fromEntries(Object.entries(item).map(([key, entry]) => [normalizeFormFieldKey(key), entry]))
    if (Object.hasOwn(properties, targetKey)) {
      const reference = properties[targetKey]
      if (isRecord(reference)) {
        const id = displayText(reference.id)
        if (id) return id
      }
    }

    for (const entry of Object.values(item)) {
      const result = find(entry)
      if (result) return result
    }
    return ""
  }

  return find(value)
}

export function getFormFieldValue(value: unknown, fieldName: string) {
  let parsedValue = value
  for (let depth = 0; depth < 3 && typeof parsedValue === "string"; depth += 1) {
    try {
      parsedValue = JSON.parse(parsedValue)
    } catch {
      return ""
    }
  }

  const targetKey = normalizeFormFieldKey(fieldName)
  const visited = new WeakSet<object>()

  function find(item: unknown): string {
    if (typeof item === "string") {
      try {
        return find(JSON.parse(item))
      } catch {
        return ""
      }
    }
    if (Array.isArray(item)) {
      for (const entry of item) {
        const result = find(entry)
        if (result) return result
      }
      return ""
    }
    if (!isRecord(item) || visited.has(item)) return ""
    visited.add(item)

    const properties = Object.fromEntries(Object.entries(item).map(([key, entry]) => [normalizeFormFieldKey(key), entry]))
    if (Object.hasOwn(properties, targetKey)) {
      const directValue = displayText(properties[targetKey])
      if (directValue) return directValue
    }

    const hasMatchingFieldName = fieldNameKeys.some(
      (key) => typeof properties[key] === "string" && normalizeFormFieldKey(properties[key] as string) === targetKey,
    )
    if (hasMatchingFieldName) {
      const fieldValue = getFieldValue(properties)
      if (fieldValue) return fieldValue
    }

    for (const entry of Object.values(item)) {
      const result = find(entry)
      if (result) return result
    }
    return ""
  }

  return find(parsedValue)
}
