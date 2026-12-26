"""The Guild of Signalers' banner: teal, cut to two points, the beacon tower with its light going out."""
import math
from toon import plate,tube,ball,rect,arch,R
from _models import GOLD

def piece(state=None):
    tube([(-.34,-.06,.86),(.34,-.06,.86)],.03,GOLD,lw=.8); [ball(s*.345,-.06,.86,.045,GOLD,lw=.8) for s in(-1,1)]
    foot=lambda a,b,c,t:[(-a,b),(0,c),(a,b),(a,t),(-a,t)]
    plate(0,-.04,0,foot(.325,-.92,-.66,.85),[],.04,'#1F6E78')
    plate(0,-.085,0,foot(.275,-.79,-.575,.78),[foot(.243,-.72,-.53,.745)],.004,GOLD,0)
    sign=lambda z,out,c,lw=.6: plate(0,-.09,z,out,[],.004,c,lw)
    sign(-.42,[(-.17,0),(.17,0),(.12,.6),(-.12,.6)],GOLD); plate(0,-.095,-.42,arch(0,0,.13,.22),[],.004,'#3B2418',0)
    plate(0,-.095,-.13,[(-.142,0),(.142,0),(.134,.1),(-.134,.1)],[],.004,'#C8453A',.5)
    sign(.18,rect(0,0,.28,.07),GOLD); sign(.25,rect(0,0,.18,.17),'#FFF3C8'); sign(.42,[(-.135,0),(.135,0),(0,.19)],GOLD)
    for s in(-1,1): tube([(s*(.075+.115*math.cos(R(a))),-.1,.335+.15*math.sin(R(a))) for a in range(-50,51,10)],.017,'#FFF3C8',lw=0)
