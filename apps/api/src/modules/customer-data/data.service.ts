import { enqueueWorkflows, type WorkflowEvent } from '../workflows/workflow-config.js'
import { randomUUID } from 'node:crypto'
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { plainToInstance } from 'class-transformer'
import { validateSync } from 'class-validator'
import { PrismaService } from '../../database/prisma.service.js'
import { Prisma } from '../../generated/prisma/client.js'
import type { CustomFieldType } from '../../generated/prisma/enums.js'
import { recordAudit } from '../audit/audit.service.js'
import { validateFieldValue } from '../customer-settings/field-values.js'
import { archiveRoles, workspaceScope } from '../customers/customer-access.js'
import { CreateCustomerInput } from '../customers/customers.dto.js'
import { CustomersService, customerSelect } from '../customers/customers.service.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import type { DuplicateInput, ExecuteImportInput, ExportCustomersInput, ViewInput } from './data.dto.js'
import { columns, MAX_IMPORT_ROWS, readSheet, writeSheet, type SpreadsheetFormat } from './spreadsheets.js'

const jobSelect = { id: true, fileName: true, status: true, rowCount: true, createdAt: true, updatedAt: true } as const
type SheetData = { headers: string[]; rows: string[][]; mapping?: Record<string, string> }
type Candidate = { row: number; id: string; reasons: string[] }
type MappedField = { id: string; key: string; type: CustomFieldType; options: string[]; validation: Prisma.JsonValue }
type FieldValue = { definitionId: string; value: Prisma.InputJsonValue }
type ImportRow = { row: number; data: CreateCustomerInput; customValues: FieldValue[]; invalid: string[]; matches: string[] }
type ValidationResult = { valid: number; invalid: number; matching: number; errors: { row: number; issues: string[] }[] }
function visibleReport<T extends ValidationResult>(report: T) {
  return { ...report, errors: report.errors.slice(0, 100) }
}

export function normalizeIdentity(value: string | undefined | null) {
  return value?.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd') ?? ''
}

function scope(context: WorkspaceContext) {
  return { workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId, archiveRoles) }
}

async function ensureWorkspace(db: Prisma.TransactionClient, context: WorkspaceContext) {
  const workspace = await db.workspace.findUnique({
    where: { id: context.workspaceId, ...workspaceScope(context.actorId, archiveRoles) }, select: { id: true },
  })
  if (!workspace) throw new NotFoundException()
}

async function conflict<T>(operation: Promise<T>): Promise<T> {
  try {
    return await operation
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2025') throw new NotFoundException()
      if (['P2002', 'P2003', 'P2034'].includes(error.code)) throw new ConflictException()
    }
    throw error
  }
}

function chunks<T>(data: T[], size: number) {
  return Array.from({ length: Math.ceil(data.length / size) }, (_, index) => data.slice(index * size, (index + 1) * size))
}

function validMapping(input: Record<string, string>, headers: string[]) {
  if (Object.keys(input).length > columns.length + 30 || Object.entries(input).some(([key, header]) =>
    (!columns.some((field) => field === key) && !/^custom\.[a-z][a-z0-9_-]{0,59}$/.test(key))
      || typeof header !== 'string' || !headers.includes(header))) {
    throw new BadRequestException()
  }
  if (!['code', 'name', 'type'].every((field) => Object.hasOwn(input, field))) throw new BadRequestException()
  return Object.fromEntries(Object.entries(input))
}

async function candidates(db: Prisma.TransactionClient, workspaceId: string, rows: Array<{
  row: number; excludeId?: string; code?: string; name?: string; legalName?: string | null; email?: string | null; phone?: string | null; taxCode?: string | null
}>, names = false): Promise<Candidate[]> {
  const found: Candidate[] = []
  for (const batch of chunks(rows, 500)) {
    const normalized = batch.map((item) => ({
      row: item.row, excludeId: item.excludeId ?? null, code: item.code ?? '', email: item.email?.trim().toLowerCase() ?? '',
      phone: item.phone?.replace(/\D/g, '') ?? '',
      tax: item.taxCode?.trim().toLowerCase().replace(/[^a-z0-9]/g, '') ?? '',
      name: names ? normalizeIdentity(item.name) : '',
      legal: names ? normalizeIdentity(item.legalName) : '',
    }))
    found.push(...await db.$queryRaw<Candidate[]>`
      SELECT input.row, matched.id, matched.reasons
      FROM jsonb_to_recordset(${JSON.stringify(normalized)}::jsonb)
        AS input(row int, "excludeId" uuid, code text, email text, phone text, tax text, name text, legal text)
      CROSS JOIN LATERAL (
        SELECT c.id, array_remove(ARRAY[
          CASE WHEN input.code <> '' AND c.code = input.code THEN 'code' END,
          CASE WHEN input.email <> '' AND lower(btrim(c.email)) = input.email THEN 'email' END,
          CASE WHEN length(input.phone) >= 5 AND regexp_replace(c.phone, '[^0-9]', '', 'g') = input.phone THEN 'phone' END,
          CASE WHEN input.tax <> '' AND regexp_replace(lower(c.tax_code), '[^a-z0-9]', '', 'g') = input.tax THEN 'taxCode' END,
          CASE WHEN input.name <> '' AND customer_normalized_name(c.name) = input.name THEN 'name' END,
          CASE WHEN input.legal <> '' AND customer_normalized_name(c.legal_name) = input.legal THEN 'legalName' END
        ], NULL) AS reasons
        FROM customers c
        WHERE c.workspace_id = ${workspaceId}::uuid
          AND (c.merged_into_id IS NULL OR (input.code <> '' AND c.code = input.code))
          AND (NOT ${names} OR c.deleted_at IS NULL)
          AND c.id IS DISTINCT FROM input."excludeId"
          AND (
            (input.code <> '' AND c.code = input.code)
            OR (input.email <> '' AND lower(btrim(c.email)) = input.email)
            OR (length(input.phone) >= 5 AND regexp_replace(c.phone, '[^0-9]', '', 'g') = input.phone)
            OR (input.tax <> '' AND regexp_replace(lower(c.tax_code), '[^a-z0-9]', '', 'g') = input.tax)
            OR (input.name <> '' AND customer_normalized_name(c.name) = input.name)
            OR (input.legal <> '' AND customer_normalized_name(c.legal_name) = input.legal)
          )
        ORDER BY c.id LIMIT 31
      ) matched
    `)
  }
  return found
}

function parseCustomCell(field: MappedField, cell: string) {
  let raw: unknown = cell
  if (field.type === 'NUMBER') {
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(cell)) throw new BadRequestException()
    raw = Number(cell)
  }
  if (field.type === 'BOOLEAN' && /^(true|false)$/i.test(cell)) raw = cell.toLowerCase() === 'true'
  if (field.type === 'MULTI_SELECT') raw = JSON.parse(cell)
  return validateFieldValue(field, raw)
}

async function validateRows(db: Prisma.TransactionClient, workspaceId: string, sheet: SheetData) {
  const mapping = validMapping(sheet.mapping ?? {}, sheet.headers)
  const fields = Object.entries(mapping).filter(([field]) => !field.startsWith('custom.'))
    .map(([field, header]) => [field, sheet.headers.indexOf(header)] as const)
  const keys = Object.keys(mapping).filter((field) => field.startsWith('custom.')).map((field) => field.slice('custom.'.length))
  if (keys.length > 30) throw new BadRequestException()
  const mapped = keys.length ? await db.customFieldDefinition.findMany({
    where: { workspaceId, key: { in: keys }, archivedAt: null },
    select: { id: true, key: true, type: true, options: true, validation: true },
  }) : []
  if (mapped.length !== keys.length) throw new BadRequestException()
  const custom = mapped.map((field) => ({ field, column: sheet.headers.indexOf(mapping['custom.' + field.key]) }))
  const rows: ImportRow[] = []
  const codes = new Set<string>()
  const seenKeys = new Set<string>()
  for (const [index, row] of sheet.rows.entries()) {
    if (!row.some((cell) => cell.trim())) continue
    const raw = Object.fromEntries(fields.map(([field, column]) => {
      const cell = row[column]?.trim() ?? ''
      if (field === 'type' || field === 'status') return [field, cell ? cell.toUpperCase() : undefined]
      return [field, cell || undefined]
    }))
    const data = plainToInstance(CreateCustomerInput, raw)
    const invalid = validateSync(data, { whitelist: true, forbidNonWhitelisted: true }).map((error) => 'invalid:' + error.property)
    const customValues: FieldValue[] = []
    for (const { field, column } of custom) {
      const cell = row[column]?.trim()
      if (!cell) continue
      try {
        const value = parseCustomCell(field, cell)
        if (Array.isArray(value) && value.length === 0) continue
        customValues.push({ definitionId: field.id, value })
      } catch {
        invalid.push('invalid:custom.' + field.key)
      }
    }
    if (data.code && codes.has(data.code)) invalid.push('duplicate_code_in_file')
    const identities = [
      data.email ? 'email:' + data.email.toLowerCase() : '',
      data.phone && data.phone.replace(/\D/g, '').length >= 5 ? 'phone:' + data.phone.replace(/\D/g, '') : '',
      data.taxCode ? 'tax:' + data.taxCode.toLowerCase().replace(/[^a-z0-9]/g, '') : '',
    ].filter(Boolean)
    if (!invalid.length && identities.some((identity) => seenKeys.has(identity))) invalid.push('duplicate_identity_in_file')
    if (!invalid.length) {
      codes.add(data.code)
      for (const identity of identities) seenKeys.add(identity)
    }
    rows.push({ row: index + 2, data, customValues, invalid, matches: [] })
  }

  if (!rows.length) throw new BadRequestException()
  const matches = await candidates(db, workspaceId, rows.filter((item) => !item.invalid.length)
    .map((item) => ({ row: item.row, ...item.data })))
  const matchesByRow = new Map<number, string[]>()
  for (const match of matches) {
    const current = matchesByRow.get(match.row) ?? []
    current.push(match.id)
    matchesByRow.set(match.row, current)
  }
  for (const row of rows) row.matches = matchesByRow.get(row.row) ?? []
  const errors = rows.filter((item) => item.invalid.length || item.matches.length > 1).map((item) => ({
    row: item.row, issues: item.invalid.length ? item.invalid : ['ambiguous_existing_match'],
  }))
  return {
    rows,
    report: { valid: rows.length - errors.length, invalid: errors.length, matching: rows.filter((item) => item.matches.length).length, errors },
  }
}

@Injectable()
export class CustomerDataService {
  constructor(private readonly prisma: PrismaService, private readonly customers: CustomersService) {}

  async duplicates(context: WorkspaceContext, input: DuplicateInput) {
    const workspace = await this.prisma.client.workspace.findUnique({
      where: { id: context.workspaceId, ...workspaceScope(context.actorId) }, select: { id: true },
    })
    if (!workspace) throw new NotFoundException()
    const matches = await candidates(this.prisma.client, context.workspaceId, [{ row: 1, ...input }], true)
    const records = await this.prisma.client.customer.findMany({
      where: {
        id: { in: matches.map(({ id }) => id), not: input.excludeId },
        workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId), deletedAt: null,
      },
      select: { id: true, code: true, name: true, type: true, status: true, email: true, phone: true },
    })

    return records.map((customer) => {
      const reasons = matches.find(({ id }) => id === customer.id)?.reasons ?? []
      return { ...customer, reasons, confidence: reasons.some((reason) => ['email', 'phone', 'taxCode'].includes(reason)) ? 'HIGH' : 'REVIEW' }
    }).sort((first, second) => first.confidence.localeCompare(second.confidence) || second.reasons.length - first.reasons.length || first.name.localeCompare(second.name, 'vi'))
  }

  async upload(context: WorkspaceContext, file?: { originalname: string; buffer: Buffer }) {
    if (!file) throw new BadRequestException()
    const payload = await readSheet(file.originalname, file.buffer)
    return this.prisma.transaction(async (tx) => {
      await ensureWorkspace(tx, context)
      const job = await tx.customerImportJob.create({
        data: {
          workspaceId: context.workspaceId, actorId: context.actorId, fileName: file.originalname.slice(0, 180),
          status: 'UPLOADED', rowCount: payload.rows.length, payload,
        },
        select: jobSelect,
      })
      return { ...job, headers: payload.headers, previewRows: payload.rows.slice(0, 10) }
    })
  }

  async jobs(context: WorkspaceContext, after?: string) {
    const criteria = scope(context)
    const anchor = after ? await this.prisma.client.customerImportJob.findUnique({
      where: { id: after, ...criteria }, select: { id: true, createdAt: true },
    }) : null
    if (after && !anchor) throw new NotFoundException()
    const rows = await this.prisma.client.customerImportJob.findMany({
      where: { ...criteria, OR: anchor ? [
        { createdAt: { lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lt: anchor.id } },
      ] : undefined },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 26, select: jobSelect,
    })
    return { items: rows.slice(0, 25), nextCursor: rows.length > 25 ? rows[24].id : null }
  }

  async job(context: WorkspaceContext, id: string) {
    const task = await this.prisma.client.customerImportJob.findUnique({
      where: { id, ...scope(context) }, select: { ...jobSelect, payload: true, report: true },
    })
    if (!task) throw new NotFoundException()
    const { payload, report, ...information } = task
    const sheet = payload as unknown as SheetData
    const summary = report as ValidationResult | null
    return {
      ...information, headers: sheet.headers, previewRows: sheet.rows.slice(0, 10),
      mapping: sheet.mapping ?? null, report: summary ? visibleReport(summary) : null,
    }
  }

  validate(context: WorkspaceContext, id: string, mapping: Record<string, string>) {
    return conflict(this.prisma.transaction(async (tx) => {
      const where = { id, ...scope(context) }
      const job = await tx.customerImportJob.findUniqueOrThrow({ where })
      if (job.status === 'COMPLETED') throw new ConflictException()
      const sheet = job.payload as unknown as SheetData
      const payload = { ...sheet, mapping: validMapping(mapping, sheet.headers) }
      const { report } = await validateRows(tx, context.workspaceId, payload)
      await tx.customerImportJob.update({ where, data: { status: 'VALIDATED', payload, report } })
      return visibleReport(report)
    }, 120_000))
  }

  execute(context: WorkspaceContext, id: string, input: ExecuteImportInput) {
    if (input.strategy === 'UPDATE_MATCHED' && input.confirmUpdates !== true) throw new BadRequestException()
    return conflict(this.prisma.transaction(async (tx) => {
      const where = { id, ...scope(context) }
      const job = await tx.customerImportJob.findUniqueOrThrow({ where })
      if (job.status === 'COMPLETED') return visibleReport(job.report as ValidationResult)
      if (job.status !== 'VALIDATED') throw new ConflictException()
      const { rows, report } = await validateRows(tx, context.workspaceId, job.payload as unknown as SheetData)
      if (input.strategy === 'CREATE_ONLY' && (report.invalid || report.matching)) throw new ConflictException()
      const { actorId, workspaceId } = context
      const result = { created: 0, updated: 0, skipped: rows.length }
      const newRows: Prisma.CustomerCreateManyInput[] = []
      const updated = new Set<string>()
      const newValues: Prisma.CustomFieldValueCreateManyInput[] = []
      const statusEvents: WorkflowEvent[] = []

      for (const row of rows) {
        if (row.invalid.length || row.matches.length > 1) continue
        const { data, matches: [match] } = row
        if (!match) {
          const id = randomUUID()
          newRows.push({ ...data, id, workspaceId, createdById: actorId, updatedById: actorId })
          newValues.push(...row.customValues.map((field) => ({ ...field, customerId: id, workspaceId })))
        } else if (input.strategy === 'UPDATE_MATCHED' && !updated.has(match)) {
          const existing = await tx.customer.findUnique({
            where: { id: match, ...scope(context), deletedAt: null, mergedIntoId: null },
            select: customerSelect,
          })
          if (!existing) continue
          const { code: preservedCode, ...fields } = data
          void preservedCode
          const current = await tx.customer.update({
            where: { id: existing.id, ...scope(context), version: existing.version },
            data: { ...fields, updatedById: actorId, version: { increment: 1 } }, select: customerSelect,
          })
          for (const { definitionId, value } of row.customValues) {
            await tx.customFieldValue.upsert({
              where: { customerId_definitionId: { customerId: existing.id, definitionId } },
              create: { workspaceId, customerId: existing.id, definitionId, value }, update: { value },
            })
          }
          await recordAudit(tx, context, {
            action: 'IMPORT', entityType: 'customer', entityId: existing.id, customerId: existing.id,
            before: existing, after: { ...current, ...(row.customValues.length && { customFieldValues: row.customValues.map(({ definitionId }) => definitionId) }) },
          })
          if (existing.status !== current.status) statusEvents.push({
            trigger: 'CUSTOMER_STATUS_CHANGED', key: `customer-status:${current.id}:${current.version}`,
            customerId: current.id, status: current.status, type: current.type,
          })
          updated.add(match)
          result.updated++
        }
      }
      for (const batch of chunks(newRows, 250)) {
        await tx.customer.createMany({ data: batch })
        await enqueueWorkflows(tx, workspaceId, batch.map((row) => ({
          trigger: 'CUSTOMER_CREATED', key: `customer-created:${row.id}`, customerId: row.id!, status: row.status ?? 'LEAD', type: row.type,
        })))
        result.created += batch.length
        await tx.auditLog.createMany({
          data: batch.map((row) => ({
            workspaceId, actorId, requestId: context.requestId, action: 'IMPORT', entityType: 'customer',
            customerId: row.id!, entityId: row.id!, changedFields: ['source'], after: { source: 'IMPORT' },
          })),
        })
      }
      for (const batch of chunks(newValues, 250)) await tx.customFieldValue.createMany({ data: batch })
      for (const batch of chunks(statusEvents, 250)) await enqueueWorkflows(tx, workspaceId, batch)
      result.skipped -= result.created + result.updated
      const finalReport = { ...report, ...result }
      await tx.customerImportJob.update({ where, data: { status: 'COMPLETED', report: finalReport } })
      await recordAudit(tx, context, {
        action: 'IMPORT', entityType: 'customer_import', entityId: id, customerId: null, before: null, after: result,
      })
      return visibleReport(finalReport)
    }, 120_000))
  }

  async errorReport(context: WorkspaceContext, id: string) {
    const job = await this.prisma.client.customerImportJob.findUnique({ where: { id, ...scope(context) }, select: { report: true } })
    if (!job) throw new NotFoundException()
    const errors = (job.report as ValidationResult | null)?.errors ?? []
    return writeSheet('csv', ['row', 'issues'], errors.map((error) => [error.row, error.issues.join('; ')]))
  }

  async export(context: WorkspaceContext, body: ExportCustomersInput) {
    const filter = await this.customers.filteredCustomers(context.actorId, context.workspaceId, body.filter ?? {}, false, context)
    const fields = body.columns ?? [...columns]
    return this.prisma.transaction(async (tx) => {
      await ensureWorkspace(tx, context)
      const rows = await tx.customer.findMany({
        where: { ...filter, ...scope(context), id: body.ids ? { in: body.ids } : undefined },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: MAX_IMPORT_ROWS + 1,
        select: {
          ...customerSelect,
          customFieldValues: { where: { definitionId: { in: body.fieldIds ?? [] } }, select: { definitionId: true, value: true } },
        },
      })
      if (body.ids && rows.length !== body.ids.length) throw new NotFoundException()
      if (rows.length > MAX_IMPORT_ROWS) throw new BadRequestException()

      const definitions = body.fieldIds?.length ? await tx.customFieldDefinition.findMany({
        where: { workspaceId: context.workspaceId, id: { in: body.fieldIds }, archivedAt: null },
        select: { id: true, key: true, defaultValue: true },
        orderBy: [{ displayOrder: 'asc' }, { id: 'asc' }],
      }) : []
      if (definitions.length !== (body.fieldIds?.length ?? 0)) throw new NotFoundException()
      const data = rows.map((row) => [
        ...fields.map((field) => row[field]),
        ...definitions.map((definition) => {
          const value = row.customFieldValues.find(({ definitionId }) => definitionId === definition.id)?.value ?? definition.defaultValue
          return Array.isArray(value) ? JSON.stringify(value) : value
        }),
      ])
      const bytes = await writeSheet(body.format, [...fields, ...definitions.map((definition) => 'custom.' + definition.key)], data)
      await recordAudit(tx, context, {
        action: 'EXPORT', entityType: 'customer_export', entityId: randomUUID(),
        customerId: null, before: null, after: { count: rows.length, format: body.format },
      })
      return bytes
    }, 120_000)
  }

  template(format: SpreadsheetFormat) {
    return writeSheet(format, [...columns], [])
  }

  views(context: WorkspaceContext) {
    return this.prisma.client.customerSavedView.findMany({
      where: { workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId), userId: context.actorId },
      select: { id: true, name: true, query: true }, take: 51, orderBy: { name: 'asc' },
    })
  }

  saveView(context: WorkspaceContext, input: ViewInput) {
    const name = input.name.trim()
    if (!name) throw new BadRequestException()
    const query = new URLSearchParams(input.query)
    const allowed = new Set([
      'q', 'type', 'status', 'segment', 'industry', 'missingEmail', 'missingPhone', 'groupId', 'sourceId', 'tagId', 'ownerMembershipId',
      'unassigned', 'customFieldId', 'customFieldQuery', 'createdFrom', 'createdTo', 'updatedFrom', 'updatedTo', 'pageSize', 'sort', 'direction',
    ])
    if (Array.from(query.keys()).some((key) => !allowed.has(key))) throw new BadRequestException()
    return conflict(this.prisma.transaction(async (tx) => {
      const workspace = await tx.workspace.findUnique({
        where: { id: context.workspaceId, ...workspaceScope(context.actorId) }, select: { id: true },
      })
      if (!workspace) throw new NotFoundException()
      if (await tx.customerSavedView.count({ where: { workspaceId: context.workspaceId, userId: context.actorId } }) >= 50) {
        throw new ConflictException()
      }
      return tx.customerSavedView.create({
        data: { name, query: query.toString(), workspaceId: context.workspaceId, userId: context.actorId },
        select: { id: true, name: true, query: true },
      })
    }))
  }

  async deleteView(context: WorkspaceContext, id: string) {
    const result = await this.prisma.client.customerSavedView.deleteMany({
      where: { id, workspaceId: context.workspaceId, workspace: workspaceScope(context.actorId), userId: context.actorId },
    })
    if (!result.count) throw new NotFoundException()
  }
}
