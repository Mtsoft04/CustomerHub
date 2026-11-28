import { Injectable } from '@nestjs/common'
import pg from 'pg'
import type { IntegrationKind } from '../../generated/prisma/enums.js'
import { readSheet } from '../customer-data/spreadsheets.js'
import { IntegrationError, matrixRows, maxIntegrationRows, objectRows, type InputRow, type Mapping } from './integration-data.js'

type PullKind = 'REST' | 'DATABASE' | 'GOOGLE_SHEETS'
type Connection = {
  kind: PullKind; url?: string; tokenEnv?: string; databaseUrlEnv?: string; schema?: string; view?: string
  spreadsheetId?: string; range?: string; clientIdEnv?: string; clientSecretEnv?: string; refreshTokenEnv?: string
}

export function isPull(kind: IntegrationKind): kind is PullKind {
  return kind === 'REST' || kind === 'DATABASE' || kind === 'GOOGLE_SHEETS'
}

function settings(workspaceId: string): Record<string, Connection> {
  try {
    const all: unknown = JSON.parse(process.env.CUSTOMERHUB_INTEGRATION_PROFILES ?? '{}')
    const workspace = all && typeof all === 'object' && Object.hasOwn(all, workspaceId)
      ? (all as Record<string, unknown>)[workspaceId] : null
    return workspace && typeof workspace === 'object' && !Array.isArray(workspace) ? workspace as Record<string, Connection> : {}
  } catch {
    throw new IntegrationError('INVALID_CONNECTOR_CONFIG')
  }
}

function secret(key: string | undefined): string {
  if (!key || !/^CUSTOMERHUB_CONNECTOR_[A-Z0-9_]+$/.test(key) || !process.env[key]) {
    throw new IntegrationError('CONNECTOR_SECRET_MISSING')
  }
  return process.env[key]
}

async function requestJson(url: URL, options: RequestInit = {}): Promise<unknown> {
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(12000) })
  if (!response.ok || !response.body) throw new IntegrationError('CONNECTOR_RESPONSE')
  const reader = response.body.getReader()
  const parts: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const item = await reader.read()
      if (item.done) break
      length += item.value.byteLength
      if (length > 2 * 1024 * 1024) throw new IntegrationError('RESPONSE_LIMIT')
      parts.push(item.value)
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts))) as unknown }
  catch { throw new IntegrationError('CONNECTOR_RESPONSE') }
}

async function googleToken(profile: Connection) {
  if (profile.tokenEnv) return secret(profile.tokenEnv)
  const data = await requestJson(new URL('https://oauth2.googleapis.com/token'), { method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token', client_id: secret(profile.clientIdEnv),
      client_secret: secret(profile.clientSecretEnv), refresh_token: secret(profile.refreshTokenEnv),
    }),
  }) as { access_token?: unknown } | null
  if (typeof data?.access_token !== 'string' || !data.access_token) throw new IntegrationError('CONNECTOR_RESPONSE')
  return data.access_token
}

function identifier(name: string | undefined) {
  if (!name || !/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(name)) throw new IntegrationError('INVALID_CONNECTOR_CONFIG')
  return '"' + name + '"'
}

@Injectable()
export class IntegrationConnectors {
  profiles(workspaceId: string) {
    return Object.entries(settings(workspaceId)).flatMap(([key, entry]) =>
      /^[A-Za-z0-9_-]{1,60}$/.test(key) && entry && isPull(entry.kind) ? [{ key, kind: entry.kind }] : [])
  }

  async file(name: string, content: Buffer) {
    try {
      const { headers, rows } = await readSheet(name, content)
      return matrixRows([headers, ...rows.filter((row) => row.some((cell) => cell.trim()))])
    } catch (error) {
      if (error instanceof IntegrationError) throw error
      throw new IntegrationError('INVALID_FILE')
    }
  }

  async pull(workspaceId: string, key: string, kind: PullKind, mapping: Mapping): Promise<InputRow[]> {
    const profiles = settings(workspaceId)
    const profile = Object.hasOwn(profiles, key) ? profiles[key] : null
    if (!profile || profile.kind !== kind) throw new IntegrationError('INVALID_CONNECTOR_CONFIG')
    if (kind === 'REST') {
      const url = URL.parse(profile.url ?? '')
      if (!url || url.protocol !== 'https:' || url.username || url.password) throw new IntegrationError('INVALID_CONNECTOR_CONFIG')
      const headers = profile.tokenEnv ? { Authorization: 'Bearer ' + secret(profile.tokenEnv) } : undefined
      return objectRows(await requestJson(url, { headers }))
    }
    if (kind === 'GOOGLE_SHEETS') {
      const { spreadsheetId, range } = profile
      if (!spreadsheetId || !/^[\w-]{8,180}$/.test(spreadsheetId) || !range || range.length > 160) {
        throw new IntegrationError('INVALID_CONNECTOR_CONFIG')
      }
      const url = new URL(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(range)}`)
      url.search = new URLSearchParams({ majorDimension: 'ROWS', valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'FORMATTED_STRING' }).toString()
      const data = await requestJson(url, { headers: { Authorization: 'Bearer ' + await googleToken(profile) } }) as { values?: unknown } | null
      if (!data || !Array.isArray(data.values)) throw new IntegrationError('INVALID_ROWS')
      return matrixRows(data.values)
    }
    const url = URL.parse(secret(profile.databaseUrlEnv))
    if (!url || !['postgresql:', 'postgres:'].includes(url.protocol)) throw new IntegrationError('INVALID_CONNECTOR_CONFIG')
    const relation = `${identifier(profile.schema)}.${identifier(profile.view)}`
    const columns = [...new Set(Object.values(mapping))].map(identifier).join(', ')
    const database = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 4000, query_timeout: 8000 })
    try {
      await database.connect()
      await database.query('BEGIN READ ONLY')
      await database.query("SET LOCAL statement_timeout = '5s'")
      const result = await database.query(`SELECT ${columns} FROM ${relation} LIMIT $1`, [maxIntegrationRows + 1])
      return objectRows(result.rows)
    } finally {
      await database.end().catch(() => undefined)
    }
  }
}
