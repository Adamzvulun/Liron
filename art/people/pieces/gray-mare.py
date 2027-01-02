"""The gray mare: gray mane and tail, a red blanket edged in gold with colored tassels, a saddle and a red bridle."""
import re
import numpy as np
import model as m
from flat import simplify
from toon import ball, box, tube
from _lean import VIEWS, built, shapes
PLACES=dict(mare_coat=dict(color='#D9D2C6'),mare_mane=dict(color='#6A5E54'),mare_muzzle=dict(color='#9A8E82'),mare_hoof=dict(color='#3B2A20'),
    mare_eye=dict(color='#22140E'),mare_red=dict(color='#A8382E'),mare_gold=dict(color='#F0B13C'),mare_teal=dict(color='#2A8C96'),
    mare_saddle=dict(color='#7A4A28'),mare_rein=dict(color='#6E4326'))
def animal():
    c,hair,red='mare_coat','mare_mane','mare_red'; i=m.newid()
    for x,y in((-.56,.18),(.5,.17),(-.66,-.18),(.6,-.17)):
        f=x<0; m.limb([(x,y,1.12),(x+(-.05 if f else 0),y,.82),(x+(.06 if f else .01),y,.5),(x,y,.12)],[.19 if f else .15,.125 if f else .1,.068,.058],c,.8)
        m.loft([(0,.095,.1,x+.02,y),(.13,.066,.07,x,y)],'mare_hoof',.6)
    m.limb([(-.92,0,1.2),(-.68,0,1.26),(-.1,0,1.16),(.42,0,1.2),(.8,0,1.32)],[.17,.36,.35,.36,.2],c,id=i,flat=.9)
    m.limb([(.5,0,1.34),(.84,0,1.78),(1.02,0,2.14)],[.31,.2,.145],c,id=i,flat=.8)
    m.limb([(.95,0,2.2),(1.18,0,2.08),(1.36,0,1.86),(1.44,0,1.74)],[.155,.145,.098,.085],c,flat=.85)
    m.limb([(1.4,0,1.8),(1.47,0,1.7)],[.088,.07],'mare_muzzle',.5,flat=.85)
    for y in(-.08,.08): m.wedge([(.93,y-.045,2.3),(1.02,y-.045,2.3),(.98,y+.045,2.29),(.97,y*1.5,2.42)],c,.7)
    for y in(-.135,.135): box(1.13,y,2.09,.06,.02,.065,m.place('mare_eye'),0)
    m.limb([(1.02,-.02,2.36),(.84,-.03,2.2),(.66,-.04,1.92),(.46,-.05,1.66)],[.05,.1,.115,.05],hair,flat=1.5)
    m.wedge([(1.0,-.06,2.36),(1.04,.05,2.34),(1.12,-.02,2.3),(1.2,-.03,2.12)],hair,.5)
    m.limb([(-.98,0,1.36),(-1.16,0,1.16),(-1.18,0,.76),(-1.08,0,.42)],[.07,.12,.11,.02],hair)
    # her bridle, blanket, saddle and tassels
    m.limb([(1.27,0,1.965),(1.31,0,1.915)],[.128,.122],red,.6,flat=.87); m.limb([(1.04,0,2.155),(1.09,0,2.13)],[.166,.164],red,.6,flat=.87)
    for s in(-1,1): tube([(1.13,s*.145,2.0),(1.28,s*.115,1.9)],.02,m.place(red),lw=.3); ball(1.29,s*.12,1.92,.03,m.place('mare_gold'),lw=.4,n=10)
    m.limb([(-.38,0,1.2),(.28,0,1.2)],[.385,.385],red,flat=.94)
    for x in(-.4,.22): m.limb([(x,0,1.2),(x+.08,0,1.2)],[.393,.393],'mare_gold',.6,flat=.94)
    for s in(-1,1):
        for j in range(6): X=-.29+.115*j; m.wedge([(X-.045,s*.33,.93),(X+.045,s*.33,.93),(X,s*.37,.76),(X,s*.3,.9)],'mare_gold' if j%2 else 'mare_teal',.4)
    m.loft([(1.53,.27,.16,-.05,0),(1.62,.25,.15,-.05,0)],'mare_saddle')
    m.wedge([(-.3,-.12,1.6),(-.3,.12,1.6),(-.16,0,1.6),(-.33,0,1.8)],'mare_saddle',.8); m.wedge([(.2,-.09,1.6),(.2,.09,1.6),(.1,0,1.6),(.22,0,1.76)],'mare_saddle',.8)
    for s in(-1,1): tube([(1.3,s*.12,1.9),(1.02,s*.24,1.52),(.6,s*.24,1.56),(.18,s*.08,1.7)],.02,m.place('mare_rein'),lw=.4)
def merged(all_):
    """what is seen of one part never lies over another, so one path holds each color and light; the two
    darkest lights are one, and bare marks stay last, so that a full outfit stays under its limit"""
    out={}
    for s in sorted(all_,key=lambda s:not s['line']):
        s['light']=min(2,s['light']); k=(s['place'],s['light'],bool(s['line']))
        if k in out: out[k]['d']+=s['d']
        else: out[k]=dict(s)
    return list(out.values())
TOL,LEAST=.8,6   # data pixels a corner may stray; the square data pixels under which a ring is a sliver
def trim(d,least=LEAST):
    """the same rings in whole data pixels, so that a full outfit with this animal weighs less; `M… L…` once a ring"""
    out=''
    for ring in re.findall(r'M([^Mz]+)',d):
        c=np.round(simplify(np.array([p.split() for p in ring.split('L')],float),TOL))+0.
        c=c[(c!=np.roll(c,1,0)).any(1)]; x,y=c.T
        if len(c)<3 or abs(x@np.roll(y,1)-y@np.roll(x,1))/2<least: continue
        p=[f'{a:g} {b:g}' for a,b in c]; out+='M'+p[0]+'L'+' '.join(p[1:]).replace(' -','-')+'z'
    return out
def pet():
    with m.at(rz=-45): animal()
def piece():
    """on the ground between the feet; the app stands it beside the person, whole, behind them"""
    out={v:dict(far=merged(shapes(built(v,pet)[0]))) for v in VIEWS}
    for view in out.values():
        for s in view['far']: s['d']=trim(s['d'],0 if s['place'].endswith('_eye') else LEAST)
        view['far']=[s for s in view['far'] if s['d']]   # every ring a sliver: no shape
    return dict(large=dict(x=115,y=-46,shadow=135),**out)
