"""What the head and back pieces share."""
import re, numpy as np, model as m
from flat import VIEWS, built, shapes, simplify

NECK=dict(zip('xyz',m.NECK),k=m.HEAD)
DOWN=m.SEAT-m.LEG                            # how far the body drops to sit

def subpaths(d):
    """each subpath's corners"""
    return [np.array(re.findall(r'-?[0-9.]+',s),float).reshape(-1,2) for s in d.split('M')[1:]]
def area(c): x,y=c.T; return abs(x@np.roll(y,1)-y@np.roll(x,1))/2
def apart(a,b): return all((p.max(0)+1.5<q.min(0)).any() or (q.max(0)+1.5<p.min(0)).any() for p in a for q in b)

def small(got):
    """the same picture in fewer shapes and bytes, for the figure's limits (art/README.md): coarser
    corners, no slivers of shade, and shapes of one paint joined where nothing between them overlaps"""
    out=[]; seen=set()
    for s in got:
        cs=subpaths(s['d'])
        if not s.get('open'):
            cs=[np.rint(simplify(c,.9) if len(c)>4 else c).astype(int) for c in cs]
            shade=not s['line'] and s['place'] in seen; seen.add(s['place'])
            cs=[c for c in cs if len(c)>2 and area(c)>(150 if shade else 6)]
            d=''.join('M'+'L'.join(f'{x} {y}' for x,y in c)+'z' for c in cs)
        else: cs=[np.rint(c).astype(int) for c in cs]; d=''.join('M'+'L'.join(f'{x} {y}' for x,y in c) for c in cs if np.ptp(c,axis=0).max()>6)
        if not d: continue
        paint={k:v for k,v in s.items() if k!='d'}
        for i in range(len(out)-1,-1,-1):
            if out[i][0]==paint: out[i][1]+=d; out[i][2]+=cs; break
            if not apart(out[i][2],cs): out.append([paint,d,cs]); break
        else: out.append([paint,d,cs])
    return [dict(p,d=d) for p,d,_ in out]

def view(v,draw,behind=None,**place): return small(shapes(built(v,draw,behind,**place)[0]))

TUCKED=dict(swept='crop',curly='crop',bun='crop')   # what would poke through a hat is worn cropped under it

def hat(draw,covers=True):
    """a head piece, in the head's own space (model.py); the skull hides what is behind it. A hat
    `covers` the hair; headphones sit on any."""
    def skull():
        with m.at(**NECK): m.skull()
    got={v:dict(head=view(v,draw,skull,**NECK)) for v in VIEWS}
    return dict(hair=TUCKED,**got) if covers else got

def builds(make): return {k:make(w) for k,w in m.BUILDS.items()}

def trunk(w):
    """hides what of a strap or a bag is on the other side of the body"""
    def f(): m.torso(w); m.leg(-1,w); m.leg(1,w)
    return f

def ribbon(pts,width,c,lw=.7):
    """a strap lying on the body: through pts, half as thick as it is wide"""
    m.limb(pts,[width]*len(pts),c,lw,flat=.5)

def around(w,a,b,c,width=.03):
    """a strap from a shoulder `a` to a hip `b` (x, z), across the chest and across the back"""
    (ax,az),(bx,bz)=a,b; mx,mz=(ax+bx)/2,(az+bz)/2
    for s in(-1,1): ribbon([(ax*w,s*.14,az),((ax+mx)/2*w,s*.235,(az+mz)/2),(mx*w,s*.245,mz),(bx*w,s*.22,bz)],width,c)
    ribbon([(ax*w,-.14,az),(ax*w,0,az+.03),(ax*w,.14,az)],width,c)

# ---- cloaks: three cut the same, as paint.ts has them
def cloth(rs,c,fold,w):
    """rs: (z, half width, half depth, y); two folds run down each face"""
    i=m.loft([(z,hw*w,hd,0,y) for z,hw,hd,y in rs],c,ch=.3)
    folds=m.newid()
    for s in(-1,1):
        for side in(-1,1): m.limb([(s*hw*w*k,y+side*(hd+.004),z) for (z,hw,hd,y),k in zip(rs[:-1],(.6,.55,.42,.3))],[.055,.045,.03,.008][:len(rs)-1],fold,0,id=folds,flat=.4)
def band(z,hw,hd,y,c,w,h=.07): m.loft([(z,hw*w+.012,hd+.012,0,y),(z+h,hw*w*.985+.012,hd+.012,0,y)],c,.7,ch=.3)

def cloak(c,fold,trim=None):
    """`trim(w, hem)` decorates the hem, `hem` being its (z, half width, half depth, y)"""
    HANG=((.2,.56,.15,.19),(.7,.5,.14,.19),(1.2,.41,.13,.19),(1.62,.37,.13,.13),(m.TOP+.04,.2,.11,.07))
    dz,y=DOWN,m.BACK
    # sitting, it falls from the shoulders to the seat and hangs behind it
    SIT=((.12,.5,.08,y+.4),(m.SEAT,.57,.2,y+.2),(1.2+dz,.44,.13,y+.19),(1.62+dz,.37,.13,y+.13),(m.TOP+.04+dz,.2,.11,y+.07))
    def make(w):
        def drape(rs):
            def f():
                cloth(rs,c,fold,w)
                if trim: trim(w,rs[0])
            return f
        def clasp():
            for s in(-1,1): m.limb([(s*.3*w,.03,1.66),(s*.2*w,-.15,1.67),(s*.035,-.215,1.6)],[.075,.055,.026],c,.8,flat=.6)
            m.loft([(1.55,.035,.02,0,-.235),(1.6,.065,.03,0,-.235),(1.65,.035,.02,0,-.235)],'clasp',.8)
        return dict(front=dict(far=view('front',drape(HANG)),over=view('front',clasp)),
                    back=dict(over=view('back',drape(HANG))),
                    sit=dict(far=view('front',drape(SIT))))
    return builds(make)

# ---- headphones
def phones(band,cups,width,cup,boom=None):
    """a band over the top of the hair and a cup on each ear"""
    def draw():
        m.limb([(-.31,0,.4),(-.33,0,.58),(-.23,0,.74),(0,0,.8),(.23,0,.74),(.33,0,.58),(.31,0,.4)],[width]*7,band,.8)
        for s in(-1,1): cups(s,cup)
        if boom: boom()
    return draw
