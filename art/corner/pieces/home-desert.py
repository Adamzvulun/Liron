"""The desert at night in a dark frame: a crescent over the dunes."""
import math
from toon import plate,rect,R
from _models import DARK,GOLD

def piece(state=None):
    w,h=.76,.74
    plate(0,-.035,0,rect(0,-h/2,w,h),[],.07,DARK)
    p,q=w/2-.08,h/2-.08
    plate(0,-.075,0,rect(0,-q,2*p,2*q),[],.01,'#3B2C66',.7)
    arc=lambda x,z,r,a,b,n=14:[(x+r*math.cos(R(a+(b-a)*i/n)),z+r*math.sin(R(a+(b-a)*i/n))) for i in range(n+1)]
    plate(.13,-.08,.1,arc(0,0,.115,-130,80)+arc(-.05,.035,.105,50,-100),[],.01,'#FFF3C8',0)
    for x,z in((-.2,.17),(-.06,.05),(-.04,.24)): plate(x,-.08,z,[(-.02,0),(0,-.02),(.02,0),(0,.02)],[],.01,'#FFF3C8',0)
    dune=lambda f,n=16:[(-p,-q),(p,-q)]+[(p-2*p*i/n,f(1-i/n)) for i in range(n+1)]
    plate(0,-.085,0,dune(lambda t:-.13+.13*math.cos(math.pi*(t-.2)*1.3)),[],.01,'#C98A4C',.6)
    plate(0,-.095,0,dune(lambda t:-.18+.08*math.cos(math.pi*(t-.85)*1.4)),[],.01,GOLD,.6)
