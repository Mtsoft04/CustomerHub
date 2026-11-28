import { useQueryClient } from '@tanstack/react-query'

export const summaryKey = ['/notifications/summary'] as const
export type Summary = { unread: number; version: { createdAt: string | null; readAt: string | null } }

export function useRefreshInbox() {
  const cache = useQueryClient()
  return () => cache.invalidateQueries({ predicate: ({ queryKey }) => typeof queryKey[0] === 'string'
    && (queryKey[0].startsWith('/notifications?') || queryKey[0] === summaryKey[0] || queryKey[0] === '/notifications/detail') })
}

