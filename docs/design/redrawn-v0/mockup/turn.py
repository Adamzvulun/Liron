"""python3 turn.py <file.svg>: can the app dress, turn and move these people? Every figure here is a stack of parts drawn on their own."""
import sys, gzip
from figs import *
ORDER=dict(front=('legL','legR','body','bag','scarf','armL','armR','head'),back=('legR','legL','armR','armL','bag','body','scarf','head'))
def parts(o,rz):
    M=model(o,1,rz); n=[]; [n.append(i) for i in M[3] if i not in n]; k=6; g=dict(legL=n[:3],legR=n[3:6])
    b=3 if o.get("wear","coat")=="vest" else 4   # shirt and two sides, or coat, trim, slit and shirt
    b+=2+bool(o.get('sash')); g['body']=n[k:k+b]; k+=b; g['armL']=n[k:k+3]; g['armR']=n[k+3:k+6]; k+=6
    if o.get('bag'): g['bag']=n[k:k+3]; k+=3
    if o.get('scarf'): g['scarf']=n[k:k+2]; k+=2
    g['body']=g['body']+n[k:k+1]; g['head']=n[k+1:]
    return {p:draw(*M,keep=set(i)) for p,i in g.items()},shadow(M[0],M[1])
base={**YOU}; none={k:v for k,v in base.items() if k not in('scarf','bag')}
looks=[('front',base,15,{}),('front',base,15,{'flip':1}),('back',base,195,{}),('back',base,195,{'flip':1}),
 ('front',base,15,{'legL':-14,'legR':12,'armL':6}),('front',{**none,'coat':'#C0587A','pose':('hang','hang')},15,{}),
 ('front',{**none,'wear':'vest','coat':'#D9932F','shirt':'#F6E6C4','hat':'brim','hairdo':'crop'},15,{}),('front',{**none,'hat':'wrap','hatc':'#C8553A','hairdo':'crop','skin':'#8A5534','hair':'#22161A','coat':'#34699A','sash':'#C8553A'},15,{})]
out=[]
for i,(v,o,rz,mv) in enumerate(looks):
    p,s=parts(o,rz); body=s; size=[]
    for n in ORDER[v]:
        if n in p: size.append(len(gzip.compress(p[n].encode()))); body+=f'<g transform="rotate({mv.get(n,0)} 200 370)">{p[n]}</g>'
    print(v,mv,'parts, gzipped bytes:',dict(zip([n for n in ORDER[v] if n in p],size)),'sum',sum(size),'paths',body.count('<path'))
    if mv.get('flip'): body=f'<g transform="matrix(-1 0 0 1 400 0)">{body}</g>'
    out.append(f'<g transform="translate({i%4*330} {i//4*440})">{body}</g>')
open(sys.argv[1],'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 90 1420 880" width="1420" height="880" stroke-linejoin="round" stroke-linecap="round"><rect y="90" width="1420" height="880" fill="#E2BF88"/>{"".join(out)}</svg>')
