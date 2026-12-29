# refresh.py <old data.json> <facts from scripts/dashboard.sh> <sessions.json> <extra.json> <out>
# Brings the page's data up to the facts' time: the old data is kept, what is new is added.
# Run by main.py, which derives sessions.json: {id: {running, open, doing, updated, usd?, tokens?, context?, start, name,
# stream, ask}}. A source that fails keeps what the data had and prints `SOFT <page source> <why>`. extra.json: names, waitingWords, waitingExtra, summary {writtenAt, by, items}.
import json,re,sys,subprocess,collections,datetime as D
from zoneinfo import ZoneInfo
old,facts,sess,extra,out=[json.load(open(p)) for p in sys.argv[1:5]]+[sys.argv[5]]
Z=ZoneInfo(old['zone']); ts=lambda s:int(D.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp())
day=lambda t:D.datetime.fromtimestamp(t,Z).strftime('%Y-%m-%d')
gh=lambda p:json.loads(subprocess.run(['gh','api',p],check=True,capture_output=True,text=True).stdout)
R='repos/'+facts['project']['repository']; now=ts(facts['at']); d=dict(old,at=now)
for k in('waiting','line','working','live','ahead','dev'): d[k]=facts[k]
for w in d['waiting'] or []: w['question']=extra['waitingWords'].get(str(w['number']),w['question'])
d['waiting']=(d['waiting'] or [])+extra['waitingExtra']
d['line']=[dict(l,next=l['next'][:240]) for l in d['line'] or []]; d['working']=[dict(w,next=w['next'][:300]) for w in d['working'] or []]
# finished work: only what the old data lacks
have={(x['number'],x['at']) for x in old['done']}; numbers={x['number'] for x in old['done']}
def kind(t):
    if t.startswith('improve:'): return 'chore'
    for n in re.findall(r'#(\d+)',t):
        try: l={x['name'] for x in gh(f'{R}/issues/{n}')['labels']}
        except subprocess.CalledProcessError as e:
            if not re.search(r'HTTP 4(04|10)\b',e.stderr): raise   # a fault must not write a wrong kind
            continue
        if l&{'type:feature','type:design','type:content'}: return 'new'
        if l&{'type:bug','bug'}: return 'fix'
        if l&{'type:chore','type:research'}: return 'chore'
    return 'none'
new=[]
for g in facts['done']:
    for p in g['pulls']:
        if p['number'] not in numbers and ts(p['merged_at'])>(old['done'][0]['at'] if old['done'] else 0):
            t=ts(p['merged_at']); new.append(dict(number=p['number'],title=re.sub(r'\s*\(#.*?\)\s*$','',p['title']),at=t,day=day(t),kind=kind(p['title'])))
d['done']=sorted(new+old['done'],key=lambda x:-x['at'])
by={x['day']:collections.Counter({k:v for k,v in x.items() if k!='day'}) for x in old['doneByDay']}
for x in new: by.setdefault(x['day'],collections.Counter())[x['kind']]+=1
d['doneByDay']=[dict(day=k,**v) for k,v in sorted(by.items())]
# agents' runs, from the pulse reports sent since
runs={(r['stream'],r['role'],r['start']):r for r in old['runs']}; latest={}
unread=set()
running={c[k] for c in [*old['chats'],*sess.values()] if c.get('running') for k in('stream','ask') if isinstance(c.get(k),int)}
for n in sorted(running|{w['number'] for w in d['working']}):
  try:
    acts=gh(f'{R}/activity?ref=refs/heads/claude/pulse-{n}&per_page=100')
    for a in sorted(acts,key=lambda a:a['timestamp']):
        if ts(a['timestamp'])<old['at']-600 or not a['after'].strip('0'): continue
        f=gh(f"{R}/contents/pulse.json?ref={a['after']}")
        import base64; s=json.loads(base64.b64decode(f['content'])); latest[n]=s
        for g in s.get('agents') or []:
            k=(n,g['type'],g['start']); r=runs.get(k) or runs.setdefault(k,dict(stream=n,role=g['type'],start=g['start'],end=g['start'],piece=None,seg=[],running=False,pieceTitle=None))
            if g.get('piece'): r['piece']=g['piece']
            if s['at']<=r['end']: continue
            st='waiting' if s['at']-g['last']>300 else 'working'; f0=r['end']; r['end']=s['at']
            if r['seg'] and r['seg'][-1][2]==st: r['seg'][-1][1]=s['at']
            else: r['seg'].append([f0,s['at'],st])
  except (subprocess.CalledProcessError,ValueError,KeyError,TypeError) as e:
    unread.add(n); print('SOFT agents a pulse could not be read:',type(e).__name__)
# a report can name an issue the agent's branch merely mentions
for r in runs.values():
    if r['running'] or r['end']>old['at']: r['piece']=extra.get('pieceFix',{}).get(str(r['piece']),r['piece'])
titles={p['number']:p['title'] for w in d['working'] for p in w['pieces']}
for k,r in runs.items():
    l=latest.get(k[0])
    if k[0] not in unread: r['running']=bool(l and now-l['at']<900 and any((a['type'],a['start'])==k[1:] for a in l.get('agents') or []))
    r['pieceTitle']=r.get('pieceTitle') or titles.get(r['piece'])
d['runs']=sorted((r for r in runs.values() if r['end']>r['start']),key=lambda r:r['start'])
# chats: the given ones replaced or added. readings: [[time, total cost then]], one per refresh that read
# its usage; the rise between two is spread between them, what came before the first from its start.
C={c['id']:c for c in old['chats']}
for i,s in sess.items():
    c=C.setdefault(i,dict(id=i,url='https://claude.ai/code/'+i)); was=[c.get('end'),c.get('usd')]
    c.update({k:v for k,v in s.items() if k!='updated'})
    c['end']=now if s['running'] else ts(s['updated'])
    if s.get('usd') is not None:
        reads=c.get('readings') or ([was] if None not in was else []); p=[c['end'],s['usd']]   # data from before readings has its own total
        # one per time, and of a flat run only its two ends
        if reads and (reads[-1][0]>=p[0] or len(reads)>1 and reads[-1][1]==reads[-2][1]==p[1]): reads=reads[:-1]
        c['readings']=reads+[p]
d['chats']=sorted(C.values(),key=lambda c:-c['start'])
hours=collections.Counter()
for c in d['chats']:
    if c.get('usd'):
        a,v=c['start'],0
        for t,u in [*c.get('readings',[]),[c['end'],c['usd']]]:
            u=min(max(u,v),c['usd'])   # a total that fell: never a negative hour, and the hours still add up to it
            x,b=a,max(t,a+1)
            while u>v and x<b: h=x//3600*3600; e=min(b,h+3600); hours[h]+=(u-v)*(e-x)/(b-a); x=e
            a,v=max(t,a),u
d['costByHour']=[[h,round(v,2)] for h,v in sorted(hours.items())]
# the test site green or red, from its finished full checks since
dv=[list(x) for x in old['devStates']]; dv[-1][1]=now
seen=old.get('devAt',old['at'])   # how far devStates was last right
# A run that wasn't due (checkpoint-due.sh) ends in success with its checkpoint skipped: no result.
skipped=lambda c:any(j['name']=='checkpoint' and j['conclusion']=='skipped' for j in gh(f"{R}/actions/runs/{c['id']}/jobs?filter=all&per_page=100")['jobs'])
try:
    checks=gh(f"{R}/actions/workflows/checkpoint.yml/runs?branch={facts['project']['devBranch']}&per_page=60")['workflow_runs']
    checks=[c for c in checks if c['status']=='completed' and ts(c['updated_at'])>seen and c['conclusion'] in('success','failure','timed_out')
            and not(c['conclusion']=='success' and skipped(c))]
except (subprocess.CalledProcessError,ValueError,KeyError) as e:
    # A project without the workflow has no such address: nothing to add.
    checks=[] if 'HTTP 404' in (getattr(e,'stderr','') or '') else None
    if checks is None: print('SOFT checks the checkpoint runs could not be read:',type(e).__name__)
for c in sorted(checks or [],key=lambda c:c['updated_at']):
    t=ts(c['updated_at'])
    x='green' if c['conclusion']=='success' else 'red'
    if x!=dv[-1][2]: dv[-1][1]=t; dv.append([t,now,x])
d['devStates']=dv; red=collections.Counter()
for a,b,x in dv:
    while x=='red' and a<b: red[day(a)]+=min(60,b-a); a+=60
d['redMinutesByDay']={k:round(v/60) for k,v in red.items()}
d['devAt']=now
d['names'],d['summary']=extra['names'],extra.get('summary')
if checks is None or not d['dev'] or d['dev']['state']!=dv[-1][2]:
    if checks is not None: print('SOFT checks the checkpoint state and its runs disagree')
    for k in('dev','devStates','redMinutesByDay'): d[k]=old[k]
    d['devAt']=seen
for r in d['runs']: r['seg']=[g for g in r['seg'] if g[1]>g[0]]
json.dump(d,open(out,'w'),ensure_ascii=False)
