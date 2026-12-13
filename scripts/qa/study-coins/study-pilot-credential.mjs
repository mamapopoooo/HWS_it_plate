import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

// Windows QA only. No HTTP issuance and never compatible with school bearer sessions.
export function createStudyPilotFixture(now, purpose='class-status'){
 if(!['class-status','grade-monthly'].includes(purpose))throw Error('Unknown QA audience');
 const dedicatedKey=randomBytes(32), ttl=120, aud=purpose==='class-status'?'qa-study-pilot-v1':'qa-study-monthly-v1',
  scope=purpose==='class-status'?'study.class-status.read':'study.grade-monthly.read';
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
    (purpose==='class-status'||(Number.isSafeInteger(c.scopeGeneration)&&c.scopeGeneration>0))&&
    Number.isSafeInteger(c.iat)&&Number.isSafeInteger(c.exp)&&c.iat<=t&&c.exp>t&&c.exp-c.iat===ttl?c:null;
  }catch{return null;}
 }
 return {issue,parse,scope};
}
