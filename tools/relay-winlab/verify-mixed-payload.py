"""Verify all nine exact, downloaded community tarballs against the active profile's installed files."""
import hashlib,json,sys,tarfile
from pathlib import Path,PurePosixPath
archives,home=map(Path,sys.argv[1:3])
rows=json.loads((Path(__file__).parent/'mixed-lock.json').read_text(encoding='utf8'))[sys.argv[3]]
assert len(rows)==9 and len({p['name'] for p in rows})==9
profile=home/'profiles'/'desktop'; deps=json.loads((profile/'package.json').read_text(encoding='utf-8-sig')).get('dependencies',{})
assert {x for x in deps if not x.startswith('@deepseek-ai/')}=={'dsh-disconnect-relay',*(p['name'] for p in rows)}
for row in rows:
 name,v,digest=row['name'],row['version'],row['sha256']
 archive=archives/f'{name}-{v}.tgz'
 assert hashlib.sha256(archive.read_bytes()).hexdigest()==digest,name
 installed=home/'profiles'/'desktop'/'node_modules'/name
 manifest=json.loads((installed/'package.json').read_text(encoding='utf8'))
 assert manifest['name']==name and manifest['version']==v,name
 files=0
 with tarfile.open(archive) as tf:
  for item in tf.getmembers():
   if not item.isfile():continue
   path=PurePosixPath(item.name)
   assert len(path.parts)>1 and path.parts[0]=='package' and not path.is_absolute() and '..' not in path.parts
   assert installed.joinpath(*path.parts[1:]).read_bytes()==tf.extractfile(item).read(),f'{name}: {path}'
   files+=1
 assert files>0
 print(json.dumps({'name':name,'version':v,'filesMatched':files,'sha256':digest}))
print('All nine pinned community payloads match')
