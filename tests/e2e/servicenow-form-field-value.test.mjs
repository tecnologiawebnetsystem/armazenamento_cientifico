import assert from "node:assert/strict"
import test from "node:test"
import { getFormFieldId, getFormFieldValue } from "../../lib/servicenow-form-field-value.ts"

test("reads a labeled ServiceNow form field", () => {
  const form = JSON.stringify([{ label: "chave_cliente", display: "BZ2R" }])
  assert.equal(getFormFieldValue(form, "chave_cliente"), "BZ2R")
})

test("uses the id of a sys_user reference instead of its display name", () => {
  const form = {
    opened_by: {
      label: "Aberto por",
      valor: "b21344531b82dc1095738770f54bcb6b",
      display: "Paulo Vitor Soares de Carvalho",
      class_name: "sys_user",
      id: "BZ2R",
      is_collection: "Falso",
    },
  }
  assert.equal(getFormFieldValue(form, "opened_by"), "BZ2R")
})

test("falls through an empty display value to field_value", () => {
  const form = [{ fieldName: "chave_cliente", displayValue: "", field_value: "BZ2R" }]
  assert.equal(getFormFieldValue(form, "chave_cliente"), "BZ2R")
})

test("reads a nested direct variable with a value object", () => {
  const form = { variables: { chave_cliente: { display_value: "", value: "BZ2R" } } }
  assert.equal(getFormFieldValue(form, "chave_cliente"), "BZ2R")
})

test("reads the item_action id from the ServiceNow RITM JSON object", () => {
  const form = {
    item_action: {
      label: "O que você deseja?",
      valor: "0a0eeb9e87b83610c8a8a6840cbb3569",
      display: "Solicitacão Área Científica",
      class_name: "x_petro_itsm_item_action",
      id: "solicitacao_area_cientifica",
      is_collection: "Falso",
    },
  }

  assert.equal(getFormFieldId(form, "item_action"), "solicitacao_area_cientifica")
  assert.equal(getFormFieldId(JSON.stringify(form), "item_action"), "solicitacao_area_cientifica")
  assert.equal(getFormFieldValue(form, "item_action"), "Solicitacão Área Científica")
  assert.equal(getFormFieldValue(JSON.stringify(form), "item_action"), "Solicitacão Área Científica")
})

test("reads the DFS path from the ServiceNow variable object shown in the RITM JSON", () => {
  const path = String.raw`\\dfs.petrobras.biz\cientifico\res\usuarios\bexp`
  const form = {
    CB_FORNECA_CAMINHO_DFS: {
      label: "Por favor, forneça o caminho DFS:",
      valor: path,
      display: path,
      class_name: "",
      id: path,
      is_collection: "Falso",
    },
  }

  assert.equal(getFormFieldValue(form, "CB_FORNECA_CAMINHO_DFS"), path)
  assert.equal(getFormFieldValue({ CB_FORNECA_CAMINHO_DFS: { valor: path } }, "CB_FORNECA_CAMINHO_DFS"), path)
})

test("does not confuse a different field with the requested key", () => {
  const form = [{ fieldName: "responsavel", fieldValue: "BZ2R" }]
  assert.equal(getFormFieldValue(form, "chave_cliente"), "")
})
