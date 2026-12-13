import assert from 'node:assert/strict'
import {test} from 'node:test'
import {startPractice} from './six-dev-lock.mjs'
import {randomUUID} from 'node:crypto'
test('authenticated localhost practice locks and finishes once',async t=>{
 assert.throws(()=>startPractice(),/disabled/)
 const tokens=new Map(['demo-a','demo-b','outsider'].map(id=>[id,randomUUID()]))
 const opts={enabled:true,accounts:['demo-a','demo-b'],lookupAccount:auth=>[...tokens].find(([,v])=>auth==='Bearer '+v)?.[0]}
 const old=process.env.NODE_ENV
 process.env.NODE_ENV='production'
 try {assert.throws(()=>startPractice(opts),/disabled/)} finally {
   if(old===undefined)delete process.env.NODE_ENV
   else process.env.NODE_ENV=old
 }
 const server=await startPractice(opts)
 t.after(()=>new Promise(done=>server.close(done)))
 const call=async(path,msg,user='demo-a')=>{
   const res=await fetch('http://127.0.0.1:'+server.address().port+path,{method:msg?'POST':'GET',headers:{Authorization:'Bearer '+(user==='guest'?'guest':tokens.get(user))},body:msg&&JSON.stringify(msg)})
   return [res.status,await res.json()]
 }
 assert.equal((await call('/start',{},'guest'))[0],401)
 assert.equal((await call('/start',{},'outsider'))[0],403)
 const [status,opening]=await call('/start',{})
 assert.equal(status,200);assert.equal(opening.participants.length,6)
 assert.deepEqual((await call('/start',{}))[1],opening)
 let s=opening,final
 while(!s.outcome && s.turn<=12){
 const alive=side=>s.state.pets.filter(p=>p.side===side&&p.hp)
 const msg={battleId:s.battleId,id:'r'+s.turn,turn:s.turn,actions:alive('player').map(p=>({actor:p.id,move:'hit',target:alive('enemy')[0].id}))}
 if(s.turn===1){
 for(const bad of [{...msg,outcome:'player'},{...msg,actions:[]},{...msg,actions:[{...msg.actions[0],actor:'enemy0'}]},{...msg,actions:msg.actions.map(a=>({...a,target:'player0'}))}])assert.equal((await call('/lock',bad))[0],400)
 assert.equal((await call('/lock',msg,'demo-b'))[0],404)
 assert.deepEqual((await call('/snapshot'))[1],opening)
 }
 const pair=await Promise.all([call('/lock',msg),call('/lock',msg)])
 assert.equal(pair[0][0],200);assert.deepEqual(pair[0],pair[1])
 assert.equal((await call('/lock',{...msg,actions:[]}))[0],409)
 final=msg;s=(await call('/snapshot'))[1]
 }
 assert(s.outcome);assert.deepEqual(s.participants,opening.participants)
 assert.equal((await call('/lock',final))[0],200)
 assert.deepEqual((await call('/snapshot'))[1],s)
 assert.equal((await call('/lock',{...final,id:'new'}))[0],409)
 console.log(JSON.stringify({turn:s.turn,outcome:s.outcome,seq:s.seq,hp:s.state.pets.map(p=>p.hp)}))
})
