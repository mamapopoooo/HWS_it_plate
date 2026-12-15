import { randomBytes, randomUUID } from 'node:crypto'
import Sqlite from 'better-sqlite3'
import { resolveSixRound as resolve } from '../../shared/six/round.mjs'
import { tieCommitment, tieFirstForTurn } from '../../shared/six/ties.mjs'

const sides=['player','enemy']
const json = JSON.stringify
const live = (state,side) => state.pets.filter(p=>p.side===side&&p.hp>0)
const blank = () => ({revision:0,locked:false,actions:[]})
const fresh = () => Object.fromEntries(sides.map(side=>[side,blank()]))
const keys = (value,list) => value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).sort().join()===list

function planError(state,side,actions) {
 if(!Array.isArray(actions)||actions.length>3)return 'INVALID_PLAN'
 const actors=new Set()
 let cost=0
 for(const action of actions){
  if(!keys(action,'actor,move,target')||actors.has(action.actor))return 'INVALID_PLAN'
  const actor=live(state,side).find(p=>p.id===action.actor)
  const rule=resolve.moveRule(action.move)
  if(!actor||!rule||!actor.skills.includes(action.move))return 'INVALID_ACTOR_OR_MOVE'
  const target=state.pets.find(p=>p.id===action.target&&p.hp>0)
  if(rule.mode==='all'?action.target!==null:!target||(target.side===side)!==(rule.mode==='ally'))return 'INVALID_TARGET'
  actors.add(action.actor)
  cost+=rule.cost
 }
 return cost>state.energy[side]?'ENERGY_INSUFFICIENT':null
}

// Authoritative storage and rounds. Starter state comes from a trusted host.
export function openAuthoritativePvpRoom({enabled=false,accounts=[],roomId,state:admitted,filename,turnMs=30000,serverOpponent=null,fallbackState,onTerminal=null,requireLockedOnTimeout=false}={}){
 if(enabled!==true)throw Error('human PvP room disabled')
 if(onTerminal!==null&&typeof onTerminal!=='function')throw Error('Invalid room terminal callback')
 if(serverOpponent&&(!admitted||serverOpponent.kind!=='ranked-ai'||typeof serverOpponent.key!=='string'||!serverOpponent.key||typeof serverOpponent.plan!=='function'))
  throw Error('Invalid QA opponent')
 const humans=serverOpponent?1:2
 if(!Array.isArray(accounts)||accounts.length!==humans||new Set(accounts).size!==humans||accounts.some(a=>typeof a!=='string'||!a)||typeof filename!=='string'||
    !Number.isSafeInteger(turnMs)||turnMs<100||turnMs>60000||
    (roomId!==undefined&&(typeof roomId!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(roomId))))throw Error('Invalid QA binding')
 const db=new Sqlite(filename)
 db.exec(`CREATE TABLE IF NOT EXISTS room(slot INTEGER PRIMARY KEY CHECK(slot=1),payload TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS round_commits(battle TEXT NOT NULL,turn INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(battle,turn));`)
 const read=db.prepare('SELECT payload FROM room WHERE slot=1').pluck()
 const write=db.prepare('INSERT INTO room VALUES(1,?) ON CONFLICT(slot) DO UPDATE SET payload=excluded.payload')
 const committed=db.prepare('INSERT INTO round_commits VALUES(?,?,?)')
 const readRoom=()=>JSON.parse(read.get())
 const opponentKind=serverOpponent?.kind??null, opponentKey=serverOpponent?.key??null
 const nextOptions=state=>{
  const choices=fresh()
  if(serverOpponent){
   const opening=structuredClone(state)
   for(const p of opening.pets){Object.freeze(p.skills);Object.freeze(p)}
   Object.freeze(opening.pets);Object.freeze(opening.energy);Object.freeze(opening)
   const actions=serverOpponent.plan(opening)
   if(planError(state,'enemy',actions)||actions.length!==live(state,'enemy').length)
    throw Error('Invalid ranked AI plan')
   choices.enemy={revision:1,locked:true,actions:structuredClone(actions)}
  }
  return choices
 }

 const initialize=db.transaction(()=>{
 const prior=read.get()
 if(prior){
  const restored=JSON.parse(prior)
  if(json(restored.accounts)!==json(accounts)||(roomId!==undefined&&roomId!==restored.id)||
     (restored.opponentKind??null)!==opponentKind||(restored.opponentKey??null)!==opponentKey){
   throw Error('QA room identity does not match')
  }
 }
 if(!prior){
  let state
  if(admitted){
   state={
    pets:admitted.pets?.map(({id,side,hp,max,shield,speed,skills})=>({id,side,hp,max,shield,speed,skills})),
    energy:Object.fromEntries(sides.map(side=>[side,admitted.energy?.[side]])),
   }
   if(!state.pets?.every(p=>p.hp>0&&Array.isArray(p.skills)&&p.skills.length&&p.skills.every(a=>resolve.moveRule(a)))||
      !resolve(state,[],{skippedActors:state.pets.map(p=>p.id)}).ok){throw Error('Invalid admitted QA state')}
  }else{
   if(typeof fallbackState!=='function')throw Error('Trusted starter state required')
    state=fallbackState()
  }
  const seed=randomBytes(32).toString('hex')
  write.run(json({id:roomId??randomUUID(),accounts,state,turnMs,turn:1,deadline:Date.now()+turnMs,outcome:null,seq:0,seed,
   options:nextOptions(state),receipts:{},last:null,...(serverOpponent?{opponentKind,opponentKey}:{})}))
 }

 })
 try{initialize.immediate()}catch(error){db.close();throw error}

 function advance(room,now,reason){
  // A friendly draft is not a submitted order until its owner confirms it.
  const actions=sides.flatMap(side=>{
   const option=room.options[side]
   return reason==='timeout'&&requireLockedOnTimeout&&!option.locked?[]:option.actions
  })
  const chosen=new Set(actions.map(a=>a.actor))
  const skipped=room.state.pets.filter(p=>p.hp>0&&!chosen.has(p.id)).map(p=>p.id)
  if(reason==='confirmed'&&skipped.length)throw Error('incomplete manual confirmation')
  const tieFirst=tieFirstForTurn(room.seed,room.turn)
  const result=resolve(room.state,actions,{tieFirst,...(reason==='timeout'?{skippedActors:skipped}:{})})
  if(!result.ok)throw Error(result.code)
  room.state=result.state
  const totals=sides.map(side=>live(room.state,side).reduce((sum,p)=>sum+p.hp,0))
  const last={turn:room.turn,seq:++room.seq,reason,skipped,events:result.events}
  if(totals.includes(0)||room.turn===12){
   room.outcome=totals[0]===totals[1]?'draw':sides[totals[0]>totals[1]?0:1]
   last.outcome=room.outcome
   room.deadline=null
  }else{
   room.turn++
   room.deadline=now+room.turnMs
   for(const side of sides)room.state.energy[side]=Math.min(100,room.state.energy[side]+20)
   for(const p of room.state.pets)p.shield=0
   room.options=nextOptions(room.state)
  }
  room.last=last
  committed.run(room.id,last.turn,json(last))
 }

 const run=db.transaction((side,command,msg)=>{
  const room=readRoom()
  const now=Date.now() // authoritative server time, read inside the serialized transaction
  if(!room.outcome && now>=room.deadline){advance(room,now,'timeout');write.run(json(room))}
  const reply=(status,value)=>({status,value,deadline:room.deadline})
  if(command==='timer')return reply(200,{})
  const option=room.options[side], opponent=sides.find(s=>s!==side)
  if(command==='snapshot'){
   return reply(200,{battleId:room.id,side,turn:room.turn,seq:room.seq,deadline:room.deadline,serverNow:now,
    state:room.state,outcome:room.outcome,last:room.last,turnMs:room.turnMs,
    ...(room.opponentKind?{opponentKind:room.opponentKind,settlement:'disabled',rewardEnabled:false}:{}),
    own:{revision:option.revision,locked:option.locked,actions:option.actions},opponentLocked:room.options[opponent].locked,
    tie:{commitment:tieCommitment(room.seed),...(room.outcome?{seed:room.seed}:{})}})
  }
  if(msg?.battleId!==room.id)return reply(404,{code:'ROOM_NOT_FOUND'})
  if(command==='confirm'){
   if(!keys(msg,'battleId,requestId,revision,turn')||
      typeof msg.requestId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(msg.requestId)||
      !Number.isSafeInteger(msg.revision)||msg.revision<0||!Number.isSafeInteger(msg.turn))return reply(400,{code:'INVALID_CONFIRM'})
   const receiptKey=json([side,msg.requestId])
   const signature=json([msg.turn,msg.revision])
   const old=room.receipts[receiptKey]
   if(old)return old.signature===signature?reply(200,old.value):reply(409,{code:'CONFLICTING_RETRY'})
   if(room.outcome||msg.turn!==room.turn)return reply(409,{code:'TURN_CLOSED'})
   if(option.locked)return reply(409,{code:'ALREADY_LOCKED'})
   if(msg.revision!==option.revision)return reply(409,{code:'DRAFT_CHANGED'})
   if(option.actions.length!==live(room.state,side).length)return reply(400,{code:'INCOMPLETE_PLAN'})
   option.locked=true
   if(sides.every(s=>room.options[s].locked))advance(room,now,'confirmed')
   const value={battleId:room.id,turn:msg.turn,locked:true,seq:room.seq}
   room.receipts[receiptKey]={signature,value}
   write.run(json(room))
   return reply(200,value)
  }
  if(!keys(msg,'actions,battleId,revision,turn')||!Number.isSafeInteger(msg.revision)||msg.revision<0||
      !Number.isSafeInteger(msg.turn))return reply(400,{code:'INVALID_DRAFT'})
  if(room.outcome||msg.turn!==room.turn)return reply(409,{code:'TURN_CLOSED'})
  if(option.locked)return reply(409,{code:'ALREADY_LOCKED'})
  if(msg.revision!==option.revision)return reply(409,{code:'DRAFT_CHANGED'})
  const error=planError(room.state,side,msg.actions)
  if(error)return reply(400,{code:error})
  option.actions=msg.actions
  option.revision++
  write.run(json(room))
  return reply(200,{revision:option.revision})
 })

 let timer,closed=false,terminalNotified=false
 function schedule(deadline){
  clearTimeout(timer)
  if(closed)return
  if(deadline===null){
   if(onTerminal&&!terminalNotified){
    terminalNotified=true
    // schedule() runs after SQLite returns, including when reopening a terminal room.
    queueMicrotask(()=>{if(!closed)onTerminal()})
   }
   return
  }
  timer=setTimeout(()=>{
   try{
    const tick=run.immediate(null,'timer')
    schedule(tick.deadline)
   }catch(error){
    if(error.code==='SQLITE_BUSY')schedule(Math.max(deadline,Date.now()+50))
    else console.error('Human PvP QA timer could not commit:',error.message)
   }
  },Math.max(0,deadline-Date.now()))
  timer.unref()
 }
 function command(account,type,msg){
  const side=sides[accounts.indexOf(account)]
  if(type!=='timer'&&!side)return {status:401,value:{code:'LOGIN_REQUIRED'}}
  const result=run.immediate(side,type,msg)
  schedule(result.deadline)
  return {status:result.status,value:result.value}
 }
 schedule(readRoom().deadline)
 return {
  snapshot:account=>command(account,'snapshot'),
  draft:(account,msg)=>command(account,'draft',msg),
  confirm:(account,msg)=>command(account,'confirm',msg),
  tick:()=>command(null,'timer'),
  close:()=>{if(!closed){closed=true;clearTimeout(timer);db.close()}},
 }
}
