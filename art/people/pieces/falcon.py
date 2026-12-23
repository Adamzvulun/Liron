"""The falconer's glove on the hand on the viewer's right, and the falcon perched on it."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(hawk_eye=dict(color='#22140E'),hawk_glove=dict(color='#8A5530'),hawk_body=dict(color='#B89A6A'),hawk_wing=dict(color='#6A4A2A'),hawk_head=dict(color='#7A6A58'),
    hawk_chest=dict(color='#EBDDBE'),hawk_beak=dict(color='#E8A93A'))
def held(x,y=-.16):
    m.limb([(x-.01,y+.09,.99),(x,y+.02,.86),(x+.03,y-.03,.75)],[.11,.12,.1],'hawk_glove')
    with m.at(x=x+.14,y=y-.05,z=.86,k=1.3): with_bird()
def with_bird():
    c,y=0,0
    m.limb([(c-.01,y+.05,.18),(c-.08,y+.09,-.06)],[.06,.045],'hawk_wing',.8,flat=.4)
    m.loft([(.13,.055,.06,c,y),(.26,.12,.11,c,y),(.40,.11,.1,c+.01,y),(.50,.06,.06,c+.02,y)],'hawk_body')
    m.wedge([(c-.06,y-.115,.41),(c+.08,y-.115,.41),(c,y-.125,.18),(c,y-.04,.34)],'hawk_chest',.4)
    for s in(-1,1): m.limb([(c+s*.1,y,.41),(c+s*.125,y+.02,.26),(c+s*.05,y+.07,.07)],[.045,.055,.012],'hawk_wing',.8,flat=.6)
    m.loft([(.47,.07,.07,c+.02,y),(.56,.09,.09,c+.02,y-.01),(.64,.045,.05,c+.02,y)],'hawk_head')
    m.wedge([(c+.07,y-.07,.59),(c+.07,y-.07,.51),(c+.11,y-.03,.57),(c+.14,y-.11,.50)],'hawk_beak',.6)
    for a in(-.025,.085): m.box(c+a,y-.105,.55,.028,.02,.034,m.place('hawk_eye'),0)
    for a in(-.04,.05): m.limb([(c+a,y-.05,.16),(c+a,y-.07,.07)],[.022,.022],'hawk_beak',.5)
def piece(): return {b:{v:dict(armR=shapes(built(v,lambda:held(.42*w),lambda:m.arm(1,w))[0])) for v in VIEWS} for b,w in m.BUILDS.items()}
