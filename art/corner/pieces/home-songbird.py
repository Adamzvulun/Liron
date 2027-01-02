"""The clockwork songbird on its stand (#1957). Singing, its wings and tail are up and its beak open."""
import math
from toon import at,ball,box,lathe,tube,R
from _models import WOOD,DARK,GOLD,TEAL,RED,diamonds,limb,loft,wedge

STATES=('singing',)

def piece(state=None):
    with at(0,0,0,35): bird(state=='singing')   # side on, as in the sample

def bird(on):
    lathe(0,0,0,[(.34,0),(.34,.06),(.12,.14),(.05,.24),(.045,1.0),(.12,1.06),(.3,1.12),(.3,1.2),(.1,1.22)],GOLD,20); box(0,0,1.2,.5,.36,.2,WOOD); box(0,0,1.4,.56,.42,.05,DARK); diamonds(-.22,.22,1.3,-.186,.05,('#F3E6CE',),4); tube([(.25,0,1.3),(.36,0,1.3),(.36,0,1.2)],.018,'#3B2A20',lw=.3)
    for i in range(10): a=R(36*i+8); limb([(0,0,1.45),(.2*math.cos(a),.16*math.sin(a),1.52),(.33*math.cos(a),.26*math.sin(a),1.47)],[.02,.05,.01],'#4F8038',.5,flat=.4)
    c='#E0A03A'
    with at(0,-.02,1.52,-20,1.5):
        for s in(-1,1): tube([(s*.05,0,0),(s*.05,0,.1)],.012,GOLD,lw=.3,n=6)
        limb([(-.17,0,.14),(-.02,0,.18),(.12,0,.27)],[.06,.12,.09],c); loft([(.27,.08,.075,.13,0),(.36,.095,.09,.15,0),(.45,.05,.05,.15,0)],c); limb([(-.16,0,.16),(-.38,0,.28 if on else .1)],[.05,.035],RED,flat=.4)
        for s in(-1,1): limb([(.08,s*.1,.24),(-.06,s*(.26 if on else .13),.34 if on else .2),(-.2,s*(.36 if on else .1),.42 if on else .14)],[.04,.07,.015],TEAL,.7,flat=.4); box(.17,s*.09,.36,.03,.02,.035,'#22140E',0)
        wedge([(.22,-.03,.38),(.22,.03,.38),(.33,0,.42 if on else .36),(.22,0,.33)],GOLD,.5); wedge([(.22,-.025,.34),(.22,.025,.34),(.31,0,.27 if on else .345),(.22,0,.31)],GOLD,.4)
        for z,x in((.2,0),(.24,.04)): ball(x,-.115,z,.014,'#F3E6CE',lw=0,n=6)
