import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

// Windows QA only. No HTTP issuance and never compatible with school bearer sessions.
export function createStudyPilotFixture(now, purpose='class-status'){
 const audiences={'class-status':['qa-study-pilot-v1','study.class-status.read'],'grade-monthly':['qa-study-monthly-v1','study.grade-monthly.read'],
  'class-perfect':['qa-study-class-perfect-v1','study.class-perfect.read']};
 if(!Object.hasOwn(audiences,purpose))throw Error('Unknown QA audience');
 const dedicatedKey=randomBytes(32), ttl=120, [aud,scope]=audiences[purpose];
 const mac=data=>createHmac('sha256',dedicatedKey).update(data).digest();
 const issue=(sub,grant,generation,scopeGeneration)=>{
  const iat=now();
  const raw=Buffer.from(JSON.stringify({sub,grant,generation,scopeGeneration,aud,scope,iat,exp:iat+ttl})).toString('base64url');
  return ['pilot-qa',raw,mac(raw).toString('base64url')].join('.');
 };
 function parse(header){
  const bits=/^StudyPilot pilot-qa\.([A-Za-z0-9_-]{1,600})\.([A-Za-z0-9_-]{43})$/.exec(header??'');
  if(!bits)return null;
  const got=Buffer.from(bits[2],'base64url'), expected=mac(bits[1]);
  if(got.length!==expected.length||!timingSafeEqual(got,expected))return null;
  try{
   const c=JSON.parse(Buffer.from(bits[1],'base64url').toString('utf8')), t=now();
   return c.aud===aud&&c.scope===scope&&typeof c.sub==='string'&&typeof c.grant==='string'&&
    (purpose!=='grade-monthly'||(Number.isSafeInteger(c.scopeGeneration)&&c.scopeGeneration>0))&&
    Number.isSafeInteger(c.iat)&&Number.isSafeInteger(c.exp)&&c.iat<=t&&c.exp>t&&c.exp-c.iat===ttl?c:null;
  }catch{return null;}
 }
 return {issue,parse,scope};
}
