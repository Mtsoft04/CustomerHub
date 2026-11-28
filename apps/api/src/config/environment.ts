const localHosts = new Set(['127.0.0.1', 'localhost', '::1'])

const developmentOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
]

export function readDatabaseUrl(value: unknown): URL {
  if (typeof value !== 'string') {
    throw new Error('DATABASE_URL must be a PostgreSQL connection URL.')
  }

  const databaseUrl = URL.parse(value)
  if (
    !databaseUrl ||
    !['postgresql:', 'postgres:'].includes(databaseUrl.protocol) ||
    !databaseUrl.hostname ||
    !databaseUrl.username ||
    databaseUrl.pathname.length < 2
  ) {
    throw new Error('DATABASE_URL must specify a PostgreSQL host, user and database.')
  }

  return databaseUrl
}

export function validateEnvironment(env: Record<string, unknown>) {
  const mode = env.NODE_ENV ?? 'development'
  if (mode !== 'development' && mode !== 'test' && mode !== 'production') {
    throw new Error('NODE_ENV must be development, test or production.')
  }

  const host = String(env.API_HOST ?? '127.0.0.1').trim()
  if (!host || (mode !== 'production' && !localHosts.has(host))) {
    throw new Error('API_HOST must be a loopback address in development and test.')
  }

  const port = Number(env.API_PORT ?? 3000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('API_PORT must be an integer from 1 to 65535.')
  }

  const origins = [
    ...new Set(
      env.CORS_ORIGINS === undefined
        ? mode === 'production' ? [] : developmentOrigins
        : String(env.CORS_ORIGINS).split(',').map((origin) => origin.trim()).filter(Boolean),
    ),
  ]

  for (const origin of origins) {
    const url = URL.parse(origin)
    if (
      !url ||
      !['http:', 'https:'].includes(url.protocol) ||
      url.origin !== origin ||
      (mode === 'production' && url.protocol !== 'https:') ||
      (mode !== 'production' && !localHosts.has(url.hostname) && url.hostname !== '[::1]')
    ) {
      throw new Error('CORS_ORIGINS must contain exact HTTPS origins in production or loopback origins in development and test.')
    }
  }

  const optionalString = (key: string) => typeof env[key] === 'string' ? env[key].trim() : undefined
  const proxy = optionalString('TRUST_PRIVATE_PROXY')
  if (proxy && proxy !== '0' && (proxy !== '1' || mode !== 'production')) {
    throw new Error('TRUST_PRIVATE_PROXY may be enabled only for a private production proxy.')
  }
  return {
    NODE_ENV: mode,
    API_HOST: host,
    API_PORT: port,
    CORS_ORIGINS: origins,
    TRUST_PRIVATE_PROXY: proxy === '1',
    DATABASE_URL: readDatabaseUrl(env.DATABASE_URL).href,
    CUSTOMERHUB_RESEND_API_KEY: optionalString('CUSTOMERHUB_RESEND_API_KEY'),
    CUSTOMERHUB_NOTIFICATION_FROM: optionalString('CUSTOMERHUB_NOTIFICATION_FROM'),
    CUSTOMERHUB_PUBLIC_ORIGIN: optionalString('CUSTOMERHUB_PUBLIC_ORIGIN'),
    CUSTOMERHUB_OPENAI_API_KEY: optionalString('CUSTOMERHUB_OPENAI_API_KEY'),
    CUSTOMERHUB_OPENAI_MODEL: optionalString('CUSTOMERHUB_OPENAI_MODEL'),
  }
}

export type Environment = ReturnType<typeof validateEnvironment>
