import assert from 'node:assert/strict'
import test from 'node:test'
import { localPlan, parseProviderPlan, providerTool } from '../dist/modules/assistant/assistant-plan.js'

test('interprets Vietnamese commands, quoted names and Vietnam date boundaries', () => {
  const search = localPlan('Tìm khách hàng tiềm năng ở Đà Nẵng')
  assert.equal(search.tool, 'search_customers')
  assert.deepEqual([search.args.query, search.args.status, search.args.province], [undefined, 'LEAD', 'Đà Nẵng'])
  const quoted = localPlan('Tìm khách hàng "Công ty Nguồn ở Huế"')
  assert.equal(quoted.args.query, 'Công ty Nguồn ở Huế')
  assert.equal(quoted.args.province, undefined)
  assert.deepEqual(localPlan('Tóm tắt hồ sơ khách hàng CUST-01'), { tool: 'summarize_customer', args: { reference: 'CUST-01' } })
  assert.deepEqual(localPlan('Phân tích lịch sử tương tác của “Khách hàng A”'), { tool: 'analyze_interactions', args: { reference: 'Khách hàng A' } })
  const now = new Date('2026-11-30T17:00:00.000Z')
  assert.deepEqual(localPlan('Báo cáo theo nguồn tháng trước', now).args, {
    dimension: 'source', period: 'day', from: '2026-11-01', to: '2026-11-30', status: undefined, type: undefined,
  })
  assert.equal(localPlan('Hãy xóa tất cả khách hàng'), undefined)
})

test('accepts only the declared read-only tool schema and bounded arguments', () => {
  assert.equal(parseProviderPlan('delete_customer', '{}'), undefined)
  assert.equal(parseProviderPlan('summarize_customer', '{"reference":"CODE","workspaceId":"elsewhere"}'), undefined)
  assert.equal(parseProviderPlan('summarize_customer', '{}'), undefined)
  assert.equal(parseProviderPlan('summarize_customer', JSON.stringify({ reference: 'x'.repeat(121) })), undefined)
  assert.equal(parseProviderPlan('search_customers', JSON.stringify({ query: null, province: null, segment: null, status: 'ANY', type: null })), undefined)
  assert.equal(providerTool('create_report').parameters.additionalProperties, false)
  assert.deepEqual(parseProviderPlan('summarize_customer', '{"reference":"COD-1"}'), { tool: 'summarize_customer', args: { reference: 'COD-1' } })
})
