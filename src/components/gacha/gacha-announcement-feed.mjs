const route='/api/v3/gacha/announcements'
const keys=['nickname','petLabel','presentationId','tier']
const allowed=new Set(['four','yinYang'])
export function parseAnnouncementFeed(payload) {
  if (!payload || !Array.isArray(payload.entries)) return []
  return payload.entries.slice(0,12).flatMap(item=>{
    if(!item||Object.keys(item).sort().join()!==keys.join()
      ||typeof item.presentationId!=='string'||!(/^[A-Za-z0-9_-]{16,64}$/).test(item.presentationId)
      ||!allowed.has(item.tier)||typeof item.petLabel!=='string'||!item.petLabel.trim()
      ||(item.nickname!==null&&typeof item.nickname!=='string'))return []
    return [{presentationId:item.presentationId,tier:item.tier,nickname:item.nickname?.trim()||'匿名',pet:item.petLabel.trim()}]
  })
}
export async function readAnnouncementFeed({enabled=false,request,signal}={}) {
  if(enabled!==true||typeof request!=='function'||signal?.aborted)return []
  try {
    const response=await request(route,{method:'GET',cache:'no-store',signal})
    return response.ok&&!signal?.aborted?parseAnnouncementFeed(await response.json()):[]
  } catch { return [] }
}
