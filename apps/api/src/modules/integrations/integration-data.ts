import { isISO8601 } from 'class-validator'
import { createHash } from 'node:crypto'
import { Prisma } from '../../generated/prisma/client.js'

export const maxIntegrationRows = 500
export const integrationFields = ['customerCode', 'externalCustomerId', 'externalTransactionId', 'label', 'occurredAt', 'amount', 'currency'] as const
type Field = typeof integrationFields[number]
export type Mapping = Partial<Record<Field, string>>
export type InputRow = Record<string, unknown>
export type TransactionValue = { externalTransactionId: string; label: string; occurredAt: string; amount: string | null; currency: string | null }
export type CanonicalRow = { customerCode: string; externalCustomerId: string; transaction: TransactionValue | null }

export class IntegrationError extends Error {
  constructor(readonly code: string) { super(code) }
}

export function readMapping(raw: Record<string, unknown>): Mapping {
  const fields = Object.entries(raw)
  if (!Object.hasOwn(raw, 'customerCode') || !Object.hasOwn(raw, 'externalCustomerId')
    || fields.some(([key, value]) => !integrationFields.includes(key as Field) || typeof value !== 'string' || !value.trim() || value.length > 120)) {
    throw new IntegrationError('INVALID_MAPPING')
  }
  const transactionFields = ['externalTransactionId', 'label', 'occurredAt']
  if (fields.some(([key]) => !['customerCode', 'externalCustomerId'].includes(key))
    && (!transactionFields.every((key) => Object.hasOwn(raw, key)) || Object.hasOwn(raw, 'amount') !== Object.hasOwn(raw, 'currency'))) {
    throw new IntegrationError('INVALID_MAPPING')
  }
  return Object.fromEntries(fields.map(([key, value]) => [key, (value as string).trim()]))
}

export function objectRows(raw: unknown): InputRow[] {
  const data = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Object.hasOwn(raw, 'rows') ? (raw as { rows: unknown }).rows : null
  if (!Array.isArray(data) || data.some((row) => !row || typeof row !== 'object' || Array.isArray(row))) {
    throw new IntegrationError('INVALID_ROWS')
  }
  if (data.length > maxIntegrationRows) throw new IntegrationError('ROW_LIMIT')
  return data as InputRow[]
}

export function matrixRows(input: unknown[]): InputRow[] {
  const [first, ...rows] = input
  if (!Array.isArray(first) || !first.length || first.length > 64 || first.some((value) => typeof value !== 'string' || !value.trim())) {
    throw new IntegrationError('INVALID_HEADERS')
  }
  const headers = first.map((value: string) => value.trim())
  if (new Set(headers).size !== headers.length || rows.some((row) => !Array.isArray(row) || row.length > headers.length)) {
    throw new IntegrationError('INVALID_HEADERS')
  }
  return objectRows(rows.map((row) => Object.fromEntries(headers.map((header, index) => [header, (row as unknown[])[index]]))))
}

export function canonicalRow(row: InputRow, mapping: Mapping): CanonicalRow {
  const read = (field: Field, limit: number) => {
    const key = mapping[field]
    const value = key && Object.hasOwn(row, key) ? row[key] : undefined
    if (value == null || value === '') return ''
    const scalar = value instanceof Date ? value.toISOString()
      : typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? String(value) : value
    if (typeof scalar !== 'string' || scalar.length > limit || scalar.includes('\0')) throw new IntegrationError('INVALID_ROW')
    return scalar.trim()
  }
  const customerCode = read('customerCode', 40)
  const externalCustomerId = read('externalCustomerId', 200)
  if (!customerCode || !externalCustomerId) throw new IntegrationError('INVALID_ROW')
  const externalTransactionId = read('externalTransactionId', 200)
  const label = read('label', 160)
  const occurredAt = read('occurredAt', 40)
  const amount = read('amount', 24)
  const currency = read('currency', 3).toUpperCase()
  if (![externalTransactionId, label, occurredAt, amount, currency].some(Boolean)) return { customerCode, externalCustomerId, transaction: null }
  if (!externalTransactionId || !label || !occurredAt || !occurredAt.includes('T')
    || !/(?:Z|[+-]\d{2}:\d{2})$/.test(occurredAt) || !isISO8601(occurredAt, { strict: true, strictSeparator: true })
    || !!currency !== !!amount || (amount && (!/^-?\d{1,16}(\.\d{1,4})?$/.test(amount) || !/^[A-Z]{3}$/.test(currency)))) {
    throw new IntegrationError('INVALID_TRANSACTION')
  }
  const date = new Date(occurredAt)
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) throw new IntegrationError('INVALID_TRANSACTION')
  return { customerCode, externalCustomerId, transaction: { externalTransactionId, label, occurredAt: date.toISOString(),
    amount: amount ? new Prisma.Decimal(amount).toFixed(4) : null, currency: currency || null } }
}

export function transactionFingerprint(value: { label: string; occurredAt: Date | string; amount: Prisma.Decimal | string | null; currency: string | null }) {
  const date = typeof value.occurredAt === 'string' ? value.occurredAt : value.occurredAt.toISOString()
  return createHash('sha256').update(JSON.stringify([value.label, date,
    value.amount === null ? null : new Prisma.Decimal(value.amount).toFixed(4), value.currency])).digest('hex')
}
