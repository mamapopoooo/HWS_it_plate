import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
// Metadata-only reference implementation; does not open image files, authenticate, render or deploy.
const directions=['down','up','right','left'],phases=[0,1,2,3],scales=[80,168];
const profiles={'neck.short.v1':{channel:'neck',size:[428,640],max:[76,58]},'head.temple-right-pin.v1':{channel:'head',size:[428,640],max:[45,36]},'rear.projected-center.v1':{channel:'rear',size:[854,640],max:[854,640]},'rear.projected-pair.v1':{channel:'rear',size:[854,640],max:[854,640],pair:true}};
const need=(x,m)=>{if(!x)throw new Error(m)},eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),point=a=>Array.isArray(a)&&a.length===2&&a.every(Number.isSafeInteger),rect=a=>Array.isArray(a)&&a.length===4&&a.every(Number.isSafeInteger)&&a[0]>=0&&a[1]>=0&&a[2]>a[0]&&a[3]>a[1],id=s=>typeof s==='string'&&/^[a-zA-Z0-9_.-]+$/.test(s),path=s=>typeof s==='string'&&/^[A-Za-z0-9_./-]+$/.test(s)&&s.split('/').every(p=>p!==''&&p!=='.'&&p!=='..'),sha=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s),inside=(a,size)=>point(a)&&a[0]>=0&&a[1]>=0&&a[0]<size[0]&&a[1]<size[1],bounded=(b,size)=>rect(b)&&b[2]<=size[0]&&b[3]<=size[1],anchor=(a,p)=>p.pair?Array.isArray(a)&&a.length===2&&a.every(x=>inside(x,p.size)):inside(a,p.size);
const schemaVersion='wardrobe-rig-r1-r5-metadata';
function asset(a,size,example){need(a&&path(a.ref)&&eq(a.size,size)&&a.mode==='RGBA'&&(example?a.sha256===null:sha(a.sha256)),'ASSET_METADATA')}
function evidence(a,example){need(a&&path(a.ref)&&(example?a.kind==='synthetic'&&a.sha256===null:['source-visible-projection','authored-plane-reference','actual-occlusion'].includes(a.kind)&&sha(a.sha256)),'EVIDENCE_METADATA')}
export function validateManifest(c){
 need(c&&c.schemaVersion===schemaVersion&&c.previewOnly===true&&['candidate','synthetic-example'].includes(c.mode)&&Array.isArray(c.models)&&Array.isArray(c.items),'SCOPE');
 const ex=c.mode==='synthetic-example',modelIds=new Set(),itemIds=new Set();
 for(const m of c.models){need(id(m.id)&&id(m.poseRevision)&&!modelIds.has(m.id)&&m.frames?.length===16,'MODEL');modelIds.add(m.id);const keys=new Set(),counts=new Map();
  for(const f of m.frames){const k=f.direction+':'+f.phase;need(directions.includes(f.direction)&&phases.includes(f.phase)&&!keys.has(k)&&typeof f.bodyMirror==='boolean','POSE');keys.add(k);asset(f.body,[428,640],ex);evidence(f.bodySource,ex);
   need(f.slots&&typeof f.slots==='object','SLOT_MAP');for(const [name,a] of Object.entries(f.slots)){const p=profiles[name];need(p&&['visible','occluded'].includes(a.status),'PROFILE');asset(a.mask,p.size,ex);evidence(a.evidence,ex);need(a.status==='occluded'?a.anchor===null&&(ex||a.evidence.kind==='actual-occlusion'):anchor(a.anchor,p),'ANCHOR');counts.set(name,(counts.get(name)||0)+1);}
  }need([...counts.values()].every(n=>n===16),'PARTIAL_PROFILE');
 }
 for(const i of c.items){const p=profiles[i.profile];need(p&&id(i.id)&&!itemIds.has(i.id)&&[1,2,3].includes(i.stage)&&eq(Object.keys(i.directions).sort(),[...directions].sort()),'ITEM');itemIds.add(i.id);const seen=new Set();
  for(const d of directions){const v=i.directions[d];asset(v.art,p.size,ex);evidence(v.source,ex);need(v.mirrored===false&&v.authored===!ex&&v.posePolicy==='direction-static'&&anchor(v.anchor,p)&&bounded(v.alphaBBox,p.size),'ART_CONTRACT');
   need(v.alphaBBox[2]-v.alphaBBox[0]<=p.max[0]&&v.alphaBBox[3]-v.alphaBBox[1]<=p.max[1],'MAX_EXTENT');need(!seen.has(v.art.ref)&& (ex||!seen.has(v.art.sha256)),'REUSED_ANGLE');seen.add(v.art.ref);if(!ex)seen.add(v.art.sha256);
   const f=v.fx;if(i.stage===1)need(f===null,'INITIAL_FX');else if(f){need(p.channel==='rear'&&f.noParticles===true,'FX_POLICY');if(f.type==='pigment'){asset(f.texture,p.size,ex);evidence(f.source,ex);need(f.cap===(i.stage===2?48:105)&&bounded(f.alphaBBox,p.size),'FX_CAP');}else{need(f.type==='floating-near-far'&&f.peak===(i.stage===2?.11:.4)&&f.layers?.length===2&&eq(f.layers.map(l=>l.depth).sort(),['far','near']),'FX_LAYERS');for(const l of f.layers){asset(l.texture,p.size,ex);evidence(l.source,ex);need(bounded(l.placement,p.size)&&bounded(l.alphaBBox,p.size)&&l.alphaBBox[0]>=l.placement[0]&&l.alphaBBox[1]>=l.placement[1]&&l.alphaBBox[2]<=l.placement[2]&&l.alphaBBox[3]<=l.placement[3]&&l.phaseOffset===(l.depth==='near'?1.2:0),'FX_PLACEMENT')}}}
  }
 }return {metadataValidated:true,exampleOnly:ex,assetBytesVerified:false,renderAllowed:false,officialAuthorityVerified:false};
}
const delta=(a,b)=>[a[0]-b[0],a[1]-b[1]],fits=(b,t,s)=>b[0]+t[0]>=0&&b[1]+t[1]>=0&&b[2]+t[0]<=s[0]&&b[3]+t[1]<=s[1];
export function planPreview(c,o){const validation=validateManifest(c);need(directions.includes(o.direction)&&phases.includes(o.phase)&&scales.includes(o.scale)&&Array.isArray(o.items)&&o.items.length>0,'REQUEST');const m=c.models.find(x=>x.id===o.model),f=m?.frames.find(x=>x.direction===o.direction&&x.phase===o.phase);need(f,'UNKNOWN_MODEL_OR_POSE');const channels=new Set(),selected=[];
 for(const iid of o.items){const i=c.items.find(x=>x.id===iid),p=profiles[i?.profile],a=f.slots[i?.profile],v=i?.directions[o.direction];need(i&&p&&a&&v&&!channels.has(p.channel),'UNKNOWN_OR_CONFLICTING_SLOT');channels.add(p.channel);if(a.status==='occluded'){selected.push({id:iid,channel:p.channel,status:'occluded'});continue}
  const t=p.pair?delta(a.anchor[0],v.anchor[0]):delta(a.anchor,v.anchor);need(!p.pair||eq(t,delta(a.anchor[1],v.anchor[1])),'PAIR_GEOMETRY');need(fits(v.alphaBBox,t,p.size),'ART_OVERFLOW');if(v.fx?.type==='pigment')need(fits(v.fx.alphaBBox,t,p.size),'FX_OVERFLOW');if(v.fx?.layers)for(const l of v.fx.layers)need(fits(l.alphaBBox,t,p.size),'FX_OVERFLOW');
  selected.push({id:iid,channel:p.channel,status:'visible',translation:t,depth:p.channel==='rear'?(o.direction==='up'?'rearNear':'rearFar'):p.channel==='neck'?'neckLocal':'headLocal'});
 }return {...validation,selected,layerOrder:['rearFar','body','rearNear','bodyHeadProtect','neckLocal','headLocal','nicknameUI']};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const data=JSON.parse(fs.readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,''));console.log(JSON.stringify(validateManifest(data),null,2));}

