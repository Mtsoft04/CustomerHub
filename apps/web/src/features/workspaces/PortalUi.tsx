import { useInfiniteQuery } from '@tanstack/react-query'
import { ArrowDown, CircleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { SessionRequest } from '../session/api'

interface Page<T> {
  items: T[]
  nextCursor: string | null
}

export function Loading({ text }: { text: string }) {
  return <p className="hub-loading" role="status">{text}</p>
}

export function Problem({ text, retry }: { text: string; retry?: () => void }) {
  return (
    <div className="hub-problem" role="alert">
      <CircleAlert aria-hidden="true" size={18} />
      <span>{text}</span>
      {retry && <Button variant="outline" onClick={retry}>Thử lại</Button>}
    </div>
  )
}

export function SectionHeading({ title, description }: { title: string; description?: string }) {
  return <header className="hub-section-heading"><h1>{title}</h1>{description && <p>{description}</p>}</header>
}

export function usePage<T, P extends Page<T> = Page<T>>(request: SessionRequest, path: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: [path],
    enabled,
    initialPageParam: '',
    queryFn: ({ pageParam, signal }) =>
      request<P>(pageParam ? `${path}${path.includes('?') ? '&' : '?'}after=${encodeURIComponent(pageParam)}` : path, { signal }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  })
}

export function MoreButton({ pending, onClick }: { pending: boolean; onClick: () => void }) {
  return (
    <Button className="hub-more" variant="outline" disabled={pending} onClick={onClick}>
      {pending ? 'Đang tải…' : 'Tải thêm'} <ArrowDown aria-hidden="true" />
    </Button>
  )
}

