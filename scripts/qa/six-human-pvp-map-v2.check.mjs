import assert from 'node:assert/strict'
import {mkdtempSync,realpathSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename,dirname,join} from 'node:path'
import Sqlite from 'better-sqlite3'
import {openMatchedHumanPvp} from './six-human-match-host.mjs'
import {createFriendlyInvites} from './six-friendly-invites.mjs'
import {createHumanPvpArenaViews,projectHumanArenaFrame} from './six-human-pvp-arena.mjs'
import {chooseHumanPvpMap,humanPvpMapCatalog,HUMAN_PVP_MAP_V1,HUMAN_PVP_MAP_V2,HUMAN_PVP_FRIENDLY_SEASON} from './six-human-pvp-map.mjs'
assert.equal(process.platform,'win32')
process.env.NODE_ENV='development'
const pool=humanPvpMapCatalog(HUMAN_PVP_MAP_V2)
assert.deepEqual(pool.slice(0,3),humanPvpMapCatalog())
assert.equal(pool[3].asset,'kunlun-seal-wind-pass.webp')
assert(createHumanPvpArenaViews().board.includes('[data-scene="kunlun-seal-wind-pass"]'))
const parent=realpathSync(tmpdir()), folder=mkdtempSync(join(parent,'mojing-pvp-v2-'))
const filename=join(folder,'admissions.sqlite')
const team=account=>[0,1,2].map(x=>account+x)
const lookup=(account,ids)=>({
 season:'qa-season',band:'SILVER',ruleVersion:'qa-rules',rank:1000,
 pets:ids.map(id=>({id,template:id,profileVersion:'one',hp:25,speed:50,skills:['hit']})),
})
const ranked=db=>openMatchedHumanPvp({enabled:true,db,lookup,directory:folder})
const invites=db=>createFriendlyInvites(db,{enabled:true,lookupTarget:()=> 'friendB'})
const check=(host,person)=>projectHumanArenaFrame(host.snapshot(person).value,host.arenaSelection(person)).scene
let db=new Sqlite(filename), host
try{
 host=ranked(db)
 host.join('rankA',{teamPetIds:team('rankA')})
 const first=host.join('rankB',{teamPetIds:team('rankB')})
 assert.equal(first.status,'matched')
 assert.equal(host.arenaSelection('rankA').mapVersion,HUMAN_PVP_MAP_V2)
 const expected=chooseHumanPvpMap({battleId:first.battleId,season:'qa-season',mapVersion:HUMAN_PVP_MAP_V2}).id
 assert.equal(check(host,'rankA'),expected);assert.equal(check(host,'rankB'),expected)
 const friend=invites(db)
 const sent=friend.send('friendA',{recipientCode:'DEMO-FRIEND-22'})
 const accepted=friend.accept('friendB',{inviteId:sent.value.inviteId})
 assert.equal(accepted.status,200)
 assert.equal(friend.mapVersion(accepted.value.battleId),HUMAN_PVP_MAP_V2)
 host.close();host=null;db.close()
 db=new Sqlite(filename);host=ranked(db)
 assert.equal(check(host,'rankA'),expected);assert.equal(check(host,'rankB'),expected)
 const reopened=invites(db), friendId=accepted.value.battleId
 for(const actor of ['friendA','friendB'])assert.equal(reopened.mapVersion(reopened.latestAdmission(actor).battle),HUMAN_PVP_MAP_V2)
 const saved=JSON.parse(db.prepare('SELECT room FROM six_human_admission WHERE battle=?').pluck().get(first.battleId))
 delete saved.mapVersion
 db.prepare('UPDATE six_human_admission SET room=? WHERE battle=?').run(JSON.stringify(saved),first.battleId)
 db.prepare('DELETE FROM friendly_map_versions WHERE battle=?').run(friendId)
 const old=chooseHumanPvpMap({battleId:first.battleId,season:'qa-season',mapVersion:HUMAN_PVP_MAP_V1}).id
 assert.equal(check(host,'rankA'),old);assert.equal(check(host,'rankB'),old)
 assert.equal(reopened.mapVersion(friendId),undefined)
 assert.equal(chooseHumanPvpMap({battleId:friendId,season:HUMAN_PVP_FRIENDLY_SEASON}),chooseHumanPvpMap({battleId:friendId,season:HUMAN_PVP_FRIENDLY_SEASON,mapVersion:HUMAN_PVP_MAP_V1}))
 console.log('PASS V2 ranked admission both sides and restart; V2 friendly both stored admissions; missing versions use V1; fourth WebP embedded')
}finally{
 host?.close();db.close()
 const resolved=realpathSync(folder)
 assert.equal(dirname(resolved),parent);assert.match(basename(resolved),/^mojing-pvp-v2-/)
 rmSync(resolved,{recursive:true,force:true})
}
