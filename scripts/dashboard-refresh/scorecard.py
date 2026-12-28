# scorecard.py <data.json> <extra.json> <rows.json> [chats] [done]: the workflow's scorecard (#1739)
# for the last whole UTC day, beside the first measured days and the goal, into data.json. A word
# after the files names what this refresh couldn't read; a number from it waits for the next one.
# A day already read is kept in extra.json and not read again. A number that couldn't be read is left
# out, never 0; null means there is none (no piece was merged). Prints `SOFT scorecard <why>`.
import json,re,sys,os,subprocess,datetime as D
p,xp,rp,*lacking=sys.argv[1:]; d,extra,rows=[json.load(open(f)) for f in (p,xp,rp)]
HERE=os.path.dirname(os.path.realpath(__file__)); DAY=86400
ts=lambda s:int(D.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp())
date=lambda t:D.datetime.fromtimestamp(t,D.timezone.utc).strftime('%Y-%m-%d')
# The plan's table (#1719): red hours were 8 of 83 and should be 2 of 83, here as hours a day.
BASE=(ts('2026-12-23T00:00:00Z'),ts('2026-12-28T00:00:00Z'))   # December 23 to 27
FIRST=dict(index=100,runs=3.9,mid=1.5,slow=5.5,red=2.3)
GOAL=dict(index=70,share=10,runs=2.5,mid=1.2,slow=3.5,red=0.6)
COORDINATION=('front desk','dispatcher')

def used(since,until):
    """(all, coordination): what the project's chats used in that time. A chat's total is shared over
    time by the page's readings of it, else evenly from its start to its last change."""
    chats={c['id']:c for c in d['chats']}; project=d['project']['repository'].split('/')[-1].lower()
    total=desk=0
    for r in rows:
        if (r.get('repo') or [''])[0].split('/')[-1].lower()!=project: continue
        c=chats.get(r['id']) or {}
        usd=max((r.get('usage') or {}).get('cost_usd') or 0,c.get('usd') or 0)
        title=(r.get('title') or '').lower(); tags=r.get('tags') or []
        coordinates=c.get('stream') in COORDINATION or any(x in title or x.replace(' ','-') in tags for x in COORDINATION)
        a=c.get('start') or ts(r['created']); v=0
        for t,u in [*c.get('readings',[]),[c.get('end') or ts(r['updated']),usd]]:
            u=min(max(u,v),usd); b=max(t,a+1)
            part=(u-v)*max(0,min(b,until)-max(a,since))/(b-a)
            total+=part; desk+=part*coordinates
            a,v=max(t,a),u
    return total,desk

merged=lambda since,until:sum(since<=x['at']<until for x in d['done'])

def why_lost(day):
    """What scripts/why-lost.ts says of the day; only the lines it could read."""
    try:
        run=subprocess.run(['node',os.path.join(HERE,'..','why-lost.ts'),day],capture_output=True,text=True,timeout=360)
    except (OSError,subprocess.TimeoutExpired) as e:
        print('SOFT scorecard why-lost.ts:',type(e).__name__); return {}
    out={}
    for key,line in (('red',r'^Red dev: ([\d.]+) h of '),('runs',r'^Runs a merged piece: (?:([\d.]+) \(|no piece was merged)'),
                     ('mid',r'^Open to merge: (?:middle ([\d.]+) h, slowest tenth from ([\d.]+) h|no piece was merged)')):
        m=re.search(line,run.stdout,re.M)
        if not m: continue
        out.update({k:None if v is None else float(v) for k,v in zip((key,'slow') if key=='mid' else (key,),m.groups())})
    if not {'red','runs','mid'}<=out.keys():
        print('SOFT scorecard why-lost.ts left numbers unread, exit',run.returncode)
    return out

today=d['at']//DAY*DAY; day=date(today-DAY)
kept=extra.setdefault('scorecard',{})
now=kept.get('day') if (kept.get('day') or {}).get('day')==day else dict(day=day)
now=dict(now)
if not {'red','runs','mid'}<=now.keys(): now.update(why_lost(day))
counted=not {'chats','done'}&set(lacking)
# The first days' numbers: worked out once, when everything of them was read.
if 'base' not in kept and counted and today>=BASE[1]:
    total,desk=used(*BASE); pieces=merged(*BASE)
    if total>0 and pieces: kept['base']=dict(per=total/pieces,share=100*desk/total)
base=kept.get('base')
if counted:
    total,desk=used(today-DAY,today); pieces=merged(today-DAY,today)
    if 'share' not in now and total>0: now['share']=round(100*desk/total)
    if 'index' not in now and total>0 and (base or not pieces):
        now['index']=round(100*total/pieces/base['per']) if pieces else None
elif not {'index','share'}<=now.keys(): print('SOFT scorecard usage waits until every chat and merge is read')
kept['day']=now
first=dict(FIRST,**({'share':round(base['share'])} if base else {}))
d['scorecard']=dict(day=day,now={k:v for k,v in now.items() if k!='day'},first=first,goal=GOAL,judges=extra.get('judges'))
json.dump(d,open(p,'w'),ensure_ascii=False); json.dump(extra,open(xp,'w'),ensure_ascii=False)
