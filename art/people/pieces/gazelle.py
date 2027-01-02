"""The gazelle: long thin horns, a white belly, a dark stripe along her side and a red collar with a bell."""
import re
import numpy as np
import model as m
from flat import simplify
from toon import ball, box, tube
from _lean import VIEWS, built, shapes
PLACES=dict(gazelle_coat=dict(color='#C98F52'),gazelle_pale=dict(color='#F3E6CE'),gazelle_ink=dict(color='#3B2A20'),
    gazelle_stripe=dict(color='#6E4326'),gazelle_eye=dict(color='#22140E'),gazelle_red=dict(color='#A8382E'),gazelle_gold=dict(color='#F0B13C'))
def animal():
    c,pale,ink='gazelle_coat','gazelle_pale','gazelle_ink'; i=m.newid()
    for x,y in((-.3,.09),(.27,.09),(-.34,-.09),(.31,-.09)):
        m.limb([(x,y,.68),(x+(.05 if x<0 else 0),y,.36),(x-.01,y,.06)],[.075 if x<0 else .06,.034,.028],c,.7); m.loft([(0,.036,.045,x,y),(.07,.028,.032,x-.01,y)],ink,.4)
    m.limb([(-.46,0,.76),(-.32,0,.8),(0,0,.76),(.28,0,.8),(.42,0,.86)],[.07,.155,.14,.15,.08],c,id=i,flat=.9)
    m.limb([(-.3,0,.665),(.25,0,.66)],[.1,.1],pale,.5,flat=.7)
    for y in(-.135,.135): box(-.02,y,.69,.55,.02,.05,m.place('gazelle_stripe'),0)
    m.limb([(.32,0,.86),(.44,0,1.12),(.47,0,1.32)],[.1,.065,.055],c,id=i); m.limb([(.42,0,1.36),(.55,0,1.32),(.7,0,1.2)],[.07,.06,.035],c)
    for y in(-.05,.05): box(.6,y,1.27,.14,.02,.03,m.place(pale),0)
    for y in(-.068,.068): box(.52,y,1.34,.035,.02,.045,m.place('gazelle_eye'),0)
    for s in(-1,1):
        m.wedge([(.38,s*.05,1.38),(.42,s*.05,1.42),(.4,s*.09,1.38),(.3,s*.2,1.46)],c,.6)
        tube([(.44,s*.035,1.42),(.38,s*.07,1.6),(.34,s*.1,1.76),(.4,s*.07,1.93)],.026,m.place(ink),.008,lw=.5)
    m.limb([(-.47,0,.84),(-.56,0,.72)],[.035,.012],ink,.6)
    m.loft([(1.0,.085,.085,.4,0),(1.05,.08,.08,.41,0)],'gazelle_red',.5)
    ball(.43,-.09,.98,.035,m.place('gazelle_gold'),lw=.4,n=10)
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
    with m.at(rz=-35): animal()
def piece():
    """on the ground between the feet; the app stands it beside the person, whole, behind them"""
    out={v:dict(far=merged(shapes(built(v,pet)[0]))) for v in VIEWS}
    for view in out.values():
        for s in view['far']: s['d']=trim(s['d'],0 if s['place'].endswith('_eye') else LEAST)
        view['far']=[s for s in view['far'] if s['d']]   # every ring a sliver: no shape
    return dict(large=dict(x=104,y=-18,shadow=74),**out)
