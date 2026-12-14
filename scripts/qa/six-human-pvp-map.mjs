import { createHash } from 'node:crypto'

// HUMAN_PVP_QA_ONLY. This is not admission or a public route.
// Inputs must come from the stored, server-created room admission.
export const HUMAN_PVP_MAP_V1='human-pvp-qa-maps-v1'
export const HUMAN_PVP_FRIENDLY_SEASON='qa-friendly-unranked-v1'

// Keep v1 order, IDs and asset bindings fixed. Add a new version for new rooms, not new v1 entries.
const catalogV1=Object.freeze([
 Object.freeze({id:'kunlun-court',label:'昆仑石坪',asset:'kunlun-gate.webp'}),
 Object.freeze({id:'zhange-stonefield',label:'章莪石场',asset:'zhange-battle.webp'}),
 Object.freeze({id:'guanshan-terrace',label:'观山塔台',asset:'tower-battle.webp'}),
])
export const HUMAN_PVP_MAP_V2='human-pvp-qa-maps-v2'
const catalogV2=Object.freeze([...catalogV1,Object.freeze({
 id:'kunlun-seal-wind-pass',label:'昆仑护印风口',asset:'kunlun-seal-wind-pass.webp',
})])
export const HUMAN_PVP_MAP_V3='human-pvp-qa-maps-v3'
const catalogV3=Object.freeze([...catalogV2,Object.freeze({
 id:'guanshan-mid-cloister',label:'观山中层回廊',asset:'guanshan-mid-cloister.webp',
})])
const catalogs=new Map([[HUMAN_PVP_MAP_V1,catalogV1],[HUMAN_PVP_MAP_V2,catalogV2],[HUMAN_PVP_MAP_V3,catalogV3]])
const uuidV4=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const seasonKey=x=>typeof x==='string'&&x.length>0&&x.length<=128&&x.trim()===x&&!/[\x00-\x1f\x7f]/.test(x)

export function humanPvpMapCatalog(version=HUMAN_PVP_MAP_V1){
 const catalog=catalogs.get(version)
 if(!catalog)throw Error('Unsupported PvP QA arena catalog')
 return catalog
}

// Pass the admission's fixed season, never the mutable current season. Friendlies use the
// explicit server-side friendly namespace because their stored admissions have no Rank season.
export function chooseHumanPvpMap({battleId,season,mapVersion=HUMAN_PVP_MAP_V1}={}){
 if(typeof battleId!=='string'||!uuidV4.test(battleId)||!seasonKey(season))throw Error('Server-owned PvP QA admission required')
 const catalog=humanPvpMapCatalog(mapVersion)
 const key=JSON.stringify([mapVersion,battleId,season])
 const pick=createHash('sha256').update(key).digest().readUInt32BE(0)%catalog.length
 return catalog[pick]
}
