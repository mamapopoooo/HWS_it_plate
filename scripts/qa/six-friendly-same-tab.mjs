// Windows localhost candidate only; normal PvP templates never opt into this coordinator.
const battleId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const roomPaths=new Set(['/pvp/room','/pvp/arena','/pvp/arena-state','/pvp/snapshot','/pvp/draft','/pvp/confirm'])
function replaceOnce(html,from,to){
 if(!html.includes(from)||html.indexOf(from)!==html.lastIndexOf(from))throw Error('Unexpected friendly room template')
 return html.replace(from,()=>to)
}
export const friendlySameTabPage=()=>`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>墨境 · 双人友谊预览</title>
<style>html,body{margin:0;background:#101c17;color:#e8f5e4}iframe{display:block;border:0;width:100%;height:100vh}[hidden]{display:none}</style>
<p id="status" role="status">等待友谊对战</p><main id="room"></main>
<script>
;(() => {
 const host=document.getElementById('room'),status=document.getElementById('status');
 let room=null,busy=false;
 async function sync(){
  if(busy)return;
  busy=true;
  try{
   const response=await fetch('/pvp/binding',{cache:'no-store'});
   if(!response.ok){
    if([401,403,404,409,503].includes(response.status)){
     host.replaceChildren();room=null;status.hidden=false;
    }
    return;
   }
   const {battleId}=await response.json();
   if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(battleId)||room===battleId)return;
   const frame=document.createElement('iframe');
   frame.title='本局友谊对战';frame.allow='autoplay';frame.dataset.battle=battleId;
   frame.src='/pvp/room?battle='+encodeURIComponent(battleId);
   host.replaceChildren(frame);room=battleId;status.hidden=true;
  }catch{}finally{busy=false;}
 }
 void sync();setInterval(sync,450);
})();
</script></html>`
export function boundFriendlyPath(url){
 if(!roomPaths.has(url.pathname))return null
 const ids=url.searchParams.getAll('battle')
 return ids.length===1&&battleId.test(ids[0])?ids[0]:null
}
export function bindFriendlyShell(html,id){
 if(!battleId.test(id))throw Error('Invalid candidate room binding')
 // Each room owns a new context including action/picker memory and any in-flight work.
 html=replaceOnce(html,'src="/pvp/arena"','src="/pvp/arena?battle='+id+'"')
 html=replaceOnce(html,"   if(r.ok)arena.contentWindow.postMessage(await r.json(),'*');",
   "   if(r.ok){const {battleId:frameBattle,...frame}=await r.json();if(frameBattle===boundFriendlyBattle)arena.contentWindow?.postMessage(frame,'*');}")
 return html.replace('<script>',()=>`<script>
const boundFriendlyBattle=${JSON.stringify(id)};
const unboundFriendlyFetch=window.fetch.bind(window);
window.fetch=(input,init)=>{
 if(typeof input==='string'&&['/pvp/arena-state','/pvp/snapshot','/pvp/draft','/pvp/confirm'].includes(input))
  return unboundFriendlyFetch(input+'?battle='+encodeURIComponent(boundFriendlyBattle),{...init,cache:'no-store'});
 return unboundFriendlyFetch(input,init);
};
`)
}
