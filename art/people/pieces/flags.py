"""The signal flag, red and yellow, held up in the hand on the viewer's left."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(flag_red=dict(color='#C8302A'),flag_yellow=dict(color='#FFD36B'),flag_stick=dict(color='#C08A55'))
def held(x,y=-.14):
    m.limb([(x,y,.68),(x-.05,y,1.55)],[.026,.022],'flag_stick')
    a,b,c,d=(-.02,1.53),(-.42,1.51),(-.4,1.16),(0,1.19)
    m.plate(x-.04,y,0,[a,b,c],[],.035,m.place('flag_yellow')); m.plate(x-.04,y,0,[a,c,d],[],.035,m.place('flag_red'))
def piece(): return {b:{v:dict(armL=shapes(built(v,lambda:held(-.43*w),lambda:m.arm(-1,w))[0])) for v in VIEWS} for b,w in m.BUILDS.items()}
