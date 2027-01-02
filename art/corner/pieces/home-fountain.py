"""The courtyard fountain (#1908): the market's octagon basin on a blue step, six spouts."""
import math
from toon import at,lathe,cyl,add,tube,ball,curve,R

TEAL='#2A8C96'
def flat(*a,**k): return lathe(*a,smooth=False,**k)

def basin(r=1.35):
    flat(0,0,0,[(r*1.16,0),(r*1.16,.14),(r*1.02,.14),(r*1.02,.56),(r*1.1,.56),(r*1.1,.7),(r*.9,.7),(r*.9,.4)],'#D9C3A0',n=8); cyl(0,0,.4,r*.9,.14,'#3FA3B0',n=8,smooth=False,lw=.8)
    for a in(.55,.35): lathe(0,0,.55,[(r*a,0),(r*a+.03,.0),(r*a+.03,.005)],'#A5DDE0',32,lw=0)
    flat(0,0,.5,[(.24,0),(.17,.2),(.14,.85),(.2,.95)],'#CDB48C',n=8); flat(0,0,1.42,[(.16,0),(.5,.12),(.66,.3),(.56,.3)],'#E6D2B0',n=8); cyl(0,0,1.73,.5,.03,'#3FA3B0',n=8,smooth=False,lw=.6); flat(0,0,1.62,[(.09,0),(.12,.1),(.05,.3)],'#CDB48C',n=8)
    tube([(0,0,1.9),(0,0,2.3)],.05,'#EAF8F4',.03,lw=.5); ball(0,0,2.32,.1,'#EAF8F4',lw=.6)
    for i in range(6):
        a=R(60*i+30); tube(curve(lambda t:((.56+(r*.72-.56)*t**.6)*math.cos(a),(.56+(r*.72-.56)*t**.6)*math.sin(a),1.66-1.1*t*t),9),.05,'#EAF8F4',.075,lw=.5,n=8); lathe((r*.72)*math.cos(a),(r*.72)*math.sin(a),.55,[(.2,0),(.2,.012)],'#EAF8F4',16,lw=0)
    for i in range(8):
        ra=r*1.17
        with at(ra*math.cos(R(45*i+45))*.93,ra*math.sin(R(45*i+45))*.93,.24,45*i+135): add([(-.14,-.04,.14),(0,-.04,0),(.14,-.04,.14),(0,-.04,.28)],[(0,1,2,3)],TEAL,.6)

def piece(state=None):
    with at(0,0,0,22.5):
        for r,h,c in((1.3,.05,'#1F7C86'),(1.22,.07,'#F3E6CE')): flat(0,0,0,[(r,0),(r,h)],c,n=8,lw=.8)
    with at(0,0,.05,0,.84): basin()
