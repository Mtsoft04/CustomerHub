import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { Link, useMatch } from 'react-router-dom'
import { ApiError, type SessionRequest } from '../session/api'
import { summaryKey, type Summary } from './notification-cache'
import './notifications.css'

export function NotificationLink({ request }: { request: SessionRequest }) {
  const current = useMatch('/notifications')
  const cache = useQueryClient()
  const { data } = useQuery({
    queryKey: summaryKey,
    queryFn: ({ signal }) => request<Summary>('/notifications/summary', { signal }),
    refetchInterval: 30_000,
  })

  useEffect(() => {
    const controller = new AbortController()
    let retry: number | undefined
    async function connect() {
      try {
        const stream = await request<ReadableStream<Uint8Array<ArrayBuffer>> | null>('/notifications/stream',
          { responseType: 'stream', signal: controller.signal })
        if (!stream) return
        const reader = stream.pipeThrough(new TextDecoderStream()).getReader()
        let buffer = ''
        try {
          while (!controller.signal.aborted) {
            const { value, done } = await reader.read()
            if (done) break
            const frames = (buffer + value).split(/\r?\n\r?\n/)
            buffer = frames.pop() ?? ''
            for (const frame of frames) {
              const payload = frame.split(/\r?\n/).find((line) => line.startsWith('data:'))?.slice(5)
              if (!payload) continue
              const update = JSON.parse(payload) as Summary
              if (typeof update.unread !== 'number' || !update.version) continue
              const previous = cache.getQueryData<Summary>(summaryKey)
              cache.setQueryData(summaryKey, update)
              if (JSON.stringify(previous) !== JSON.stringify(update)) {
                void cache.invalidateQueries({ predicate: ({ queryKey }) => typeof queryKey[0] === 'string' && queryKey[0].startsWith('/notifications?') })
              }
            }
          }
        } finally {
          await reader.cancel().catch(() => undefined)
          reader.releaseLock()
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return
      } finally {
        if (!controller.signal.aborted) retry = window.setTimeout(() => void connect(), 3000)
      }
    }
    void connect()
    return () => {
      controller.abort()
      window.clearTimeout(retry)
    }
  }, [cache, request])

  const unread = data?.unread ?? 0
  return <Link className="hub-nav-link notification-link" to="/notifications" aria-current={current ? 'page' : undefined}
    data-active={current ? '' : undefined} aria-label={unread ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'}>
    <Bell aria-hidden="true" size={19} /> Thông báo
    {unread > 0 && <span className="notification-count" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
  </Link>
}
