"use client"

import useSWR from "swr"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { searchResponsibleCandidates } from "@/lib/api-client"

export function ResponsibleUserAutocomplete({
  value,
  onChange,
  idPrefix,
}: {
  value: string
  onChange: (value: string) => void
  idPrefix?: string
}) {
  const query = value.trim()
  const { data } = useSWR(
    query.length >= 1 ? ["responsible-user-candidates", query] : null,
    () => searchResponsibleCandidates(query),
    { keepPreviousData: true }
  )
  const fieldId = (id: string) => idPrefix ? `${idPrefix}-${id}` : id
  const suggestionsId = fieldId("responsible-user-suggestions")

  return (
    <Field>
      <FieldLabel htmlFor={fieldId("gestor")}>Responsável pela área de rede</FieldLabel>
      <Input
        id={fieldId("gestor")}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Informe a chave do responsável"
        list={suggestionsId}
        maxLength={80}
        autoComplete="off"
        required
      />
      <datalist id={suggestionsId}>
        {(data ?? []).map((candidate) => (
          <option key={candidate.userId} value={candidate.userId} />
        ))}
      </datalist>
      <FieldDescription>
        A chave pode vir da sua sessão ou do campo chave_contato do RITM. Você
        pode apagá-la e buscar outra chave cadastrada.
      </FieldDescription>
    </Field>
  )
}
