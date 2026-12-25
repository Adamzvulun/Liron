"""The night watch's iron lantern with its cold, clear light, hanging from the hand on the viewer's right."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(night_iron=dict(color='#484854'),night_light=dict(color='#CDE6FF'))
def held(x,y=-.15):
    x+=.05; iron=m.place('night_iron')
    m.limb([(x-.07,y,.69),(x-.045,y,.77),(x+.045,y,.77),(x+.07,y,.69)],[.018]*4,'night_iron',.6)
    m.toon.lathe(x,y,.6,[(.2,0),(.09,.11)],iron,6,smooth=False)
    m.box(x,y,.29,.23,.23,.31,m.place('night_light'),.8,1.6)
    for a in(-.055,.055): m.box(x+a,y-.12,.29,.025,.025,.31,iron,.5); m.box(x+a,y+.12,.29,.025,.025,.31,iron,.5)
    m.box(x,y,.22,.3,.28,.07,iron)
def piece(): return {b:{v:dict(armR=shapes(built(v,lambda:held(.42*w),lambda:m.arm(1,w))[0])) for v in VIEWS} for b,w in m.BUILDS.items()}
