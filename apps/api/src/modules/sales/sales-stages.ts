export const defaultStages = [
  { key: 'QUALIFY', name: 'Đánh giá', kind: 'OPEN', probability: 20, position: 10 },
  { key: 'PROPOSAL', name: 'Đề xuất', kind: 'OPEN', probability: 50, position: 20 },
  { key: 'NEGOTIATION', name: 'Đàm phán', kind: 'OPEN', probability: 75, position: 30 },
  { key: 'WON', name: 'Đã thắng', kind: 'WON', probability: 100, position: 1000 },
  { key: 'LOST', name: 'Đã mất', kind: 'LOST', probability: 0, position: 1010 },
] as const
