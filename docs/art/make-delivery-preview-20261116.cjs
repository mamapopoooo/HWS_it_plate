const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const sharp=require(process.env.GPT_ART_SHARP_MODULE||'sharp');
const {preflight,publish,resolveFile}=require('./delivery-io-20261129.cjs');
async function generatePreview(dir,root){
 const rows=JSON.parse(fs.readFileSync(path.join(dir,'measurements.json'),'utf8')),images=[];
 // 批前验证全部输入，缺一张也不先覆盖旧证据。
 for(const r of rows){
  if(!/^[a-z_]+$/.test(r.id))throw Error('非法素材ID');
  const image=fs.readFileSync(resolveFile(dir,'64px/'+r.id+'.png'));
  const [m,actual]=await Promise.all([sharp(image).metadata(),sharp(resolveFile(root,r.path)).metadata()]);
  if(Math.max(m.width,m.height)!==64||actual.width!==r.width||actual.height!==r.height)throw Error('预览输入规格不一致：'+r.id);
  images.push({image,m});
 }
 const tiles=[];
 for(const {image,m} of images)for(const bg of ['#f5f6f4','#202927'])tiles.push(await sharp({create:{width:100,height:100,channels:3,background:bg}}).composite([{input:image,left:Math.floor((100-m.width)/2),top:Math.floor((100-m.height)/2)}]).png().toBuffer());
 await sharp({create:{width:400,height:500,channels:3,background:'#d5dad5'}}).composite(tiles.map((input,i)=>({input,left:i%4*100,top:Math.floor(i/4)*100}))).png().toFile(path.join(dir,'64px-contact-sheet.png'));
 fs.writeFileSync(path.join(dir,'preview.html'),`<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><title>墨境 · 美术交付检查</title><style>body{background:#f5f6f4;color:#202927;font:15px sans-serif;margin:24px}button{padding:8px 18px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:18px;margin-top:20px}article{border:1px solid #85908a;padding:15px}img{display:block;max-width:100%;height:260px;object-fit:contain;margin:auto}.dark{background:#202927;color:#f5f6f4}small{display:block;margin:10px}a{color:inherit}</style><h1>墨境 · 10张美术交付检查</h1><button onclick="document.body.classList.toggle('dark')">切换深浅底</button><p>点击查看原尺寸；下方缩略图为64px。顺序：六灵宠、男女素衣、男女套装。</p><main>${rows.map(r=>`<article><b>${r.id}</b><a href="../../../${r.path}"><img src="../../../${r.path}" alt="${r.id}"></a><small>${r.width}×${r.height} · ${r.bytes} bytes</small><img src="64px/${r.id}.png" style="width:auto;height:auto;max-width:64px;max-height:64px" alt="64px ${r.id}"></article>`).join('')}</main></html>`);
}
if(require.main===module)(async()=>{
 const root=path.resolve(__dirname,'../..'),relative='docs/art/delivery-20261116/';
 const lock=require('./delivery-20261116/inputs.lock.json');
 const outputs=lock.outputs.filter(x=>[relative+'64px-contact-sheet.png',relative+'preview.html'].includes(x.path));
 const inputs=lock.outputs.filter(x=>!outputs.includes(x)),verify=process.argv.includes('--verify-only');
 preflight(root,inputs,outputs,{replace:process.argv.includes('--replace-owned'),verify});
 const stage=fs.mkdtempSync(path.join(os.tmpdir(),'mojing-art-preview-'));
 try{
  const dir=path.join(stage,relative);fs.mkdirSync(path.join(dir,'64px'),{recursive:true});
  fs.copyFileSync(path.join(root,relative,'measurements.json'),path.join(dir,'measurements.json'));
  for(const input of inputs.filter(x=>x.path.startsWith(relative+'64px/')))fs.copyFileSync(path.join(root,input.path),path.join(stage,input.path));
  await generatePreview(dir,root);publish(root,stage,outputs,{verify});
  console.log(verify?'预览隔离复跑通过，工作区未写入':'预览完整替换');
 }finally{
  if(path.dirname(stage)!==os.tmpdir()||!path.basename(stage).startsWith('mojing-art-preview-'))throw Error('异常暂存目录');
  fs.rmSync(stage,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1});
module.exports={generatePreview};
