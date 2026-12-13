import {readFileSync} from 'node:fs'

// Only the loopback server-owned QA page receives this pre-paint guard.
export function loadSixDevPreview() {
 const html=readFileSync(new URL('../../docs/previews/mojing-six-tactics-v8.html',import.meta.url),'utf8')
 const timeline='<ol class="timeline" id="timeline"'
 if(!html.includes(timeline))throw Error('Missing practice timeline')
 return html.replace(timeline,timeline+' hidden inert aria-hidden="true" style="display:none"')
}
