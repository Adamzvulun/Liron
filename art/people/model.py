"""The people as models: cut, angular shapes with their own silhouettes, no balls. The look is
docs/design/redrawn-v0/A3-people.jpg. Imports bpy through toon.py, so GPL 3 or later (art/LICENSE)."""
import sys
from pathlib import Path
sys.path.append(str(Path(__file__).resolve().parents[1]))
import toon
from toon import Vector, add, at, box, lantern, newid, plate

# What a color place takes: the look's `skin`, `hair` or `scarf` (times `tint`, or mixed `over`
# another one), or a `color` of its own. A model's faces carry the place's name as their color.
PLACES=dict(
    ink=dict(color='#2A1810'), skin=dict(of='skin'), nose=dict(of='skin',tint=.8), neck=dict(of='skin',tint=.9),
    hair=dict(of='hair'), brow=dict(of='hair',tint=.8), shaved=dict(of='hair',over='skin',mix=.5), stubble=dict(of='hair',over='skin',mix=.3),
    scarf=dict(of='scarf'), fold=dict(of='scarf',tint=.9), eye=dict(color='#22140E'), mouth=dict(of='mouth',color='#5A2418'), teeth=dict(color='#F6EAD6'),
    shirt=dict(color='#F6E6C4'), cuff=dict(color='#D4C6A9'), trousers=dict(color='#6B4A32'), shoes=dict(color='#4A2C1A'),
    belt=dict(color='#6B3F22'), buckle=dict(color='#F0B13C'), wood=dict(color='#7A4A28'), brass=dict(color='#E9A93A'), iron=dict(color='#3B2A20'), glow=dict(color='#FFE08A'))
def place(name): return (name,) if name in PLACES else sys.exit(f'no color place {name}')   # a tuple passes through toon.rgb

CH=.22                                       # how far the corners are cut
BUILDS=dict(slim=.88,average=1.0,broad=1.2)  # how wide; every build is as tall, so they share the heads
LEG,TOP,HEAD=.86,1.72,1.14                   # hip, shoulders' top, the head's size
def up(t): return LEG-.1+(TOP-LEG+.1)*t      # a height on the body
SHOULDER=up(.84)+.02; NECK=(0,-.02,TOP+.05)
SEAT=.46; BACK=.34                           # sitting: the hips' height, and how far they are behind the feet

def ring(hw,hd,ch):
    e=ch*min(hw,hd)*2; return [(hw,-hd+e),(hw,hd-e),(hw-e,hd),(-hw+e,hd),(-hw,hd-e),(-hw,-hd+e),(-hw+e,-hd),(hw-e,-hd)]
def skin_of(v,n,c,lw,id,smooth=False):
    f=[(8*k+i,8*k+(i+1)%8,8*k+8+(i+1)%8,8*k+8+i) for k in range(n-1) for i in range(8)]
    return add(v,f+[tuple(range(8))[::-1],tuple(range(8*n-8,8*n))],place(c),lw,id=id,smooth=smooth)
def loft(rs,c,lw=1,id=None,smooth=False,ch=CH):
    """rs: rings (z, half width, half depth, x, y) from the bottom up"""
    v=[]
    for r in rs:
        z,w,d=r[:3]; x,y=(tuple(r[3:])+(0,0))[:2]; v+=[(a+x,b+y,z) for a,b in ring(w,d,ch)]
    return skin_of(v,len(rs),c,lw,id,smooth)
def limb(pts,ws,c,lw=1,id=None,flat=1,ch=CH):
    """a bent limb through pts, half widths ws"""
    P=[Vector(p) for p in pts]; v=[]
    for i,p in enumerate(P):
        t=(P[min(i+1,len(P)-1)]-P[max(i-1,0)]).normalized(); s=Vector((0,1,0)) if abs(t.y)<.9 else Vector((0,0,1)); a=s.cross(t).normalized(); b=t.cross(a); w=ws[i]
        v+=[tuple(p+a*x+b*y) for x,y in ring(w,w*flat,ch)]
    return skin_of(v,len(P),c,lw,id)
def wedge(p,c,lw=1,id=None):
    """a solid from 4 points"""
    a=[Vector(q) for q in p]; m=sum(a,Vector())/4; f=[]
    for t in((0,1,2),(0,1,3),(0,2,3),(1,2,3)):
        n=(a[t[1]]-a[t[0]]).cross(a[t[2]]-a[t[0]]); f.append(t if n.dot(a[t[0]]-m)>0 else t[::-1])
    return add([tuple(q) for q in a],f,place(c),lw,id=id)

# ---- the body, in its plain clothes
def shoe(x,y,z=0): loft([(z,.105,.2,x,y-.07),(z+.09,.11,.2,x,y-.065),(z+.17,.1,.125,x,y-.005),(z+.24,.1,.105,x,y)],'shoes')
def leg(s,w):
    x=s*.145*w; fx=x+s*.04
    limb([(x,0,LEG+.1),(x+s*.01,-.02,LEG*.55),(fx,0,.17)],[.135*w,.115*w,.1],'trousers'); shoe(fx,0)
def hip(s,w): return (s*.145*w,0,LEG+.02)
def sitting(s,w):
    """the feet stay where they stood; the hips are behind them, on a seat"""
    x=s*.15*w; k=x+s*.05
    i=newid(); limb([(x,BACK,SEAT),(k,.02,SEAT+.03),(k,-.13,SEAT)],[.135*w,.125*w,.11*w],'trousers',id=i)
    limb([(k,-.05,SEAT-.02),(k,-.03,.3),(k,0,.17)],[.11*w,.105*w,.1],'trousers',id=i); shoe(k,0)
    loft([(SEAT-.1,.085*w,.135,s*.08*w,.17),(SEAT+.09,.085*w,.135,s*.08*w,.17)],'trousers',id=i)   # half the lap, over the shirt's hem
def torso(w):
    loft([(LEG-.06,.275*w,.205),(up(.25),.265*w,.2),(up(.7),.34*w,.21),(up(.93),.29*w,.17),(TOP,.12,.12)],'shirt')
    zb=up(.22); loft([(zb,.279*w,.21),(zb+.1,.275*w,.208)],'belt',.7); box(0,-.215,zb-.01,.12,.05,.12,place('buckle'),.6)
    loft([(TOP-.05,.09,.09),(TOP+.12,.085,.085,0,-.01)],'neck',.6)
def arm(s,w,pole=False):
    """hanging, or holding the pole"""
    z=SHOULDER-.02; a=(s*.25*w,0,SHOULDER)
    e,h=((s*.52*w,-.08,z-.26),(s*.68*w,-.22,z+.06)) if pole else ((s*.43*w,.03,z-.36),(s*.42*w,-.1,z-.68))
    e,h=Vector(e),Vector(h); d=(h-e).normalized(); m=Vector(a).lerp(e,.3)
    limb([a,tuple(m+Vector((s*.035,0,.03))),e,h-d*.04],[.075,.115,.1,.085],'shirt'); limb([h-d*.09,h-d*.02],[.105,.11],'cuff',.6); limb([h-d*.02,h+d*.09,h+d*.17],[.062,.08,.045],'skin',.8,flat=.75)
def shoulder(s,w): return (s*.25*w,0,SHOULDER)
def staff(w):
    """Nour's lantern on its pole, in the right hand"""
    x=-.68*w; y=-.2
    limb([(x,y,0),(x,y,TOP+.45)],[.04,.035],'wood'); limb([(x,y,TOP+.42),(x-.06,y,TOP+.62),(x-.3,y,TOP+.64),(x-.36,y,TOP+.5)],[.035,.035,.03,.025],'brass',.8)
    lantern(x-.36,y,TOP-.02,1.0,place('iron'),place('glow'))

# ---- the head, in its own space: the chin at 0, the eyes at .34, looking to -y
def skull():
    loft([(0,.12,.13,0,-.05),(.13,.215,.215,0,-.015),(.34,.255,.25),(.52,.245,.25,0,.01),(.66,.16,.17,0,.02)],'skin',.93,smooth=True)
    for s in(-1,1): loft([(.21,.02,.03,s*.25,.02),(.27,.035,.05,s*.268,.02),(.36,.04,.06,s*.275,.03),(.4,.02,.03,s*.265,.03)],'skin',.7)
def face(kind):
    wedge([(0,-.245,.41),(0,-.365,.245),(.065,-.235,.225),(-.065,-.235,.225)],'nose',0)
    for s in(-1,1):
        if kind=='calm': limb([(s*.115-.045,-.265,.345),(s*.115,-.272,.322),(s*.115+.045,-.265,.345)],[.009,.012,.009],'eye',0)
        else:
            k={'determined':.8,'bold':1.12}.get(kind,1)
            plate(s*.115,-.262,.34*(1-k),[(a,b*k) for a,b in((-.03,.285),(.026,.285),(.034,.37),(.01,.395),(-.026,.385))],[],.03,place('eye'),0)
        a,b,c,t={'cheerful':(.452,.468,.44,1),'determined':(.405,.445,.462,1.35),'calm':(.44,.45,.425,.9),'bold':(.475,.5,.47,1.15)}[kind]
        limb([(s*.07,-.275,a),(s*.13,-.275,b),(s*.195,-.24,c)],[.014*t,.017*t,.008*t],'brow',0)
    if kind=='bold':
        limb([(-.09,-.232,.172),(-.06,-.24,.135),(0,-.25,.115),(.06,-.24,.135),(.095,-.23,.175)],[.008,.03,.038,.03,.008],'mouth',0)
        limb([(-.075,-.262,.163),(0,-.29,.143),(.08,-.262,.165)],[.007,.013,.007],'teeth',0)
    else:
        a,b,c={'cheerful':(.173,.138,.185),'determined':(.146,.145,.162),'calm':(.156,.14,.16)}[kind]
        limb([(-.075,-.235,a),(-.02,-.25,b),(.035,-.25,b),(.09,-.23,c)],[.007,.012,.012,.007],'mouth',0)
def beard(kind):
    if kind=='stubble':   # flat on the jaw, inside the head's own line
        loft([(.012,.108,.125,0,-.05),(.13,.206,.215,0,-.015),(.2,.222,.228,0,-.01)],'stubble',0,smooth=True)
    if kind=='full':
        i=newid(); loft([(-.075,.085,.1,0,-.08),(.0,.16,.165,0,-.06),(.1,.215,.225,0,-.025)],'hair',id=i)
        for s in(-1,1): limb([(s*.13,-.2,.08),(s*.205,-.12,.17),(s*.248,-.04,.34)],[.06,.045,.03],'hair',id=i); limb([(s*.008,-.262,.205),(s*.07,-.262,.2),(s*.125,-.225,.15)],[.02,.026,.018],'hair',.3,id=i)
def lock(a,b,w,id): limb([a,tuple((x+y)/2+(0,0,.03)[i] for i,(x,y) in enumerate(zip(a,b))),b],[w,w*.75,.012],'hair',id=id)
def locks(id,*l):
    for a,b,w in l: lock(a,b,w,id)
def hair(kind):
    """the ids of what hangs behind the body, seen from the front"""
    i=newid()
    if kind=='shaved':
        loft([(.12,.2,.08,0,.168),(.3,.249,.13,0,.124),(.46,.25,.16,0,.1)],'shaved',.3,id=i); loft([(.42,.252,.17,0,.088),(.52,.252,.256,0,.01),(.62,.215,.225,0,.015),(.675,.165,.175,0,.02)],'shaved',.3,id=i); return []
    loft([(.12,.15,.08,0,.19),(.3,.25,.13,0,.16),(.5,.27,.16,0,.13)],'hair',id=i); loft([(.42,.28,.17,0,.12),(.52,.29,.26,0,.03),(.62,.25,.23,0,.03),(.71,.12,.14,0,.04)],'hair',id=i)
    if kind=='crop': locks(i,((-.2,-.16,.62),(-.05,-.29,.56),.075),((0,-.18,.63),(.12,-.29,.56),.075),((.15,-.15,.62),(.27,-.2,.5),.065))
    if kind=='swept': locks(i,((-.16,-.2,.6),(.12,-.33,.49),.1),((.02,-.2,.63),(.31,-.26,.5),.1),((-.18,-.1,.6),(-.31,-.2,.4),.075),((0,0,.68),(.26,-.06,.83),.085),((-.1,.05,.68),(.06,0,.86),.07),((.2,.05,.62),(.36,.06,.6),.07))
    if kind=='curly':
        for a,b,c,w in((-.24,-.1,.5,.13),(-.13,-.21,.6,.12),(.04,-.22,.62,.12),(.2,-.14,.56,.13),(-.28,.05,.36,.12),(.28,.05,.38,.12),(-.12,0,.74,.13),(.1,.02,.74,.13),(0,.18,.68,.14)): loft([(c-w*.8,w*.7,w*.7,a,b),(c,w,w,a,b),(c+w*.8,w*.6,w*.6,a,b)],'hair',.8,id=i)
    if kind=='bun':
        locks(i,((-.02,-.18,.66),(-.27,-.2,.42),.085),((.02,-.18,.66),(.28,-.2,.40),.085))
        loft([(.66,.08,.08,.03,.1),(.74,.14,.12,.04,.12),(.86,.11,.1,.07,.12),(.92,.03,.04,.12,.12)],'hair',ch=.16); limb([(-.1,0,.72),(.05,-.02,.74),(.17,.04,.78)],[.02,.035,.02],'brow',.6)
    if kind=='long':
        locks(i,((-.02,-.18,.66),(-.28,-.2,.4),.09),((.0,-.18,.66),(.29,-.2,.38),.09))
        for s in(-1,1): limb([(s*.27,-.09,.46),(s*.3,-.05,.2),(s*.29,-.07,-.04),(s*.25,-.1,-.2)],[.06,.075,.07,.02],'hair',id=i)
        return [loft([(-.36,.17,.05,0,.2),(-.22,.29,.1,0,.18),(.1,.31,.13,0,.16),(.45,.27,.15,0,.13)],'hair')]
    return []
def headscarf():
    i=loft([(-.3,.4,.33,0,.05),(-.12,.36,.3,0,.07),(.2,.34,.25,0,.12),(.5,.33,.26,0,.1),(.66,.28,.27,0,.01),(.74,.16,.19,0,.03),(.8,.07,.1,0,.1)],'scarf')
    limb([(-.25,-.13,-.02),(-.295,-.12,.22),(-.265,-.16,.44),(-.14,-.225,.56),(0,-.245,.59),(.14,-.225,.56),(.265,-.16,.44),(.295,-.12,.22),(.25,-.13,-.02)],[.05,.05,.055,.055,.055,.055,.055,.05,.05],'scarf',.8)
    limb([(-.27,-.1,.02),(-.1,-.2,-.11),(.1,-.22,-.14),(.29,-.12,-.05)],[.05,.075,.075,.05],'fold',.8)
