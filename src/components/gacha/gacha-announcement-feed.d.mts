export type AnnouncementEntry = {
  presentationId: string
  tier: 'four' | 'yinYang'
  nickname: string
  pet: string
}
export function parseAnnouncementFeed(payload: unknown): AnnouncementEntry[]
export function readAnnouncementFeed(options: {
  enabled?: boolean
  request?: (url: string, init: RequestInit) => Promise<Response>
  signal?: AbortSignal
}): Promise<AnnouncementEntry[]>
