"""Repackage only DSH's two host-version declarations in a verified public release."""
import json, pathlib, sys, tarfile, gzip, hashlib, io
src,out,host=pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2]),sys.argv[3]
assert host in ('0.2.2-rc.1','0.2.2-rc.2','0.2.2-rc.3','0.2.2-rc.4','0.2.3-alpha.2','0.2.3-alpha.3')
sha=lambda b:hashlib.sha256(b).hexdigest()
assert sha(src.read_bytes())=='eb60707d823f1da4ed6ec1fef50ecde5f1729f56db55225f6fa9d1e62bf6c1ce'
out.parent.mkdir(exist_ok=True)
with tarfile.open(src) as ar,out.open('wb') as raw,gzip.GzipFile(filename='',fileobj=raw,mode='wb',mtime=0) as gz,tarfile.open(fileobj=gz,mode='w') as dst:
 for m in ar:
  if not m.isfile(): dst.addfile(m);continue
  b=ar.extractfile(m).read()
  if m.name=='package/package.json':
   obj=json.loads(b);assert obj['version']=='0.3.10';obj['engines']['dsh']=obj['peerDependencies']['@deepseek-ai/dsh']=host
   b=(json.dumps(obj,ensure_ascii=False,indent=2)+'\n').encode();m.size=len(b)
  dst.addfile(m,io.BytesIO(b))
# Some Python builds link a different zlib: the tar members, their order, bytes,
# modes AND header metadata must match Sol's independently produced artifact.
with gzip.open(out,'rb') as g: tarsha=sha(g.read())
pin=json.loads((pathlib.Path(__file__).parent/'derived-lock.json').read_text())[host]
assert tarsha==pin['uncompressedTarSHA256'], 'Experimental tar payload differs from frozen reference'
print('Historical package payload verified:',host,'tar SHA256',tarsha,'gzip SHA256',sha(out.read_bytes()))
(out.parent/'verified-sha.txt').write_text(sha(out.read_bytes()))
