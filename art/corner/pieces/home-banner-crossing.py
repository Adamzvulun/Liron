"""The House of the Crossing's banner: red, cut to one point, an eight-pointed star over the coffee pot."""
import math
from toon import plate,tube,ball,rect
from _models import GOLD

def piece(state=None):
    tube([(-.34,-.06,.86),(.34,-.06,.86)],.03,GOLD,lw=.8); [ball(s*.345,-.06,.86,.045,GOLD,lw=.8) for s in(-1,1)]
    foot=lambda a,b,c,t:[(-a,b),(0,c),(a,b),(a,t),(-a,t)]
    plate(0,-.04,0,foot(.325,-.64,-.92,.85),[],.04,'#A8323A')
    plate(0,-.085,0,foot(.275,-.6,-.83,.78),[foot(.243,-.575,-.785,.745)],.004,GOLD,0)
    sign=lambda x,z,out,c=GOLD,lw=.6: plate(x,-.09,z,out,[],.004,c,lw)
    sign(0,.42,[((.205 if i%2==0 else .112)*math.sin(math.pi*i/8),(.205 if i%2==0 else .112)*math.cos(math.pi*i/8)) for i in range(16)][::-1])
    # the pot: handle, spout, body, lid and its knob
    tube([(-.06,-.09,-.1),(-.19,-.09,-.1),(-.19,-.09,-.32),(-.1,-.09,-.4)],.02,GOLD,lw=0)
    plate(0,-.086,-.5,[(.06,.07),(.13,.1),(.225,.4),(.155,.37)],[],.002,GOLD,.6)
    sign(-.01,-.5,[(-.1,0),(.1,0),(.135,.1),(.115,.2),(.065,.34),(-.065,.34),(-.115,.2),(-.135,.1)])
    sign(-.01,-.16,[(-.09,0),(.09,0),(.02,.12),(-.02,.12)]); sign(-.01,-.05,rect(0,0,.06,.06),GOLD,.5)
