import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSheet, safeCell, writeSheet } from '../dist/modules/customer-data/spreadsheets.js'
import { validateFieldValue } from '../dist/modules/customer-settings/field-values.js'
import { normalizeIdentity } from '../dist/modules/customer-data/data.service.js'

test('normalizes Vietnamese identifiers and preserves international text storage', () => {
  assert.equal(normalizeIdentity('  ĐIỆN MÁY HỒ CHÍ MINH  '), 'dien may ho chi minh')
  assert.equal(validateFieldValue({ type: 'TEXT', options: [], validation: { maxLength: 4 } }, 'Việt'), 'Việt')
  assert.throws(() => validateFieldValue({ type: 'NUMBER', options: [], validation: { min: 0, max: 8 } }, 9))
  assert.throws(() => validateFieldValue({ type: 'DATE', options: [] }, '2026-02-29'))
})
test('safely writes quoted CSV, mitigates formulas and rejects damaged spreadsheets', async () => {
  assert.equal(safeCell(' \u200b=1+1'), "' \u200b=1+1")
  assert.equal(safeCell('+8412345678'), "'+8412345678")
  assert.equal(safeCell(-100), '-100')
  const bytes = await writeSheet('csv', ['code', 'name'], [['AA', 'Công ty, "Việt"']])
  assert.deepEqual(await readSheet('fixture.csv', bytes), { headers: ['code', 'name'], rows: [['AA', 'Công ty, "Việt"']] })
  await assert.rejects(readSheet('fixture.xlsx', Buffer.from('invalid workbook')))
  await assert.rejects(readSheet('fixture.csv', Buffer.from('name,name\nA,B')))
})
