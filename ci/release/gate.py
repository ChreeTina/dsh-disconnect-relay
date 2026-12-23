import hashlib,itertools,json,pathlib,sys
from collections import Counter
p=pathlib.Path(sys.argv[1]); assert hashlib.sha256(p.read_bytes()).hexdigest()=='d7a16636bce77fc72d94bdb93679aba9e599fe92fa8428dc46bd8f5005b92d50'
web=json.loads(p.read_text()); assert web['sourceCommit']=='64f33d7c16840640bf2706eb216c74b982e23275' and web['artifactID']==17670335972 and web['workflowRun']==51350678063 and web['packSHA256']=='a1ec582f1c7e4ac454fb866aca87482606e3ebe1d6e833164899017f6fba1ac2'
hosts=[*[f'0.2.2-rc.{i}' for i in range(1,6)],*[f'0.2.3-alpha.{i}' for i in range(2,5)],'0.3.0-alpha.1',*[f'0.3.0-rc.{i}' for i in range(1,5)]]
cases=list(itertools.product(hosts, ['solo','mixed']))
rows=sum(web['cases'].values(),[]); assert Counter((r['host'],r['mode']) for r in rows)==Counter(cases)
for r in rows:
 assert r['passed'] and r['installed']=='verified' and r['A1_B0_before_confirmation'] and r['A1_B1_after_confirmation_with_template']
 assert r['community']==0 if r['mode']=='solo' else r['community']>=8 and r['active_inventory_proven']
hist,formal,retest=(json.load(open(f))['jobs'] for f in sys.argv[2:])
assert len(hist)==12 and len(formal)==14 and len(retest)==1
label='Native 0.2.3-alpha.2 (mixed)'
original=[j for j in hist if j['id']==158646832035]
assert len(original)==1 and original[0]['name']==label and original[0]['status']=='completed' and original[0]['conclusion']=='failure'
assert retest[0]['id']==158665824526 and retest[0]['name']==label
jobs=[j for j in hist if j['id']!=158646832035]+formal+retest
assert Counter(j['name'] for j in jobs)==Counter(f'Native {h} ({m})' for h,m in cases)
assert all(j['status']=='completed' and j['conclusion']=='success' for j in jobs)
print('Web: 26/26; Windows Desktop: 26/26')
