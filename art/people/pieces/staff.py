"""The walking staff, in the hand on the viewer's left; sitting, it stays planted on the ground."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(staff_wood=dict(color='#7A4A28'))
def held(x,y=-.14):
    m.limb([(x,y,0),(x,y,2.0)],[.038,.033],'staff_wood')
    m.limb([(x,y,1.97),(x-.03,y,2.11),(x-.12,y,2.11),(x-.15,y,2.02)],[.04,.038,.032,.024],'staff_wood')
def piece():
    out={}
    for b,w in m.BUILDS.items():
        x=-.42*w-.05
        def seated(w=w):
            with m.at(y=m.BACK,z=m.SEAT-m.LEG): m.arm(-1,w)
            m.sitting(-1,w)
        out[b]={v:dict(armL=shapes(built(v,lambda:held(x),lambda:m.arm(-1,w))[0])) for v in VIEWS}
        out[b]['sit']=dict(armL=shapes(built('front',lambda:held(x,m.BACK-.14),seated)[0]))
    return out
