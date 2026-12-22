"""parts.py writes the people's parts into src/core/avatar/parts/. How to run it, and what the
files hold: art/README.md. Imports toon.py, which imports bpy (art/LICENSE)."""
import gzip, hashlib, itertools, json
from pathlib import Path
import model as m
from flat import LIGHTS, VIEWS, built, px, shapes

HERE=Path(__file__).resolve().parent; OUT=HERE.parents[1]/'src/core/avatar/parts'
FACES=('cheerful','determined','calm','bold'); HAIRS=('crop','swept','curly','long','bun','shaved'); BEARDS=('stubble','full')   # as in looks.ts
SIDES=dict(L=-1,R=1)                         # L is on the viewer's left from the front
# the parts of a figure, back to front. `behind`: long hair behind the back
ORDER=dict(front=['behind','legL','legR','body','armL','armR','head'],back=['legR','legL','armR','armL','body','head'],
    sit=['behind','body','legL','legR','armL','armR','head'],pole=['behind','legL','legR','body','pole','armL','armR','head'])
SHAPES,BYTES=160,12_000                      # the most a view of a body may have, and weigh compressed

def scripts_hash():   # tests/avatar-parts.test.ts does the same
    h=hashlib.sha256()
    for f in [*sorted(HERE.glob('*.py')),HERE.parent/'toon.py']: h.update(f.name.encode()+b'\0'+f.read_bytes()+b'\0')
    return h.hexdigest()

def view(v,draw,behind=None,**place): return shapes(built(v,draw,behind,**place)[0])
def views(draw,behind=None,**place): return {v:view(v,draw,behind,**place) for v in VIEWS}
def turning(point,draw): return {v:dict(turn=px(point,v),shapes=s) for v,s in views(draw).items()}

def body(w):
    out=dict(body=views(lambda:m.torso(w)))
    for n,s in SIDES.items():
        out['leg'+n]=turning(m.hip(s,w),lambda:m.leg(s,w)); out['arm'+n]=turning(m.shoulder(s,w),lambda:m.arm(s,w))
    lap=dict(x=0,y=m.BACK,z=m.SEAT-m.LEG)
    def seated():
        with m.at(**lap): m.torso(w)
    a,b=px((lap['x'],lap['y'],lap['z']),'front'); out['sit']=dict(move=[a,b],**{'leg'+n:view('front',lambda:m.sitting(s,w),seated) for n,s in SIDES.items()})
    return out
def pole(w): return dict(pole=view('front',lambda:m.staff(w)),armL=dict(turn=px(m.shoulder(-1,w),'front'),shapes=view('front',lambda:m.arm(-1,w,True))))

def head():
    x,y,z=m.NECK; on=dict(x=x,y=y,z=z,k=m.HEAD)
    def skull():
        with m.at(**on): m.skull()
    def hair(kind):
        out={}
        for v in VIEWS:
            model,hangs=built(v,lambda:m.hair(kind),skull,**on)
            out[v]=shapes(model,without=hangs if v=='front' else ())
            if hangs and v=='front': out['behind']=shapes(model[:-1]+(len(m.toon.F),),only=hangs)
        return out
    return dict(turn={v:px(m.NECK,v) for v in VIEWS},skull=views(m.skull,**on),faces={k:views(lambda:m.face(k),skull,**on) for k in FACES},hairs={k:hair(k) for k in HAIRS},
        beards={k:views(lambda:m.beard(k),skull if k=='full' else None,**on) if k=='full' else dict(front=view('front',lambda:m.beard(k),**on),back=[]) for k in BEARDS},scarf=views(m.headscarf,skull,**on))

def figure(b,h,p,view,face,hair,beard):
    """every shape of a dressed-down figure by part, as the app stacks them; hair None is a headscarf"""
    v='back' if view=='back' else 'front'; on=h['scarf'] if hair is None else h['hairs'][hair]
    f={k:b[k][v]['shapes'] for k in('legL','legR','armL','armR')}; f['body']=b['body'][v]; f['behind']=on.get('behind',[])
    f['head']=h['skull'][v]+(h['beards'][beard][v] if beard else [])+h['faces'][face][v]+on[v]
    if view=='sit': f|={k:b['sit'][k] for k in('legL','legR')}
    if view=='pole': f|=dict(pole=p['pole'],armL=p['armL']['shapes'])
    return {n:f[n] for n in ORDER[view]}

def packed(x): return json.dumps(x,separators=(',',':'))
def check(builds,h,poles):
    for view in ORDER:
        most=heaviest=0
        for b,face,hair,beard in itertools.product(builds,FACES,(*HAIRS,None),(None,*BEARDS)):
            s=sum(figure(builds[b],h,poles[b],view,face,hair,beard).values(),[]); most=max(most,len(s)); heaviest=max(heaviest,len(gzip.compress(packed(s).encode())))
        print(f'{view}: at most {most} shapes, {heaviest/1000:.1f} kB compressed'); assert most<=SHAPES and heaviest<=BYTES,f'{view}: over {SHAPES} shapes or {BYTES} bytes'

def main():
    scripts=scripts_hash(); builds={k:body(w) for k,w in m.BUILDS.items()}; h=head(); poles={k:pole(w) for k,w in m.BUILDS.items()}
    check(builds,h,poles); OUT.mkdir(parents=True,exist_ok=True)
    lights=[[round(t+(1-t)*c,3) for c in(.1,0,.1)] for t in LIGHTS]   # a shade is a little purple, not gray
    for name,data in dict(index=dict(hash=scripts,lights=lights,places=m.PLACES,order=ORDER),head=h,pole=poles,**builds).items(): (OUT/f'{name}.json').write_text(packed(data)+'\n')

if __name__=='__main__': main()
