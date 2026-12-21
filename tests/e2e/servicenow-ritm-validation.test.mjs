import assert from "node:assert/strict"
import test from "node:test"
import { hasCompleteNetworkAreaForm, isScientificAreaRequestId } from "../../lib/servicenow-ritm-validation.ts"

test("accepts only the scientific network-area request id", () => {
  assert.equal(isScientificAreaRequestId("solicitacao_area_cientifica"), true)
  assert.equal(isScientificAreaRequestId(" solicitacao_area_cientifica "), true)
  assert.equal(isScientificAreaRequestId("solicitacao_acesso"), false)
  assert.equal(isScientificAreaRequestId(undefined), false)
})

test("requires every network-area form field to be filled", () => {
  assert.equal(hasCompleteNetworkAreaForm(["RITM0012345", "Area", "COD-0001"]), true)
  assert.equal(hasCompleteNetworkAreaForm(["RITM0012345", " ", "COD-0001"]), false)
  assert.equal(hasCompleteNetworkAreaForm([]), false)
})
