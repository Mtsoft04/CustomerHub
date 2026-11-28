import { daysAgo } from '../customers/customer-segments.js'

export function healthScore(input: {
  now: Date; lastInteraction: Date | null; openTasks: number; overdue: number; hasOwner: boolean; hasContact: boolean
}) {
  if (!input.lastInteraction && !input.openTasks) {
    return { score: null, level: 'INSUFFICIENT_DATA' as const, factors: [] }
  }
  const recent = input.lastInteraction?.getTime() ?? -Infinity
  const factors = [
    { key: 'recency', points: recent >= daysAgo(input.now, 30).getTime() ? 40 : recent >= daysAgo(input.now, 90).getTime() ? 20 : 0, maximum: 40 },
    { key: 'overdue', points: Math.max(0, 30 - input.overdue * 10), maximum: 30 },
    { key: 'owner', points: input.hasOwner ? 15 : 0, maximum: 15 },
    { key: 'contact', points: input.hasContact ? 15 : 0, maximum: 15 },
  ]
  const score = factors.reduce((total, factor) => total + factor.points, 0)
  return { score, level: score >= 75 ? 'HEALTHY' as const : score >= 50 ? 'WATCH' as const : 'AT_RISK' as const, factors }
}
