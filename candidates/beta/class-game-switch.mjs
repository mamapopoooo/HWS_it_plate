// Candidate only. Obtain context from session middleware; never use a client-supplied subject or scope.
const id=v=>typeof v==='string'&&v.length>0&&v.length<=128&&v.trim()===v
const valid=s=>s&&[s.campusId,s.termId,s.classId].every(id)
const key=s=>[s.campusId,s.termId,s.classId]
const closed=()=>({status:403,body:{code:'MOJING_CLASS_CLOSED'}})
export function openClassGameSwitch(db,{enabled=false,readTeacherControl,readStudentScope}={}){
 if(enabled!==true)return {set:()=>closed(),admit:()=>closed()}
 if(typeof readTeacherControl!=='function'||typeof readStudentScope!=='function')throw Error('Trusted class providers required')
 db.exec(`CREATE TABLE IF NOT EXISTS mojing_class_gate (campus TEXT NOT NULL,term TEXT NOT NULL,class TEXT NOT NULL,allow INTEGER NOT NULL CHECK(allow IN(0,1)),PRIMARY KEY(campus,term,class)) STRICT`)
 const get=db.prepare('SELECT allow FROM mojing_class_gate WHERE campus=? AND term=? AND class=?')
 const put=db.prepare('INSERT INTO mojing_class_gate VALUES (?,?,?,?) ON CONFLICT(campus,term,class) DO UPDATE SET allow=excluded.allow')
 const set=db.transaction((ctx,classId,allow)=>{
  if(!id(classId)||typeof allow!=='boolean')return {status:400,body:{code:'INVALID_CONTROL'}}
  // The approval provider must verify staff role, class assignment, term and game-control scope at request time.
  const scope=readTeacherControl(ctx,classId)
  if(!valid(scope)||scope.classId!==classId||scope.allowed!==true)return closed()
  put.run(...key(scope),Number(allow))
  return {status:200,body:{open:allow}}
 })
 const admit=db.transaction((ctx,operation)=>{
  const scope=readStudentScope(ctx)
  if(!valid(scope)||scope.allowed!==true||get.get(...key(scope))?.allow!==1)return closed()
  return operation()
 })
 // Call only around new game work. Already committed/in-progress server settlement stays on its existing authority path.
 // For mutation guards, operation must be synchronous, on this DB, and run inside this same write transaction.
 const status=(ctx,classId)=>{
  const s=readTeacherControl(ctx,classId)
  if(!valid(s)||s.allowed!==true||s.classId!==classId)return closed()
  return {status:200,body:{open:get.get(...key(s))?.allow===1}}
 }
 return {status,set:(...args)=>set.immediate(...args),admit:(...args)=>admit.immediate(...args)}
}
