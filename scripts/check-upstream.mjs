import { readFile } from 'node:fs/promises'
const p=JSON.parse(await readFile(new URL('../package.json',import.meta.url)))
const allowed=p.engines.dsh.split(' || ')
const response=await fetch('https://registry.npmjs.org/-/package/@deepseek-ai%2fdsh/dist-tags',
  {signal:AbortSignal.timeout(15_000)})
if(!response.ok) throw Error('Cannot read upstream tags: '+response.status)
const tags=await response.json()
let outdated=false
for(const key of ['latest','next','alpha']) {
  if(!tags[key])continue
  if(!allowed.includes(tags[key])) {
    outdated=true
    console.error('DSH '+key+' '+tags[key]+' needs compatibility tests before admitting it.')
  }
}
if(outdated)process.exitCode=1
