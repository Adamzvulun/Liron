"""The beacon lens: a lit lens ringed in brass, held up by its handle in the hand on the viewer's right."""
import model as m
from _lean import VIEWS, built, shapes
import math
PLACES=dict(lens_brass=dict(color='#E9A93A'),lens_light=dict(color='#FFD36B'),lens_heart=dict(color='#FFF6D0'),lens_grip=dict(color='#8A5A20'))
def held(x,y=-.16,z=1.24):
    x+=.14
    def disc(r,d,c,lw): m.plate(x,y,z,[(r*math.cos(.6283*i),r*math.sin(.6283*i)) for i in range(10)],[],d,m.place(c),lw)
    m.limb([(x-.12,y,.74),(x-.02,y,z-.18)],[.04,.04],'lens_grip')
    disc(.24,.05,'lens_brass',1); disc(.2,.08,'lens_light',.6); disc(.09,.11,'lens_heart',.3)
def piece(): return {b:{v:dict(armR=shapes(built(v,lambda:held(.42*w),lambda:m.arm(1,w))[0])) for v in VIEWS} for b,w in m.BUILDS.items()}
