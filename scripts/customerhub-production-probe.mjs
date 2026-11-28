import { stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'

const [kind, target, limit] = process.argv.slice(2)
const threshold = Number(limit ?? (kind === 'backup' ? 24 : 5000))
if (!target || !Number.isFinite(threshold) || threshold <= 0 || !['https', 'backup'].includes(kind)) {
  console.error('Usage: node scripts/customerhub-production-probe.mjs https <https-origin> [max-ms] | backup <snapshot-dir> [max-age-hours]')
  process.exit(2)
}

let result
try {
  if (kind === 'backup') {
    const files = await Promise.all(['database.dump', 'customer-files.tar', 'SHA256SUMS'].map((name) => stat(resolve(target, name))))
    const newestAllowedAge = threshold * 3_600_000
    const age = Date.now() - files[2].mtimeMs
    result = { probe: kind, ok: files.every((file) => file.isFile() && file.size > 0) && age >= 0 && age <= newestAllowedAge,
      ageHours: Number((age / 3_600_000).toFixed(2)) }
  } else {
    const origin = new URL(target)
    if (origin.protocol !== 'https:' || origin.origin !== target) throw new Error('Invalid HTTPS origin')
    const start = performance.now()
    const response = await fetch(new URL('/api/v1/health', origin), { signal: AbortSignal.timeout(threshold), redirect: 'error' })
    const health = response.ok ? await response.json() : null
    const latencyMs = Math.round(performance.now() - start)
    result = { probe: kind, httpStatus: response.status, latencyMs,
      ok: response.ok && health?.database === 'connected' && response.headers.has('strict-transport-security') && latencyMs <= threshold }
  }
} catch {
  // Print only a generic category. Targets can contain topology or local paths.
  result = { probe: kind, ok: false, reason: 'UNREACHABLE_OR_INVALID' }
}
console.log(JSON.stringify(result))
process.exitCode = result.ok ? 0 : 1
