"""The harbor at dawn in a wooden frame: the sun on the water, a sail heading out."""
import math
from toon import plate,rect,tube,R
from _models import WOOD,TEAL,CREAM,RED

def piece(state=None):
    w,h=.76,.74
    plate(0,-.035,0,rect(0,-h/2,w,h),[],.07,WOOD)
    p,q=w/2-.08,h/2-.08
    plate(0,-.075,0,rect(0,-q,2*p,2*q),[],.01,'#F2B98A',.7)
    plate(-.13,-.08,-.02,[(.12*math.cos(R(a)),.12*math.sin(R(a))) for a in range(0,181,12)],[],.01,'#FFF3C8',.5)
    plate(0,-.085,0,rect(0,-q,2*p,q-.02),[],.01,TEAL,.6)
    for x,z,l in((-.2,-.1,.1),(-.1,-.2,.12),(.2,-.21,.09)): plate(x,-.09,z,rect(0,0,2*l,.022),[],.005,'#BFE0DA',0)
    plate(.1,-.095,-.1,[(-.13,.05),(-.09,-.03),(.1,-.03),(.15,.05)],[],.01,'#6E4326',.5)
    plate(.1,-.095,-.03,[(.0,0),(.14,0),(.0,.27)],[],.01,CREAM,.5); plate(.1,-.095,-.03,[(-.1,0),(-.025,0),(-.025,.2)],[],.01,RED,.5)
