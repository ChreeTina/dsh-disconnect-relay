"""Byte-by-byte receipt for the package that the isolated Desktop host installed."""
import hashlib, json, os, re, sys, tarfile
from pathlib import Path, PurePosixPath
tar, home, mode = sys.argv[1:]
assert mode in ('solo', 'mixed')
expected=os.environ['RELAY_VERIFIED_SHA']
assert re.fullmatch(r'[0-9a-f]{64}',expected) and hashlib.sha256(Path(tar).read_bytes()).hexdigest()==expected
profile=Path(home)/'profiles'/'desktop'
pkg=profile/'node_modules'/'dsh-disconnect-relay'
assert (pkg/'package.json').is_file(), f'Active Desktop profile is missing Relay ({profile.name})'
deps=json.loads((profile/'package.json').read_text(encoding='utf-8-sig')).get('dependencies',{})
if mode=='solo':
    assert sorted(x for x in deps if not x.startswith('@deepseek-ai/'))==['dsh-disconnect-relay'], 'unexpected third-party solo dependency'
n=0
with tarfile.open(tar) as tf:
    for entry in tf.getmembers():
        assert entry.isfile(), 'unexpected non-file packed entry'
        p=PurePosixPath(entry.name)
        assert not p.is_absolute() and p.parts[0]=='package' and '..' not in p.parts
        want=tf.extractfile(entry).read()
        got=pkg.joinpath(*p.parts[1:]).read_bytes()
        assert got==want, f'Installed file differs: {p}'
        n+=1
assert n==14,n
assert json.loads((pkg/'package.json').read_text(encoding='utf8'))['version']=='0.3.13-rc.3'
assert re.search(r"""const\s+relayVersion\s*=\s*['"]0\.3\.13-rc\.3['"]""",(pkg/'client.js').read_text(encoding='utf8'))
print(json.dumps(dict(installedFilesMatched=n, localDiagnosticVersion='0.3.13-rc.3', sourcePackageSha256=expected, mode=mode)))
