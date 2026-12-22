import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import path from 'node:path'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const [dir,out]=process.argv.slice(2).map(x=>path.resolve(x))
const hash=x=>createHash('sha256').update(x).digest('hex')
const hashes=JSON.parse(fs.readFileSync(new URL('./payload-sha256.json',import.meta.url)))
const read=x=>fs.readFileSync(path.join(dir,x),'utf8')
const write=(x,s)=>fs.writeFileSync(path.join(dir,x),s)
const pkg=JSON.parse(read('package.json'))
assert.equal(pkg.version,'0.3.9')
const old='0.2.2-rc.5 || 0.2.3-alpha.4 || 0.3.0-alpha.1 || 0.3.0-rc.1'
assert.equal(pkg.engines.dsh,old);assert.equal(pkg.peerDependencies['@deepseek-ai/dsh'],old)
pkg.version='0.3.10'
pkg.engines.dsh=pkg.peerDependencies['@deepseek-ai/dsh']=old+' || 0.3.0-rc.4'
write('package.json',JSON.stringify(pkg,null,2)+'\n')
const client=read('client.js')
const from="const relayVersion='0.3.9'"
assert.equal(client.split(from).length,2)
write('client.js',client.replace(from,"const relayVersion='0.3.10'"))
for(const [name,want] of Object.entries(hashes)) assert.equal(hash(fs.readFileSync(path.join(dir,name))),want,name)
fs.mkdirSync(out,{recursive:true})
const json=JSON.parse(execFileSync(process.platform==='win32'?'cmd.exe':'npm',process.platform==='win32'?['/d','/c','npm.cmd','pack','--json','--ignore-scripts','--pack-destination',out]:['pack','--json','--ignore-scripts','--pack-destination',out],{cwd:dir,encoding:'utf8'}))[0]
assert.deepEqual(json.files.map(f=>f.path).sort(),Object.keys(hashes).sort(),'unexpected tar contents')
const tgz=path.join(out,json.filename)
console.log('Candidate payload verified:',json.files.length,'files; tgz SHA256:',hash(fs.readFileSync(tgz)))
