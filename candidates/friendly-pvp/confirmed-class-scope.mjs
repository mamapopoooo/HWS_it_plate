const id=x=>typeof x==='string'&&x.length>0&&x.length<=128&&x.trim()===x

// Reuse the existing school confirmation. This reader neither creates the schema nor confirms a class.
// The approved-term provider supplies school policy; confirmation does not imply an active student account.
export function openConfirmedFriendlyClassScope(db,{readApprovedTerm,clock=Date.now}={}){
 if(typeof readApprovedTerm!=='function'||typeof clock!=='function')throw Error('Approved term provider required')
 const hasTable=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='school_confirmed_classes'").get()
 if(!hasTable)return ()=>null
 const confirmed=db.prepare(`
 SELECT 1 FROM school_confirmed_classes confirmation JOIN classes c ON c.id=confirmation.class_id
 WHERE c.id=? AND confirmation.withdrawn_at IS NULL AND confirmation.confirmed_at BETWEEN ? AND ?
 `)
 return classId=>{
  if(!id(classId))return null
  const term=readApprovedTerm()
  const now=clock()
  if(term?.approved!==true||![term.campusId,term.termId].every(id)||
   ![term.start,term.end,now].every(Number.isSafeInteger)||term.start>now||now>=term.end||
   !Array.isArray(term.classIds)||!term.classIds.includes(classId))return null
  if(!confirmed.get(classId,term.start,now))return null
  return {allowed:true,campusId:term.campusId,termId:term.termId}
 }
}
