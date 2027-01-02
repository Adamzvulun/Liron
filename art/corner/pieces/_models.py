"""What several pieces of furniture use. Toon units: a square of the floor is U across."""
import math
from toon import Vector,add,plate,R

U=.87
WOOD,DARK,PALE,GOLD,TEAL,RED,CREAM='#A86E3C','#6E4326','#C98A4C','#F0B13C','#2A8C96','#C8453A','#FBEFD2'
IRON='#3B2A20'

def disc(x,y,z,r,d,c,lw=1): plate(x,y,0,[(r*math.cos(R(a)),z+r*math.sin(R(a))) for a in range(0,360,12)],[],d,c,lw)

def star(r,k=.42,n=5): return [((r if i%2==0 else r*k)*math.sin(math.pi*i/n),(r if i%2==0 else r*k)*math.cos(math.pi*i/n)) for i in range(2*n)][::-1]
def diamonds(x0,x1,z,y,r,cs,n,lw=.3):
    for i in range(n): plate(x0+(x1-x0)*(i+.5)/n,y,z,[(-r,0),(0,-r),(r,0),(0,r)],[],.012,cs[i%len(cs)],lw)

# The cut, eight-sided solids of art/people/model.py, in plain colors.
def _ring(w,d):
    e=.44*min(w,d); return [(w,-d+e),(w,d-e),(w-e,d),(-w+e,d),(-w,d-e),(-w,-d+e),(-w+e,-d),(w-e,-d)]
def _skin(v,n,c,lw):
    f=[(8*k+i,8*k+(i+1)%8,8*k+8+(i+1)%8,8*k+8+i) for k in range(n-1) for i in range(8)]
    return add(v,f+[tuple(range(8))[::-1],tuple(range(8*n-8,8*n))],c,lw)
def loft(rs,c,lw=1):
    """rs: rings (z, half width, half depth, x, y) from the bottom up"""
    return _skin([(a+x,b+y,z) for z,w,d,x,y in rs for a,b in _ring(w,d)],len(rs),c,lw)
def limb(pts,ws,c,lw=1,flat=1):
    """a bent limb through pts, half widths ws"""
    P=[Vector(p) for p in pts]; v=[]
    for i,p in enumerate(P):
        t=(P[min(i+1,len(P)-1)]-P[max(i-1,0)]).normalized(); s=Vector((0,1,0)) if abs(t.y)<.9 else Vector((0,0,1)); a=s.cross(t).normalized(); b=t.cross(a)
        v+=[tuple(p+a*x+b*y) for x,y in _ring(ws[i],ws[i]*flat)]
    return _skin(v,len(P),c,lw)
def wedge(p,c,lw=1):
    """a solid from 4 points"""
    a=[Vector(q) for q in p]; m=sum(a,Vector())/4; f=[]
    for t in((0,1,2),(0,1,3),(0,2,3),(1,2,3)):
        n=(a[t[1]]-a[t[0]]).cross(a[t[2]]-a[t[0]]); f.append(t if n.dot(a[t[0]]-m)>0 else t[::-1])
    return add([tuple(q) for q in a],f,c,lw)
