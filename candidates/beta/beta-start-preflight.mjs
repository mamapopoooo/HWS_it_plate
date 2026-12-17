// Candidate only. Deployment options and adapters must never be sourced from HTTP requests.
// This revision accepts local QA loopback only. It is not a remote authentication or TLS adapter.
const id=x=>typeof x==='string'&&x.length>0&&x.length<=128&&x.trim()===x
const deny=code=>({ready:false,code})
export function preflightRestoredClassBeta({enabled=false,campusId,termId,classId,directory,bind}={},adapters={}){
 if(enabled!==true)return deny('BETA_DISABLED')
 if(![campusId,termId,classId,directory].every(id))return deny('BETA_SCOPE_REQUIRED')
 if(bind!=='127.0.0.1')return deny('BETA_TRANSPORT_REQUIRED')
 if(typeof adapters.readTrustedScope!=='function'||typeof adapters.verifyRestore!=='function')return deny('BETA_PROVIDER_REQUIRED')
 const expected=Object.freeze({campusId,termId,classId,bind})
 try{
  const proof=adapters.readTrustedScope(expected)
  if(proof?.approved!==true||proof.transport!=='local-qa-loopback'||proof.bind!==bind||
     proof.campusId!==campusId||proof.termId!==termId||proof.classId!==classId)return deny('BETA_SCOPE_DENIED')
 }catch{return deny('BETA_SCOPE_DENIED')}
 try{
  const verified=adapters.verifyRestore(directory)
  if(!Number.isSafeInteger(verified)||verified<1)return deny('BETA_RESTORE_REQUIRED')
 }catch{return deny('BETA_RESTORE_REQUIRED')}
 return {ready:true,scope:expected,directory}
}
export function startRestoredClassBeta(config,adapters){
 if(typeof adapters?.start!=='function')return deny('BETA_START_REQUIRED')
 const result=preflightRestoredClassBeta(config,adapters)
 return result.ready?{...result,host:adapters.start(result)}:result
}
