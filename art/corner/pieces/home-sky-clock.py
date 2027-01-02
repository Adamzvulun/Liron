"""The brass sky clock (#1957): a sun on a stem and four planets, each on its ring. The app lays the
planets by the hour (#1958), so each is also a picture of its own."""
import math
from toon import at,lathe,tube,ball,R
from _models import GOLD,TEAL,RED

# ring's radius and height, where it rests (degrees on the screen), the planet's size and color
PLANETS=((.42,1.42,205,.07,'#C98A5A'),(.66,1.3,85,.11,TEAL),(.94,1.18,325,.09,RED),(1.22,1.06,155,.17,'#D9A24A'))
PARTS={'bare':None,'over':None,'planets':4}
QUALITY={'room':35,'bare':36,'over':35}   # thin rings: to stay within 12 kB
PEARL='#F3E6CE'

def arc(r,z,a0,a1):
    """a piece of a ring between two screen angles: screen angle a is the model's 45-a"""
    return tube([(r*math.cos(R(45-a)),r*math.sin(R(45-a)),z) for a in range(a0,a1+1,10)],.017,GOLD,lw=0,n=6)

def body():
    """gives what stands in front of a planet on the far side of its ring"""
    stem=lathe(0,0,0,[(.52,0),(.52,.07),(.4,.12),(.12,.24),(.08,.7),(.14,.78),(.34,.86),(.36,.95),(.06,.96),(.04,1.55)],GOLD,24)
    sun=ball(0,0,1.62,.2,'#FFD36A',em=.35)
    front={stem,sun}
    for r,z,*_ in PLANETS: arc(r,z,180,360); front.add(arc(r,z,0,180))
    return front

def planet(i):
    """its post from the ring, at 0,0, and the ball on it"""
    r,z,a,s,c=PLANETS[i]; up=.14+s*.6
    tube([(0,0,0),(0,0,.12)],.018,GOLD,lw=.3,n=6); ball(0,0,up,s,c,lw=.7,n=16)
    if s>.15: tube([(s*1.65*math.cos(R(q)),s*1.65*math.sin(R(q)),up+s*.5*math.sin(R(q))) for q in range(0,361,20)],.022,PEARL,lw=.5,n=6)
    if c==TEAL: ball(.17,.03,up+.1,.035,PEARL,lw=.4,n=10)

def piece(state=None):
    body()
    for i,(r,z,a,*_) in enumerate(PLANETS):
        with at(r*math.cos(R(45-a)),r*math.sin(R(45-a)),z): planet(i)

def part(key,i):
    if key=='planets':
        r,z,a,*_=PLANETS[i]; planet(i); return dict(point=(0,0,0),lift=z,ring=r,rest=a)
    front=body()
    return dict(only=front) if key=='over' else {}
