"""A friend's coffee pot, the dallah: a tall brass pot with a long curved spout, by its handle in the hand on the viewer's right."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(pot_brass=dict(color='#E9A93A'),pot_dark=dict(color='#B07A2A'))
def held(x,y=-.19):
    c=x+.14
    m.loft([(.55,.11,.1,c,y),(.62,.15,.13,c,y),(.73,.14,.12,c,y),(.83,.075,.07,c,y),(.93,.11,.1,c,y)],'pot_brass')
    m.loft([(.93,.12,.11,c,y),(.97,.09,.085,c,y),(1.09,.02,.02,c,y)],'pot_dark')
    m.loft([(1.08,.015,.015,c,y),(1.13,.04,.04,c,y),(1.17,.008,.008,c,y)],'pot_brass',.6)
    m.limb([(c+.1,y,.68),(c+.2,y,.75),(c+.22,y,.89),(c+.3,y,.99)],[.05,.035,.026,.014],'pot_brass',.8)
    m.limb([(c-.08,y,.9),(x-.01,y,.88),(x-.01,y,.72),(c-.11,y,.66)],[.022]*4,'pot_dark',.7)
def piece(): return {b:{v:dict(armR=shapes(built(v,lambda:held(.42*w),lambda:m.arm(1,w))[0])) for v in VIEWS} for b,w in m.BUILDS.items()}
