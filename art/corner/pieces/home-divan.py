"""The long divan (#1908): a corner seat, its long run along the back and a short one down the
left, with embroidered cushions."""
import math
from toon import at,box,add,lathe,plate,rect,cyl
from _models import WOOD,DARK,GOLD,TEAL

VIOLET,PEARL,RED='#7A5A9C','#F3E6CE','#A8382E'

def pillow(c,c2):
    """an upright cushion, thick in the middle, its back toward +y"""
    def ring(k,yy):
        q=[]
        for i in range(32):
            a=2*math.pi*(i+.5)/32; C,S=math.cos(a),math.sin(a); f=lambda t:math.copysign(abs(t)**.5,t)
            q.append((k*.31*f(C),yy,.26+k*.26*f(S)))
        return q
    n=12; rs=[ring(max(.02,math.sin(math.pi*j/n)**.8),-.15*math.cos(math.pi*j/n)) for j in range(n+1)]
    add([p for r in rs for p in r],[(j*32+i,j*32+(i+1)%32,(j+1)*32+(i+1)%32,(j+1)*32+i) for j in range(n) for i in range(32)],c,smooth=True)
    for k,cc,y in((.19,c2,-.165),(.09,c,-.18)): plate(0,y,.26,[(-k,0),(0,-k),(k,0),(0,k)],[],.012,cc,.3)

def run(l,x,y,rz):
    with at(x,y,0,rz):
        box(0,0,0,l,1.0,.2,DARK); plate(0,-.51,.03,rect(0,0,l-.1,.13),[],.02,WOOD,.6); box(0,0,.2,l,1.0,.34,RED)
        for i in range(int(l/.42)): box(-l/2+.21+.42*i,-.506,.2,.05,.02,.34,GOLD,0)
        box(0,-.02,.54,l-.1,.84,.005,'#C8453A',.5)

def piece(state=None):
    L=4.2
    run(L,0,.72,0); run(1.5,-L/2+.5,-.53,90)
    P=[(TEAL,GOLD),(GOLD,RED),(VIOLET,PEARL),(PEARL,RED),(TEAL,PEARL),(GOLD,VIOLET)]
    for i in range(6):
        with at(-L/2+.5+.65*i,.98,.55,0,1,-12): pillow(*P[i])
    for i in range(2):
        with at(-L/2+.24,-.16-.66*i,.55,90,1,-12): pillow(*P[(i+2)%6])
    cyl(L/2-.18,.52,.72,.17,.9,VIOLET,rot=(90,0,0),n=14)
