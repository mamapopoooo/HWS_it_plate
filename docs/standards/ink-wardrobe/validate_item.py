import pathlib,sys,json,hashlib,struct,re
# Structural preflight; no external packages, does not replace decoded-pixel or Edge acceptance.
P=pathlib.Path
DIRECTIONS=('right','up','down')
PRICES={'head':{'6':5,'7':3},'chest':{'6':10,'7':6},'legs':{'6':10,'7':6},'shoes':{'6':5,'7':3},'hands':{'6':5,'7':3}}
LAYERS={'head':{'headwearFront','headwearBack'},'chest':{'chest','chestBack'},'legs':{'legs'},'shoes':{'shoes'},'hands':{'hands'},'hair':{'hairFront','hairBack'},'earrings':{'earrings'},'makeup':{'makeup'},'handOrnament':{'handOrnament'},'backEffect':{'backEffect'}}
def image_info(data):
 if data[:8]==b'\x89PNG\r\n\x1a\n':
  w,h=struct.unpack('>II',data[16:24]);return w,h,data[25] in (4,6)
 if data[:4]==b'RIFF' and data[8:12]==b'WEBP':
  pos=12
  while pos+8<=len(data):
   n=int.from_bytes(data[pos+4:pos+8],'little'); chunk=data[pos:pos+4]; p=data[pos+8:pos+8+n]
   if chunk==b'VP8X' and n>=10:return 1+int.from_bytes(p[4:7],'little'),1+int.from_bytes(p[7:10],'little'),bool(p[0]&16)
   if chunk==b'VP8L' and n>=5:
    b=int.from_bytes(p[1:5],'little');return 1+(b&16383),1+((b>>14)&16383),bool((b>>28)&1)
   pos+=8+n+n%2
 raise ValueError('unsupported alpha image header')
def validate(m,root):
 errors=[]
 def need(ok,msg):
  if not ok:errors.append(msg)
 def asset(a,label,geom=None):
  try:
   f=a['file']; p=(root/f).resolve()
   assert isinstance(f,str) and f and not P(f).is_absolute() and p.is_relative_to(root) and p.is_file() and p.suffix.lower() in ('.png','.webp')
   b=p.read_bytes();digest=hashlib.sha256(b).hexdigest()
   need(re.fullmatch('[0-9a-f]{64}',a['sha256'] or '') and digest==a['sha256'],label+' SHA')
   need(a['bytes']==len(b),label+' bytes');w,h,alpha=image_info(b)
   if geom:need((w,h)==geom and alpha,label+' dimensions/alpha header')
  except Exception as e:errors.append(label+' missing/unsafe/unsupported: '+str(e))
 need(m.get('schemaVersion')==1,'schema version')
 need(m.get('status')=='approved' and m.get('approved') is True,'not approved')
 need(re.fullmatch('[a-z0-9][a-z0-9_.-]{0,79}',m.get('sku','')) is not None,'sku')
 slot=m.get('slot');need(slot in LAYERS,'slot not supported by standard pose validator')
 need(m.get('kind')=='piece' and m.get('rigVersion')=='student-neutral-v1','kind/rig')
 need(m.get('mirrorPolicy')=='mirrorSafe','left authored not yet supported')
 need(slot in PRICES and m.get('price')==PRICES[slot] or slot not in PRICES and m.get('priceApprovalReceipt'), 'price unapproved')
 need(all(m.get('artSource',{}).get(k) for k in ('license','sourceFile','reviewedBy')),'source/approval incomplete')
 asset(m.get('preview',{}),'preview')
 models=m.get('models',[]);variants=m.get('variants',[]);need(bool(models) and len(set(models))==len(models) and set(models)<= {'m','f'},'models')
 need(sorted(v.get('model') for v in variants)==sorted(models),'variants must match models')
 for v in variants:
  layers=v.get('layers',[]); names=[l.get('layer') for l in layers];need(bool(names) and len(names)==len(set(names)) and set(names)<=LAYERS.get(slot,set()),'layer mapping')
  for l in layers:
   poses=l.get('poses',{});need(set(poses)=={f'{a}-{d}' for a in ('idle','walk') for d in DIRECTIONS},'six assets, 15 poses required')
   for name,a in poses.items():
    if name.startswith('idle-'):geo=(427,640);anchor=[213.5,589];frames=1;cw=427
    else:geo=(856,320);anchor=[107,294];frames=4;cw=214
    asset(a,name,geo);need((a.get('width'),a.get('height'))==geo and a.get('anchor')==anchor and a.get('frames')==frames,name+' geometry metadata')
    boxes=a.get('bboxes',[]);need(len(boxes)==frames and all(isinstance(b,list) and len(b)==4 and all(isinstance(x,int) for x in b) and 0<=b[0]<b[2]<=cw and 0<=b[1]<b[3]<=geo[1] for b in boxes),name+' per-cell bbox')
    need(a.get('landmarkReview')=='approved',name+' landmark review')
 return errors
if __name__=='__main__':
 path=P(sys.argv[1]).resolve(); root=path.parent
 try:errors=validate(json.loads(path.read_text(encoding='utf-8-sig')),root)
 except Exception as e:errors=['invalid manifest: '+str(e)]
 print(json.dumps({'result':'BLOCKED' if errors else 'STRUCTURAL_PASS_VISUAL_AND_EDGE_REQUIRED','errors':errors},ensure_ascii=True,indent=2))
 sys.exit(bool(errors))
