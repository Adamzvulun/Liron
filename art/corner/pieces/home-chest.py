"""The travel chest, as in the approved picture (art/rooms.py)."""
import math
from toon import at,box,add
from _models import GOLD,disc

def piece(state=None):
    w,d=1.7,1.05
    box(0,0,0,w,d,.72,'#8A5530')
    half=[math.pi*i/8 for i in range(9)]
    with at(0,0,.72): add([(sx*w/2,-d/2*math.cos(a),d*.38*math.sin(a)) for sx in(-1,1) for a in half],[(i,9+i,10+i,1+i) for i in range(8)]+[tuple(range(9)),tuple(range(17,8,-1))],'#A5683A')
    for x in(-w*.32,w*.32):
        box(x,0,0,.16,d+.05,.73,GOLD,.7)
        add([(x+t,-(d/2+.025)*math.cos(a),.72+(d*.38+.03)*math.sin(a)) for t in(-.08,.08) for a in half],[(i,9+i,10+i,1+i) for i in range(8)],GOLD,.7)
    box(0,-d/2-.04,.5,.26,.08,.32,GOLD,.8); disc(0,-d/2-.09,.66,.05,.02,'#3B2418',0)
