import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'

assert.equal(process.platform,'win32')
const {chromium}=createRequire(join(process.env.MOJING_PLAYWRIGHT_ROOT,'package.json'))('playwright-core')
const root=new URL('../../',import.meta.url)
const checkChiru=!process.argv.includes('--references')
const pets=JSON.parse(readFileSync(new URL('docs/seeds/pets.json',root),'utf8')).pets
const spec=[['luwu','守卫'],['zheng','输出'],['yingzhao','速攻'],['chiru','治疗']]
const browser=await chromium.launch({channel:'msedge'})
try{
 const page=await browser.newPage()
 const external=[]
 await page.route('**/*',r=>{external.push(r.request().url());return r.abort()})
 for(const [key,role] of spec){
  const id='pet_'+key, asset='public/pets/'+key+'/form1.webp'
  const target='/pet-garden/pets/'+key+'/form1.webp'
  const pet=pets.find(p=>p.id===id)
  assert.equal(pet.tier,1);assert.equal(pet.role,role)
  const file=new URL(asset,root)
  if(key==='chiru'&&!existsSync(file)&&!checkChiru){
   assert.equal(pet.formImages?.['1'],undefined)
   console.log(id+' BLOCKED: no form1 WebP, no seed URL; this is not an asset pass')
   continue
  }
  assert.ok(existsSync(file),id+' form1 asset missing: not approved')
  assert.equal(pet.formImages?.['1'],target)
  const bytes=readFileSync(file)
  assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP')
  const report=await page.evaluate(async src=>{
   const img=new Image();img.src=src;await img.decode()
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height
   const ctx=c.getContext('2d');ctx.drawImage(img,0,0)
   const data=ctx.getImageData(0,0,c.width,c.height).data
   let minX=c.width,minY=c.height,maxX=-1,maxY=-1,clear=0,soft=0,painted=0,outer=0
   for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
    const alpha=data[4*(y*c.width+x)+3]
    if(!alpha)clear++
    if(alpha>0&&alpha<128)soft++
    if((x===0||y===0||x===c.width-1||y===c.height-1)&&alpha>0)outer++
    if(alpha>=128){painted++;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)}
   }
   return {size:[c.width,c.height],bounds:[minX,minY,maxX,maxY],
    margins:[minX,minY,c.width-1-maxX,c.height-1-maxY],clear,soft,painted,outer}
  },'data:image/webp;base64,'+bytes.toString('base64'))
  assert.ok(report.painted>0&&report.clear>0&&report.soft>0)
  if(key==='chiru'){
   assert.deepEqual(report.size,[576,576])
   assert.equal(report.outer,0,'no nontransparent pixels on canvas edge')
   assert.ok(report.margins.every(px=>px>=18),'foreground alpha≥128 needs 18px breathing room each side')
  }
  console.log(id+' '+JSON.stringify(report))
 }
 assert.deepEqual(external,[])
}finally{await browser.close()}
