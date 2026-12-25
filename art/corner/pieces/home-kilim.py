"""A flat-woven kilim: bands of red, teal and gold, a red zigzag down the middle, fringed at the ends."""
from toon import box,add
from _models import GOLD,CREAM

RED,TEAL='#A8382E','#2A6E78'   # the approved rug's

def piece(state=None):
    w=2.32
    box(0,0,0,w,1.6,.02,RED,.9)
    for y in(-.61,.61): box(0,y,.02,w,.17,.004,TEAL,.5)
    box(0,0,.02,w,.76,.004,GOLD,.5)
    n=12; t=.075; q=[(-w/2+.1+(w-.2)*i/n,.15 if i%2 else -.15) for i in range(n+1)]
    add([(x,y+s*t,.03) for s in(-1,1) for x,y in q],[(i,i+1,n+2+i,n+1+i) for i in range(n)],RED,0)
    for s in(-1,1): [box(s*(w/2+.08),-.72+1.44*i/10,0,.16,.05,.01,CREAM,.35) for i in range(11)]
