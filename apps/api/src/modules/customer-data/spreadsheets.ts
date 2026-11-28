import { BadRequestException } from '@nestjs/common'
import ExcelJS from 'exceljs'
import { parse } from 'csv-parse/sync'
import { fromBuffer } from 'yauzl'
import { extname } from 'node:path'

export const MAX_IMPORT_ROWS = 10_000
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024
export const columns = [
  'code', 'name', 'type', 'status', 'email', 'phone', 'taxCode', 'website', 'address', 'description',
  'legalName', 'tradingName', 'registrationNumber', 'industry', 'companySize', 'billingAddress',
  'country', 'province', 'district', 'postalCode',
] as const
export type SpreadsheetColumn = typeof columns[number]
export type SpreadsheetFormat = 'csv' | 'xlsx'

export function safeCell(value: unknown) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  const text = Array.isArray(value) ? value.join(', ') : String(value)
  return /^[\s\u200b\ufeff]*[=+\-@]/.test(text) || [9, 10, 13].includes(text.charCodeAt(0)) ? "'" + text : text
}

function validateArchive(buffer: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true, strictFileNames: true }, (error, archive) => {
      if (error || !archive) return reject(new BadRequestException())
      let bytes = 0
      let count = 0
      const allowedBytes = 64 * 1024 * 1024
      const rejectArchive = () => {
        archive.close()
        reject(new BadRequestException())
      }
      archive.on('error', rejectArchive)
      archive.on('end', resolve)
      archive.on('entry', (entry) => {
        count += 1
        if (count > 300 || entry.uncompressedSize > 20 * 1024 * 1024
          || entry.uncompressedSize / Math.max(entry.compressedSize, 1) > 1500
          || /vba|externalLinks|embeddings|activeX|oleObject/i.test(entry.fileName)
          || (entry.generalPurposeBitFlag & 1) !== 0) {
          return rejectArchive()
        }
        if (entry.fileName.endsWith('/')) return archive.readEntry()
        archive.openReadStream(entry, (error, stream) => {
          if (error || !stream) return rejectArchive()
          stream.on('error', rejectArchive)
          stream.on('data', (chunk: Buffer) => {
            bytes += chunk.length
            if (bytes > allowedBytes) {
              stream.destroy()
              rejectArchive()
            }
          })
          stream.on('end', () => archive.readEntry())
        })
      })
      archive.readEntry()
    })
  })
}

export async function readSheet(filename: string, bytes: Buffer): Promise<{ headers: string[]; rows: string[][] }> {
  if (!bytes.length || bytes.length > MAX_IMPORT_BYTES) throw new BadRequestException()
  try {
    let matrix: string[][]
    if (extname(filename).toLowerCase() === '.csv') {
      matrix = parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes), {
        bom: true, skip_empty_lines: true, max_record_size: 10_000,
        on_record: (record: string[], context) => {
          if (context.records > MAX_IMPORT_ROWS + 1 || record.length > 64) throw new Error('Sheet limit')
          return record
        },
      }) as string[][]
    } else if (extname(filename).toLowerCase() === '.xlsx') {
      await validateArchive(bytes)
      const workbook = new ExcelJS.Workbook()
      await workbook.xlsx.load(Uint8Array.from(bytes).buffer)
      const sheet = workbook.worksheets[0]
      if (!sheet || workbook.worksheets.length !== 1 || sheet.rowCount > MAX_IMPORT_ROWS + 1 || sheet.columnCount > 64) {
        throw new BadRequestException()
      }
      matrix = []
      for (let rowIndex = 1; rowIndex <= sheet.rowCount; rowIndex++) {
        const row = sheet.getRow(rowIndex)
        matrix.push(Array.from({ length: sheet.columnCount }, (_, column) => {
          const cell = row.getCell(column + 1)
          const value = cell.value
          if (value === null) return ''
          if (typeof value === 'object' && !(value instanceof Date)) throw new BadRequestException()
          return value instanceof Date ? value.toISOString() : String(value)
        }))
      }
    } else {
      throw new BadRequestException()
    }

    const [first, ...rows] = matrix
    const headers = first?.map((header) => header.trim()).filter((header, index, list) =>
      // Ignore only trailing blank columns from Excel.
      header !== '' || list.slice(index + 1).some(Boolean))
    if (!headers?.length || headers.some((header) => !header || header.length > 100)
      || new Set(headers).size !== headers.length || rows.length > MAX_IMPORT_ROWS) throw new BadRequestException()

    const content = rows.map((row) => row.slice(0, headers.length))
    if (content.some((row) => row.some((cell) => cell.length > 4000 || cell.includes('\0')))) throw new BadRequestException()
    return { headers, rows: content }
  } catch {
    throw new BadRequestException()
  }
}

export async function writeSheet(format: SpreadsheetFormat, headers: string[], rows: unknown[][]) {
  if (format === 'csv') {
    const safeRows = [headers, ...rows].map((row) => row.map(safeCell))
    return Buffer.from('\uFEFF' + safeRows.map((row) => row.map((cell) => '"' + cell.replaceAll('"', '""') + '"').join(',')).join('\r\n'))
  }
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Customers')
  sheet.addRows([headers, ...rows].map((row) => row.map((value) =>
    typeof value === 'number' || typeof value === 'boolean' ? value : safeCell(value))))
  return Buffer.from(await workbook.xlsx.writeBuffer())
}
