"""The canopy bed (#1908): four turned posts, a violet cloth roof and a cloth of stars, its
headboard at the back."""
import math
from toon import at,box,add,lathe,plate,beam,tint
from _models import WOOD,DARK,GOLD,CREAM

VIOLET,PEARL='#7A5A9C','#F3E6CE'
STAR=[((.13 if i%2==0 else .058)*math.sin(math.pi*i/4),(.13 if i%2==0 else .058)*math.cos(math.pi*i/4)) for i in range(8)][::-1]

def star(x,y,z):
    n=len(STAR); add([(x+a,y+b,z+.004) for a,b in STAR]+[(x+a,y+b,z) for a,b in STAR],[tuple(range(n))[::-1]]+[(i+n,(i+1)%n+n,(i+1)%n,i) for i in range(n)],'#E9C46A',.2)

def fringe(i):
    plate(0,0,0,[(-.15,.42),(-.15,.1),(0,0),(.15,.1),(.15,.42)],[],.02,(VIOLET,GOLD)[i%2],.6)

def piece(state=None):
    w,d=3.1,3.1
    for x in(-w/2,w/2):
        for y in(-d/2,d/2):
            box(x,y,0,.2,.2,.16,DARK); lathe(x,y,.16,[(.07,0),(.11,.2),(.07,.5),(.09,.9),(.06,1.4),(.09,1.9),(.06,2.45)],WOOD,12)
    box(0,0,.16,w,d,.36,'#7A4A28'); box(0,0,.52,w-.1,d-.1,.26,CREAM); box(0,-.35,.56,w-.02,d-.72,.27,VIOLET); box(0,-d/2+.22,.565,w,.12,.275,GOLD,.6)
    for i in range(5):
        for j in range(4): star(-1.1+.55*i,-1.12+.55*j,.832)
    for s in(-1,1): box(s*.7,d/2-.42,.78,1.15,.6,.2,'#FFF6E2')
    plate(0,d/2-.05,.5,[(-w/2,0),(w/2,0),(w/2,1.0),(w*.25,1.25),(0,1.45),(-w*.25,1.25),(-w/2,1.0)],[],.12,WOOD)
    for i in range(9): plate(-w/2+.2+(w-.4)*(i+.5)/9,d/2-.13,1.35,[(-.1,0),(0,-.1),(.1,0),(0,.1)],[],.012,(PEARL,GOLD)[i%2],.3)
    for a,b in(((-w/2,-d/2),(w/2,-d/2)),((-w/2,d/2),(w/2,d/2)),((-w/2,-d/2),(-w/2,d/2)),((w/2,-d/2),(w/2,d/2))): beam((*a,2.66),(*b,2.66),.16,DARK)
    # the cloth roof, hung in a shallow tent, and a short fringe
    zz=lambda x:2.74+.34*(1-(2*x/w)**2)
    for i in range(8):
        x0,x1=-w/2+w*i/8,-w/2+w*(i+1)/8
        add([(x0,-d/2,zz(x0)),(x1,-d/2,zz(x1)),(x1,d/2,zz(x1)),(x0,d/2,zz(x0))],[(0,1,2,3)],tint(VIOLET,(1.08,.96)[i%2]),.4)
    for y in(-d/2,d/2): plate(0,y,0,[(-w/2,2.7),(w/2,2.7)]+[(w/2-w*j/8,zz(w/2-w*j/8)) for j in range(9)],[],.03,tint(VIOLET,.9),.6)
    for i in range(10):
        with at(-w/2+w*(i+.5)/10,-d/2-.1,2.3): fringe(i)
        with at(w/2+.1,-d/2+d*(i+.5)/10,2.3,90): fringe(i)
    # the curtains, tied back at three posts
    for x,y in((-w/2,-d/2),(w/2,-d/2),(w/2,d/2)):
        lathe(x,y,.7,[(.17,0),(.09,.55),(.15,1.0),(.2,1.9)],tint(VIOLET,1.05),14,s=(1,.8,1)); lathe(x,y,1.18,[(.14,0),(.14,.12)],GOLD,12,lw=.6)
