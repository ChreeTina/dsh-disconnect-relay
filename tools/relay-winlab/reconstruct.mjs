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
const edits=JSON.parse(fs.readFileSync(new URL('./candidate-edits.json',import.meta.url)))
assert.deepEqual(Object.keys(edits).sort(),['client.js','index.mjs','package.json'])
for(const [file,{before,edits:ops}] of Object.entries(edits)){
  const bytes=fs.readFileSync(path.join(dir,file));assert.equal(hash(bytes),before,file+' baseline')
  const lines=bytes.toString('utf8').match(/[^\n]*\n|[^\n]+$/g)
  for(const [i,j,replacement] of [...ops].reverse()){
    assert.ok(Number.isSafeInteger(i)&&Number.isSafeInteger(j)&&i>=0&&i<=j&&j<=lines.length)
    lines.splice(i,j-i,replacement)
  }
  write(file,lines.join(''))
}
for(const [name,want] of Object.entries(hashes)) assert.equal(hash(fs.readFileSync(path.join(dir,name))),want,name)
fs.mkdirSync(out,{recursive:true})
const json=JSON.parse(execFileSync(process.platform==='win32'?'cmd.exe':'npm',process.platform==='win32'?['/d','/c','npm.cmd','pack','--json','--ignore-scripts','--pack-destination',out]:['pack','--json','--ignore-scripts','--pack-destination',out],{cwd:dir,encoding:'utf8'}))[0]
assert.deepEqual(json.files.map(f=>f.path).sort(),Object.keys(hashes).sort(),'unexpected tar contents')
const tgz=path.join(out,json.filename)
console.log('Candidate payload verified:',json.files.length,'files; tgz SHA256:',hash(fs.readFileSync(tgz)))
assert.equal(hash(fs.readFileSync(tgz)),'243011690f7e891a710fe56fbe6db6be3c1df9f3d6b5e4c6e6bbf92239960076','exact corrected build required')
