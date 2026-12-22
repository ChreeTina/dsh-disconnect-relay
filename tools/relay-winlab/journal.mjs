import {readdir,readFile,lstat} from 'node:fs/promises'
import {join} from 'node:path'
import {zstdDecompressSync} from 'node:zlib'
export async function journal(msg){
  if(!msg.startsWith('RELAY_'))throw Error('Only generated fixture sessions may be inspected')
  const root=join(process.env.DSH_HOME,'sessions')
  for(const bucket of await readdir(root,{withFileTypes:true}).catch(()=>[])){
    if(!bucket.isDirectory())continue
    for(const d of await readdir(join(root,bucket.name),{withFileTypes:true})){
      if(!d.isDirectory()||!d.name.startsWith('session-'))continue
      const file=join(root,bucket.name,d.name,'session.v4.jsonl.zstd')
      try{
        const st=await lstat(file);if(!st.isFile()||st.size>8e6)continue
        const lines=zstdDecompressSync(await readFile(file),{maxOutputLength:2e7}).toString().trim().split('\n').map(x=>JSON.parse(x))
        if(!lines.some(e=>e.type==='user/message'&&JSON.stringify(e.data?.content||'').includes(msg)))continue
        return lines.filter(e=>['llm/retry','llm/retry-started','turn/start','turn/end'].includes(e.type)).map(e=>({type:e.type,atMs:e.time,delayMs:e.data?.delayMs,reason:['aborted','completed','failed','error','stop'].includes(e.data?.reason?.kind??e.data?.reason)?(e.data?.reason?.kind??e.data?.reason):undefined}))
      }catch{}
    }
  }
  return []
}
