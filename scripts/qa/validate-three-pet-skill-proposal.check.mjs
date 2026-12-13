import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'

const dir = new URL('./',import.meta.url)
const proposal = JSON.parse(readFileSync(new URL('../../docs/mojing-six-three-pet-skill-proposal.json',dir),'utf8').replace(/^\uFEFF/,''))
const source = process.argv[2] ? resolve(process.argv[2]) : new URL('../../',dir)
const read = (path,encoding) => readFileSync(typeof source === 'string' ? resolve(source,path) : new URL(path,source),encoding)
const catalog = JSON.parse(read(proposal.source.catalog,'utf8'))
const modeOf = { hit:'foe',cleave:'all',heal:'ally',ward:'ally' }
const ownGroups = { hit:'single-damage',cleave:'group-damage',heal:'healing',ward:'shielding' }
const signatures = { pet_baihu:'cleave',pet_yangyu:'heal',pet_xuanwu:'ward' }

const keys = (obj,names) => assert.deepEqual(Object.keys(obj).sort(),names.split(' ').sort())
test('严格提案模式，无自行生效路径/无额外字段',()=>{
 keys(proposal,'schemaVersion status baseCommit source standardPolicy actions pets pending')
 assert.equal(proposal.schemaVersion,1)
 assert.equal(proposal.status,'proposal-only')
 assert.equal(proposal.baseCommit,'d272c4d')
 keys(proposal.source,'design catalog rules effects')
 assert.equal(typeof read(proposal.source.design,'utf8'),'string')
})
test('标准斗法明确归一、只用 Rank 匹配、等级与品阶不放大',()=>{
 assert.deepEqual(proposal.standardPolicy,{
   stats:'normalized-template',rank:'matchmaking-only',ownedLevel:'does-not-scale',
   awakening:'does-not-scale',rarityTier:'does-not-scale',settlement:'disabled',
 })
})
test('四种共同动作仅引用已有 resolver 办法和目标，不抄常数',()=>{
 const sourceText=read(proposal.source.rules,'utf8')
 assert.equal(proposal.actions.length,4)
 assert.equal(new Set(proposal.actions.map(a=>a.id)).size,4)
 for(const action of proposal.actions){
   keys(action,'id category target label description fxBinding aiBinding')
   assert.equal(action.category,ownGroups[action.id])
   assert.equal(action.target,modeOf[action.id])
   assert.ok(action.label && action.description)
   assert.match(sourceText,new RegExp('\\b'+action.id+':\\s*\\{\\s*mode:\\s*\\x27'+action.target+'\\x27'))
   assert.equal(Object.values(action).some(v=>typeof v==='number'),false)
 }
})
test('三只真实 seed 宠各有可读的带 Alpha 形态一 PNG，招牌不重复',()=>{
 assert.equal(proposal.pets.length,3)
 assert.equal(new Set(proposal.pets.map(p=>p.id)).size,3)
 for(const p of proposal.pets){
   keys(p,'id asset basic signature secondActive distinction')
   assert.ok(catalog.pets.some(x=>x.id===p.id))
   assert.equal(p.basic,'hit')
   assert.equal(p.signature,signatures[p.id])
   assert.equal(p.secondActive,null)
   assert.ok(p.distinction)
   assert.equal(p.asset,'public/pets/'+p.id.slice(4)+'/form1.png')
   const png=read(p.asset)
   assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
   assert.equal(png.toString('ascii',12,16),'IHDR')
   assert.ok(png.readUInt32BE(16)>=256 && png.readUInt32BE(20)>=256)
   assert.ok([4,6].includes(png[25]) || png.includes(Buffer.from('tRNS')))
   console.log(p.id,png.readUInt32BE(16)+'×'+png.readUInt32BE(20))
 }
})
test('特效和 AI 链接有来源和选择口径，但不宣称已接',()=>{
 const html=read(proposal.source.effects,'utf8')
 const actions=Object.fromEntries(proposal.actions.map(a=>[a.id,a]))
 for(const token of ['heal-light','heal-rise','shield-orb','shield-count','cleave:'])assert.ok(html.includes(token))
 assert.equal(actions.heal.fxBinding,'existing-green-heal-rise')
 assert.equal(actions.heal.aiBinding,'living-injured-ally')
 assert.match(actions.heal.description,/不复活/)
 assert.equal(actions.ward.fxBinding,'existing-gold-honeycomb-and-grey-hp-overlay')
 assert.equal(actions.ward.aiBinding,'living-ally-at-risk')
 assert.equal(actions.cleave.aiBinding,'living-enemy-roster')
 assert.equal(proposal.status,'proposal-only')
 assert.match(proposal.pending.find(p=>p.key==='ai-legal-selection').reason,/正式模板尚未启用/)
 assert.ok(proposal.pending.some(p=>p.key==='ai-legal-selection'))
})
test('明确数值/第二主动/种子角色待策划，不发布原型',()=>{
 for(const p of proposal.pending){keys(p,'key reason'); assert.ok(p.reason)}
 assert.deepEqual(proposal.pending.map(p=>p.key).sort(),[
  'normalized-hp-and-speed','action-values-costs-timing','second-active','ai-legal-selection','seed-role-labels','non-basic-ui-text',
 ].sort())
 assert.equal(catalog.pets.find(p=>p.id==='pet_yangyu')?.role,'输出')
})
