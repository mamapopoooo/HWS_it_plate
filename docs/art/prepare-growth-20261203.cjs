// 只生成本批独立候选，不写正式资源路径。保留源图与原始 alpha 轮廓。
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const sharp=require(process.env.GPT_ART_SHARP_MODULE||'C:/Users/15902/.codex/tmp/gpt-art-processing/node_modules/sharp');
const iq=require(process.env.GPT_ART_IMAGE_Q_MODULE||'C:/Users/15902/.codex/tmp/gpt-art-processing/node_modules/image-q');
const root=path.resolve(__dirname,'../..'),dest=path.join(root,'public/art-review/growth-fixed-20261203-r4');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
(async()=>{const verify=process.argv.includes('--verify-only');assert.equal(fs.existsSync(dest),verify,'新交付拒绝覆盖；复跑须有既有候选');const prepared=[];
for(const dir of ['gpt2-age-20261127','gpt2-age-batch-20261127','growth-masters-20261203']){
const folder=path.join(root,'public/art-review',dir);if(!fs.existsSync(folder))continue;
for(const name of fs.readdirSync(folder).filter(n=>n.endsWith('.png')&&!n.startsWith('compare'))){
if(dir!=='growth-masters-20261203'&&fs.existsSync(path.join(root,'public/art-review/growth-masters-20261203',name)))continue;
const source=path.join(folder,name),input=fs.readFileSync(source);let {data,info}=await sharp(input).ensureAlpha().raw().toBuffer({resolveWithObject:true});
let max=0;for(let i=3;i<data.length;i+=4)max=Math.max(max,data[i]);assert(max>0);
// 生成器把背景光晕写入低alpha，先去晕，缩放再生成抗锯齿；不在RGB上擦白。
for(let i=0;i<data.length;i+=4){data[i+3]=data[i+3]<128?0:255;if(!data[i+3])data.fill(0,i,i+4)}
const crop=await sharp(data,{raw:{width:info.width,height:info.height,channels:4}}).trim({background:'#00000000',threshold:0}).resize(900,737,{fit:'inside'}).png().toBuffer(),m=await sharp(crop).metadata();
const raw=await sharp({create:{width:1024,height:1024,channels:4,background:'#00000000'}}).composite([{input:crop,left:Math.round((1024-m.width)/2),top:942-m.height}]).raw().toBuffer();
for(let i=0;i<raw.length;i+=4){const a=raw[i+3];raw[i+3]=a<8?0:a>247?255:Math.min(240,Math.round(a/16)*16);if(!raw[i+3])raw.fill(0,i,i+4)}
let result,colors;for(colors of [128,96,64,48,32]){const pts=iq.utils.PointContainer.fromUint8Array(raw,1024,1024),palette=iq.buildPaletteSync([pts],{colors,paletteQuantization:'wuquant'}),mapped=Buffer.from(iq.applyPaletteSync(pts,palette,{imageQuantization:'nearest'}).toUint8Array());for(let i=0;i<mapped.length;i+=4){mapped[i+3]=raw[i+3];if(!mapped[i+3])mapped.fill(0,i,i+4)}result=await sharp(mapped,{raw:{width:1024,height:1024,channels:4}}).png({palette:false,compressionLevel:9,adaptiveFiltering:false}).toBuffer();if(result.length<250000)break}
assert(result.length<250000,`${name}: 达标需少于32色，拒绝继续降色`);assert.equal(result[25],6);const s=await sharp(result).stats();assert.equal(s.channels[3].min,0);assert.equal(s.channels[3].max,255);
const decoded=await sharp(result).raw().toBuffer(),rgb=new Set();let border=0;for(let y=0;y<1024;y++)for(let x=0;x<1024;x++){const i=(y*1024+x)*4;if(decoded[i+3]){rgb.add(decoded[i]*65536+decoded[i+1]*256+decoded[i+2]);if(x===0||x===1023||y===0||y===1023)border++}}assert(rgb.size>=32,`${name}: 实际前景不足32色`);assert.equal(border,0,`${name}: 触边`);
const [species,form]=name.replace('.png','').split('-');
assert(!prepared.some(p=>p.name===name),'同名输入');prepared.push({name,result,record:{file:name,species,form,stage:form==='form1'?'infant':form==='form3'||species==='huan'||!['kui','baize','diting','fuzhu','tulou'].includes(species)?'adult':'youth',sourceVersion:dir==='growth-masters-20261203'?'imagegen-20261203':'7457bc10c4e0c881895b835e09aa7d3c354ca137',source:path.relative(root,source).replaceAll('\\','/'),sourceSha256:hash(input),sha256:hash(result),width:1024,height:1024,bytes:result.length,paletteTarget:colors,foregroundRGBColors:rgb.size,nonTransparentBorderPixels:border,pngColorType:6,alpha:[0,255],change:'remove low-alpha generated glow; normalize stage scale; preserve master anatomy; palette compression',status:'candidate-pending-independent-review'}});console.log(name,result.length,colors);
}}
// 所有输入完成解码、压缩和校验后才写新的候选目录；出错不会覆盖既有图片。
const json=JSON.stringify(prepared.map(p=>p.record),null,2)+'\n';if(verify){for(const p of prepared)assert.equal(hash(fs.readFileSync(path.join(dest,p.name))),hash(p.result),p.name+' 复跑不一致');assert.equal(fs.readFileSync(path.join(dest,'manifest.json'),'utf8').replaceAll('\r\n','\n'),json);console.log('复跑逐字节一致；未写入文件')}else{fs.mkdirSync(dest);for(const p of prepared)fs.writeFileSync(path.join(dest,p.name),p.result,{flag:'wx'});fs.writeFileSync(path.join(dest,'manifest.json'),json,{flag:'wx'})}
})().catch(e=>{console.error(e);process.exitCode=1});
