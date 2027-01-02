"""The peacock: his train folded behind him, and (`open`) spread in a fan with three rows of eyes."""
import math, re
import numpy as np
import model as m
from flat import simplify
from toon import R, at, ball, box, plate, tube
from _lean import VIEWS, built, shapes
PLACES=dict(peacock_blue=dict(color='#1F7C86'),peacock_leg=dict(color='#8A6A44'),peacock_gold=dict(color='#F0B13C'),peacock_eye=dict(color='#22140E'),
    peacock_ink=dict(color='#3B2A20'),peacock_green=dict(color='#2F7D5B'),peacock_leaf=dict(color='#3C8F62'),
    peacock_teal_dark=dict(color='#1F7C86'),peacock_heart_dark=dict(color='#3A2A5A'),peacock_gold_dark=dict(color='#F0B13C'))
def bird():
    c,leg='peacock_blue','peacock_leg'
    for s in(-1,1): m.limb([(s*.07,0,.3),(s*.08,-.04,.03)],[.022,.018],leg,.5); box(s*.08,-.09,0,.09,.16,.025,m.place(leg),.4)
    i=m.newid()
    m.loft([(.24,.1,.12,0,.03),(.42,.19,.22),(.6,.16,.16,0,-.03),(.76,.085,.09,0,-.07),(.98,.055,.06,0,-.1)],c,id=i); m.loft([(.95,.075,.08,0,-.11),(1.06,.085,.09,0,-.12),(1.14,.05,.06,0,-.11)],c,id=i)
    m.wedge([(-.03,-.19,1.06),(.03,-.19,1.06),(0,-.3,1.0),(0,-.19,1.02)],'peacock_gold',.5)
    for s in(-1,1): box(s*.045,-.205,1.06,.022,.02,.035,m.place('peacock_eye'),0)
    for a in(-22,0,22):
        with at(0,-.1,1.12,ry=a): tube([(0,0,0),(0,0,.17)],.008,m.place('peacock_ink'),lw=.2,n=6); ball(0,0,.18,.025,m.place('peacock_gold'),lw=.4,n=8)
def disc(r,k=1.15,n=8): return [(r*math.cos(R(t)),r*k*math.sin(R(t))) for t in range(0,360,360//n)]
def fan():
    for ring,(r0,r1,k,n) in enumerate(((.25,1.28,1,13),(.22,.98,.9,11),(.2,.7,.75,9))):
        for i in range(n):
            a=-88+176*i/(n-1)
            with at(0,.18-.05*ring,.52,ry=a):
                plate(0,0,0,[(-.03,r0),(-.135*k,r1*.8),(-.09*k,r1*.97),(0,r1),(.09*k,r1*.97),(.135*k,r1*.8),(.03,r0)][::-1],[],.015,m.place('peacock_leaf' if i%2 else 'peacock_green'),.5)
                for r,c,y in((.095,'peacock_gold_dark',-.012),(.06,'peacock_teal_dark',-.02),(.032,'peacock_heart_dark',-.028)): plate(0,y,r1*.84,disc(r*k,n=6),[],.012,m.place(c),0)
def train():
    """folded: one long tail falling from his back and trailing on the ground, feathers in layers, eyes along it"""
    m.limb([(0,.06,.56),(0,.36,.5),(0,.72,.32),(0,1.04,.17),(0,1.24,.08)],[.12,.19,.21,.17,.07],'peacock_green')
    for s in(-1,1): m.limb([(s*.1,.25,.48),(s*.13,.65,.28),(s*.15,1.0,.1),(s*.17,1.29,.03)],[.07,.11,.09,.015],'peacock_green',.7,flat=.7)
    m.limb([(0,.1,.67),(0,.42,.65),(0,.76,.48),(0,1.0,.3)],[.05,.1,.09,.02],'peacock_leaf',.7,flat=.6)
    for x,y,z,rx in((0,.44,.71,-8),(0,.72,.56,-30),(0,1.08,.31,-28),(-.23,.52,.44,-20),(.23,.52,.44,-20),(-.22,.84,.28,-26),(.22,.84,.28,-26),(-.19,1.1,.15,-22),(.19,1.1,.15,-22)):
        for r,c,d in((.08,'peacock_gold_dark',.01),(.052,'peacock_teal_dark',.028),(.027,'peacock_heart_dark',.046)):
            with at(x+d*4*x,y,z+d,rx=rx,ry=x*220): m.loft([(0,r,r*1.25),(.012,r,r*1.25)],c,0)
def merged(all_):
    """what is seen of one part never lies over another, so one path holds each color and light; the two
    darkest lights are one, and bare marks stay last, so that a full outfit stays under its limit"""
    out={}
    for s in sorted(all_,key=lambda s:not s['line']):
        s['light']=min(2,s['light']) if s['line'] else 1; k=(s['place'],s['light'],bool(s['line']))
        if k in out: out[k]['d']+=s['d']
        else: out[k]=dict(s)
    return list(out.values())
def lighter(d,eps=.55,least=None):
    """the same rings with fewer corners: the fan's 99 marks would weigh more than a view may"""
    out=''
    for ring in re.findall(r'M([^Mz]+)',d):
        c=simplify(np.array([p.split() for p in ring.split('L')],float),eps)
        out+='M'+'L'.join(f'{x:g} {y:g}' for x,y in c)+'z'
    return out
TOL,LEAST=1.1,30   # data pixels a corner may stray; the square data pixels under which a ring is a sliver
def trim(d,least=LEAST):
    """the same rings in whole data pixels, so that a full outfit with this animal weighs less; `M… L…` once a ring"""
    out=''
    for ring in re.findall(r'M([^Mz]+)',d):
        c=np.round(simplify(np.array([p.split() for p in ring.split('L')],float),TOL))+0.
        c=c[(c!=np.roll(c,1,0)).any(1)]; x,y=c.T
        if len(c)<3 or abs(x@np.roll(y,1)-y@np.roll(x,1))/2<least: continue
        p=[f'{a:g} {b:g}' for a,b in c]; out+='M'+p[0]+'L'+' '.join(p[1:]).replace(' -','-')+'z'
    return out
def views(turn,*parts,small=lighter):
    def pet():
        with m.at(rz=turn):
            for p in parts: p()
    out={v:dict(far=merged(shapes(built(v,pet)[0]))) for v in VIEWS}
    for view in out.values():
        for s in view['far']: s['d']=small(s['d'],least=0) if s['place'].endswith('_eye') else small(s['d'])
        view['far']=[s for s in view['far'] if s['d']]   # every ring a sliver: no shape
    return out
def piece():
    """on the ground between the feet; the app stands it beside the person, whole, behind them"""
    return dict(large=dict(x=118,y=-16,shadow=60),**views(30,train,bird,small=trim),
        open=dict(large=dict(x=130,y=-20,shadow=60),**views(-15,fan,bird)))
