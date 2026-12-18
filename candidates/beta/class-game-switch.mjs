// Candidate only. Obtain context from session middleware; never use a client-supplied subject or scope.
const id=v=>typeof v==='string'&&v.length>0&&v.length<=128&&v.trim()===v
const closed=()=>({status:403,body:{code:'MOJING_CLASS_CLOSED'}})
export function openClassGameSwitch(db,{enabled=false,readTeacherControl,readStudentScope,scopeByRelease=false}={}){
 if(enabled!==true)return {set:()=>closed(),admit:()=>closed()}
 if(typeof readTeacherControl!=='function'||typeof readStudentScope!=='function')throw Error('Trusted class providers required')
 const scoped=scopeByRelease===true
 const table=scoped?'mojing_class_release_gate':'mojing_class_gate'
 const releaseColumn=scoped?'release_generation INTEGER NOT NULL CHECK(release_generation>0),':''
 const keys=scoped?'campus,term,class,release_generation':'campus,term,class'
 const placeholders=scoped?'?,?,?,?,?':'?,?,?,?'
 const valid=s=>s&&[s.campusId,s.termId,s.classId].every(id)&&
  (!scoped||(Number.isSafeInteger(s.releaseGeneration)&&s.releaseGeneration>0))
 const key=s=>scoped?[s.campusId,s.termId,s.classId,s.releaseGeneration]:[s.campusId,s.termId,s.classId]
 db.exec(`CREATE TABLE IF NOT EXISTS ${table} (campus TEXT NOT NULL,term TEXT NOT NULL,class TEXT NOT NULL,${releaseColumn}allow INTEGER NOT NULL CHECK(allow IN(0,1)),PRIMARY KEY(${keys})) STRICT`)
 const get=db.prepare(`SELECT allow FROM ${table} WHERE campus=? AND term=? AND class=?${scoped?' AND release_generation=?':''}`)
 const put=db.prepare(`INSERT INTO ${table} VALUES (${placeholders}) ON CONFLICT(${keys}) DO UPDATE SET allow=excluded.allow`)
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
