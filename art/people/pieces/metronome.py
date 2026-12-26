"""The brass metronome, its pendulum swung to one side, held out in the hand on the viewer's right."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(beat_brass=dict(color='#E9A93A'),beat_steel=dict(color='#D4D4DC'),beat_weight=dict(color='#5A3418'))
def held(x,y=-.2,z=.74):
    x+=.1
    m.loft([(z,.18,.12,x,y),(z+.07,.17,.11,x,y),(z+.48,.065,.06,x,y)],'beat_brass',ch=.1)
    m.box(x,y-.13,z+.08,.08,.04,.08,m.place('beat_weight'),.6)
    m.limb([(x,y-.13,z+.12),(x+.17,y-.13,z+.66)],[.022,.018],'beat_steel',.7)
    m.box(x+.11,y-.14,z+.43,.11,.05,.08,m.place('beat_weight'),.7,ry=17)
def piece(): return {b:{v:dict(armR=shapes(built(v,lambda:held(.42*w),lambda:m.arm(1,w))[0])) for v in VIEWS} for b,w in m.BUILDS.items()}
