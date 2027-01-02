"""The standing loom (#1908): a rug half woven on it, and three balls of wool."""
from toon import box,beam,lathe,cyl,plate,ball
from _models import WOOD,DARK,PALE,GOLD,TEAL,RED,IRON

PEARL,WEFT='#F3E6CE','#A8382E'
def diamonds(z,r,cs,n):
    for i in range(n): plate(-.92+1.84*(i+.5)/n,-.182-r*.05,z,[(-r,0),(0,-r),(r,0),(0,r)],[],.012,cs[i%len(cs)],.3)

def piece(state=None):
    w=2.2
    for s in(-1,1):
        box(s*w/2,0,0,.18,.2,2.75,WOOD); box(s*w/2,0,0,.24,.8,.14,DARK); beam((s*w/2,.36,.12),(s*w/2,.06,1.1),.1,DARK); lathe(s*w/2,0,2.75,[(.12,0),(.14,.08),(.02,.2)],GOLD,10,lw=.6)
    for z,r in((2.5,.12),(.5,.14)): cyl(-w/2-.14,0,z,r,w+.28,PALE,rot=(0,90,0),n=12)
    for i in range(32): box(-.92+1.84*i/31,-.13,.5,.016,.012,2.0,PEARL,0)
    z0=z=.56
    for c,h in((WEFT,.12),(IRON,.05),(GOLD,.07),(IRON,.05),(WEFT,.34),(IRON,.05),(PEARL,.06),(TEAL,.2),(PEARL,.06),(IRON,.05),(WEFT,.12)):
        box(0,-.15,z,1.9,.05,h,c,.35); z+=h
    diamonds(z0+.46,.14,(GOLD,PEARL),7); diamonds(z0+.46,.07,(IRON,WEFT),7); diamonds(z0+.84,.075,(PEARL,),12)
    box(.15,-.2,z+.02,1.5,.06,.05,PALE,.7); box(0,-.16,1.95,2.0,.1,.08,DARK,.8)
    for i,c in enumerate((RED,TEAL,GOLD)): ball(-.6+.34*i,-.3,.13,.12,c,lw=.7,n=12)
