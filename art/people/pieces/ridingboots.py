"""Riding boots: tall and black, a brown band at the top and a gold buckle."""
from _cloth import *

PLACES=dict(**GOLD,riding_black=dict(color='#352A27'),riding_band=dict(color='#7A5A44'))

def boot(s,w,x,sit):
    a,top=shin(s,w,sit,.44 if sit else .52); i=newid()
    foot(x,'riding_black',id=i); limb([a,a.lerp(top,.5),top],[.114,.115*w,.117*w],'riding_black',id=i)
    limb([a.lerp(top,.88),top+(top-a)*.01],[.121*w,.122*w],'riding_band',.7)
    c=a.lerp(top,.56); r=.115*w
    box(c.x,c.y-r-.018,c.z-.04,.085,.03,.08,m.place('wear_gold'),.7)
def piece(): return footwear(boot)
