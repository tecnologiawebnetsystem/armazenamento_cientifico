import assert from "node:assert/strict"
import test from "node:test"
import { getFormFieldValue } from "../../lib/servicenow-form-field-value.ts"

test("reads a labeled ServiceNow form field", () => {
  const form = JSON.stringify([{ label: "chave_cliente", display: "BZ2R" }])
  assert.equal(getFormFieldValue(form, "chave_cliente"), "BZ2R")
})

test("falls through an empty display value to field_value", () => {
  const form = [{ fieldName: "chave_cliente", displayValue: "", field_value: "BZ2R" }]
  assert.equal(getFormFieldValue(form, "chave_cliente"), "BZ2R")
})

test("reads a nested direct variable with a value object", () => {
  const form = { variables: { chave_cliente: { display_value: "", value: "BZ2R" } } }
  assert.equal(getFormFieldValue(form, "chave_cliente"), "BZ2R")
})

test("does not confuse a different field with the requested key", () => {
  const form = [{ fieldName: "responsavel", fieldValue: "BZ2R" }]
  assert.equal(getFormFieldValue(form, "chave_cliente"), "")
})
