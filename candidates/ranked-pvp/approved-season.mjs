// Server-owned and default-off. The caller supplies the approved season identifier, never request data.
export function createApprovedRankSeason(db, {enabled=false, readApprovedId, clock=Date.now}={}) {
  if(enabled!==true) return () => null
  if(typeof readApprovedId!=='function'||typeof clock!=='function') throw Error('Rank season providers required')
  const active=db.prepare('SELECT id,start_date,end_date FROM seasons WHERE is_active=1 LIMIT 2')
  return () => {
    const pinned=readApprovedId()
    const now=clock()
    if(typeof pinned!=='string'||!pinned||!Number.isSafeInteger(now)||now<0) return null
    const rows=active.all(), row=rows[0]
    if(rows.length!==1||row.id!==pinned) return null
    const {start_date:start,end_date:end}=row
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||now<start||now>=end) return null
    return Object.freeze({id:row.id, approved:true})
  }
}
