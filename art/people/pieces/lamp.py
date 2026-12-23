"""The brass signal lamp, hanging lit from the hand on the viewer's right."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(lamp_brass=dict(color='#E9A93A'),lamp_iron=dict(color='#3B2A20'),lamp_glow=dict(color='#FFE08A'))
def held(x,y=-.15):
    x+=.04
    m.limb([(x,y,.78),(x,y,.66)],[.022,.022],'lamp_iron',.6)
    m.toon.lathe(x,y,.57,[(.2,0),(.035,.13)],m.place('lamp_brass'),4,smooth=False)
    m.box(x,y,.32,.21,.21,.25,m.place('lamp_glow'),.8,1.6); m.box(x,y,.32,.035,.23,.25,m.place('lamp_brass'),.6)
    m.box(x,y,.25,.29,.27,.07,m.place('lamp_brass'))
def piece(): return {b:{v:dict(armR=shapes(built(v,lambda:held(.42*w),lambda:m.arm(1,w))[0])) for v in VIEWS} for b,w in m.BUILDS.items()}
