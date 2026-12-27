# more.py <data.json> <extra.json> <hist/rows.json>: adds issues, releases, tokens and history to data.json, in place.
# Run by main.py. rows.json: one row per cloud chat of the account (get_session), written there.
# A section that can’t be read keeps what the data had and prints `SOFT <page source> <why>`.
import json,re,sys,subprocess,collections,datetime as D
from zoneinfo import ZoneInfo
p,xp,rp=sys.argv[1:4]; d,extra,rows=[json.load(open(f)) for f in (p,xp,rp)]
Z=ZoneInfo(d['zone']); ts=lambda s:int(D.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp())
loc=lambda t:D.datetime.fromtimestamp(t,Z); day=lambda t:loc(t).strftime('%Y-%m-%d')
gh=lambda q:json.loads(subprocess.run(['gh','api',q],check=True,capture_output=True,text=True).stdout)
R='repos/'+d['project']['repository']; now=d['at']
# issues
try:
    L=[]; n=1; 
    while True:
        g=gh(f'{R}/issues?state=open&per_page=100&page={n}'); L+=[i for i in g if 'pull_request' not in i]; n+=1
        if len(g)<100: break
    you={w.get('number') for w in d['waiting']}
    def kind(l,t):
        for k,names in (('Ask',{'ask'}),('Group',{'type:epic','part'}),('Bug',{'type:bug','bug'}),('Design',{'type:design'}),('Content',{'type:content'}),('Feature',{'type:feature'}),('Upkeep',{'type:chore','type:research','front-desk'})):
            if l&names: return k
        return 'Group' if t.startswith('Epic') else 'Other'
    def plain(t):
        t=re.sub(r'^(Epic|Parked|Later): |^[\d.]+ | 🚧$','',t); return t[:1].upper()+t[1:]
    items=[]
    for i in L:
        l={x['name'] for x in i['labels']}
        if l&{'front-desk','dispatcher'} or i['number'] in [extra['releasePlan'],*extra['never']]: continue   # notes and the plan, not work; and what he dropped
        turn='you' if i['number'] in you else 'later' if l&{'later','ask:parked'} else 'youLater' if 'needs:adam' in l else 'team'
        items.append(dict(n=i['number'],title=plain(extra['issueTitles'].get(str(i['number']),i['title']))[:90],kind=extra['issueKinds'].get(str(i['number'])) or kind(l,i['title']),turn=turn,created=ts(i['created_at']),url=i['html_url']))
    d['issues']=dict(readAt=now,items=items)
except Exception as e: print('SOFT work the open issues could not be read:',type(e).__name__,str(e)[:80])   # the old ones stay
# releases: read from the release plan's own table (issue extra.releasePlan), so the page always follows it
try:
    closed=lambda n:gh(f'{R}/issues/{n}')['state']=='closed'
    plan=gh(f"{R}/issues/{extra['releasePlan']}"); rel=[]; year=loc(now).year
    for v,what,holds,dead in re.findall(r'^\| \*\*([\d.]+)\*\*,? *([^|]*?) *\| ([^|]+?) \| ([^|]+?) \|$',plan['body'],re.M):
        m=re.match(r'\w{3} (\d+) (\w{3}), (\d\d):(\d\d)(?:, (.+))?$',dead)
        if not m: assert not re.search(r'\d:\d\d',dead),('a deadline that can’t be read',v)
        t=m and D.datetime.strptime(f'{m[1]} {m[2]} {year} {m[3]}:{m[4]}','%d %b %Y %H:%M').replace(tzinfo=Z)
        if t and t<loc(now)-D.timedelta(days=180): t=t.replace(year=year+1)   # a January date written in December
        H=[]
        for h in holds.split(';'):
            n=re.findall(r'#(\d+)',h); x=re.sub(r'^and ','',re.sub(r'\s*\((?:#\d+[, ]*)+\)','',h).strip())
            assert n or not m,('a thing without its issue',h)   # a release with no date yet may name none
            if set(map(int,n))&set(extra['never']): continue
            H.append(dict(text=x[:1].upper()+x[1:],done=bool(n) and all(map(closed,n))))
        p1=v.split('.'); rel.append(dict(step='z' if p1[2]!='0' else 'y' if p1[1]!='0' else 'x',version=v,what=what[:1].upper()+what[1:],holds=H,deadline=int(t.timestamp()) if t else None,condition=m[5] if m and m[5] else None if m else dead))
    assert rel,'the release plan has no table that can be read'
    notes=plan['body'].split('## Misses and changes')[-1].split('\n---')[0]
    # the page speaks to him
    yours=lambda x:x and re.sub(r'\bset when he has chosen\b','set when you have chosen',re.sub(r'\bif Adam has\b','if you have',re.sub(r'^Waits for Adam\b','Waits for you',x)))
    for x in rel: x['condition']=yours(x['condition']); [h.update(text=yours(h['text'])) for h in x['holds']]
    d['releases']=dict(writtenAt=ts(plan['updated_at']),url=plan['html_url'],items=rel,misses=[re.sub(r' ?\(#\d+\)|#\d+','',x[2:]).strip() for x in notes.splitlines() if x.startswith('- ')])
except Exception as e: print('SOFT work the release plan could not be read:',type(e).__name__,str(e)[:80])   # the old ones stay
# tokens: each chat's own total, spread evenly over the time it was open, as the costs are
K=dict(input='input_tokens',output='output_tokens',cacheRead='cache_read_tokens',cacheWrite='cache_write_tokens')
days=collections.defaultdict(collections.Counter)
def spread(a,b,vals):
    b=max(b,a+1); t=a
    while t<b:
        e=min(b,int((loc(t).replace(hour=0,minute=0,second=0)+D.timedelta(days=1)).timestamp()))
        for k,v in vals.items(): days[day(t)][k]+=v*(e-t)/(b-a)
        t=e
chats={c['id']:c for c in d['chats']}
for w in rows:   # the freshest numbers win
    c=chats.get(w['id'])
    if c and c.get('tokens') and (c.get('usd') or 0)>((w.get('usage') or {}).get('cost_usd') or 0): w['usage']=dict(c['tokens'],cost_usd=c['usd'])
have=lambda u:bool(u and (u.get('output_tokens') or u.get('cache_read_tokens')))
name=lambda w:(w.get('repo') or ['No project'])[0].split('/')[-1]
for w in rows:
    u=w.get('usage')
    if name(w).lower()==d['project']['repository'].split('/')[-1].lower() and have(u):
        c=chats.get(w['id']); a,b=ts(w['created']),(c or {}).get('end') or ts(w['updated'])
        spread(a,b,dict({k:u.get(v) or 0 for k,v in K.items()},usd=u.get('cost_usd') or 0))
days={k:{a:(round(b,2) if a=='usd' else round(b)) for a,b in v.items()} for k,v in days.items()}
last=sorted(days)[-extra.get('tokenDays',14):]; zero=dict.fromkeys(K,0)
d['tokens']=dict(today={k:days.get(day(now),zero).get(k,0) for k in K},days=[dict(day=k,**days[k]) for k in last],
  note="Claude gives one total per chat, not per day. A chat's total is spread evenly over the time it was open, so a day is an estimate; the chats' own totals are exact.")
# history: every cloud chat on the account, counted in the month it began
def add(g,key,w):
    x=g.setdefault(key,dict(chats=0,usd=None,first=None,last=None,**dict.fromkeys(K))); u=w.get('usage') or {}; x['chats']+=1
    s,e=ts(w['created']),ts(w['updated']); x['first']=min(x['first'] or s,s); x['last']=max(x['last'] or e,e)
    if u.get('cost_usd') is not None: x['usd']=(x['usd'] or 0)+u['cost_usd']
    if have(u):
        for k,v in K.items(): x[k]=(x[k] or 0)+(u.get(v) or 0)
M,W,P={},{},{}
for w in rows:
    t=loc(ts(w['created'])); add(M,t.strftime('%Y-%m'),w); add(W,(t-D.timedelta(days=t.weekday())).strftime('%Y-%m-%d'),w)
    add(P,extra.get('projectNames',{}).get(name(w).lower(),name(w)),w)
def out(g,key,keep=()): return [dict({key:k},**{a:(round(b,2) if a=='usd' and b is not None else b) for a,b in v.items() if a not in('first','last') or a in keep}) for k,v in g.items()]
priced=[w for w in rows if (w.get('usage') or {}).get('cost_usd') is not None]
d['history']=dict(readAt=extra.get('historyReadAt',now),**{'from':day(min((ts(w['created']) for w in priced),default=now))},months=sorted(out(M,'key'),key=lambda x:x['key']),weeks=sorted(out(W,'key'),key=lambda x:x['key']),
  projects=sorted(out(P,'name',('first','last')),key=lambda x:-(x['usd'] or 0)),unread=len(rows)-len(priced),rule='each chat is counted in the month and week it began',missing=extra.get('historyMissing',[]))
usd=lambda g:round(sum(x['usd'] or 0 for x in g),2)
assert abs(usd(d['history']['months'])-usd(d['history']['projects']))<.1 and abs(usd(d['history']['months'])-usd(d['history']['weeks']))<.1
assert sum(x['chats'] for x in d['history']['projects'])==len(rows)
d['limits']['why']=extra.get('limitsWhy',d['limits'].get('why'))
json.dump(d,open(p,'w'),ensure_ascii=False)
