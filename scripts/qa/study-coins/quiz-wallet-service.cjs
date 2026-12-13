"use strict";
const {applyWallet}=require("./dual-wallet-core.cjs");

function periodAt(instant){
 // Server-owned clock; explicit Asia/Shanghai calendar with ISO-week cap.
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(instant));
 const partsByType=Object.fromEntries(parts.map(p=>[p.type,p.value]));
 const day=[partsByType.year,partsByType.month,partsByType.day].join("-");
 const d=new Date(day+"T00:00:00Z");
 if(!Number.isFinite(d.getTime()))throw new Error("Invalid server instant");
 const dow=d.getUTCDay()||7;d.setUTCDate(d.getUTCDate()+4-dow);const year=d.getUTCFullYear();
 const week=Math.ceil((((d-Date.UTC(year,0,1))/86400000)+1)/7);
 return {day,week:year+"-W"+String(week).padStart(2,"0")};
}
function transact(db,input,instant){
 if(!input||Object.keys(input).some(k=>!["account","kind","eventId"].includes(k)))throw new Error("Untrusted currency, amount or period");
 const {day,week}=periodAt(instant);
 db.exec("BEGIN IMMEDIATE");
 try{
   const receipt=applyWallet(db,{...input,period:input.kind==="redeem"?week:day});
   if(!receipt.ok){db.exec("ROLLBACK");return receipt;}
   db.exec("COMMIT");return receipt;
 }catch(e){db.exec("ROLLBACK");throw e;}
}
function claimQuiz(db,account,input,instant,loadVerifiedAttempt){
 if(!input||typeof input.attemptId!=="string"||!/^[A-Za-z0-9_.:-]{1,80}$/.test(input.attemptId)||Object.keys(input).length!==1)throw new Error("Only trusted attempt reference is accepted");
 const a=loadVerifiedAttempt(account,input.attemptId);
 if(!a||a.account!==account||a.attemptId!==input.attemptId||a.settlement!=="verified"||a.snapshotVerified!==true||a.eligibleToday!==true||a.questionCount!==5||
    !Number.isSafeInteger(a.correctCount)||a.correctCount<3||a.correctCount>5||
    !Number.isSafeInteger(a.attemptNumber)||a.attemptNumber<1||a.attemptNumber>10){
  return {ok:false,code:"QUIZ_NOT_ELIGIBLE"};
 }
 let qDay;try{qDay=periodAt(a.settledAt).day;}catch{return {ok:false,code:"QUIZ_NOT_ELIGIBLE"};}
 if(!Number.isSafeInteger(a.settledAt)||a.settledAt>new Date(instant).getTime()||
    a.attemptStartDay!==qDay||qDay!==periodAt(instant).day)return {ok:false,code:"QUIZ_NOT_ELIGIBLE"};
 return transact(db,{account,kind:"daily",eventId:a.attemptId},instant);
}
module.exports={periodAt,transact,claimQuiz};
