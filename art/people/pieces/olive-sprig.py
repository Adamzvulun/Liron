"""A neighbor's olive sprig, silver-green leaves and two olives, in the hand on the viewer's right."""
import model as m
from _lean import VIEWS, built, shapes
PLACES=dict(sprig_twig=dict(color='#7A5A3A'),sprig_leaf=dict(color='#8FA878'),sprig_olive=dict(color='#4A5A28'))
def held(x,y=-.17):
    x+=.02
    m.limb([(x,y,.7),(x+.1,y,1.0),(x+.09,y,1.38)],[.024,.02,.012],'sprig_twig',.7)
    i=m.newid()
    for bx,bz,dx,dz in((.06,.9,.2,.07),(.1,1.04,-.17,.09),(.1,1.14,.19,.1),(.09,1.26,-.16,.11),(.09,1.33,.14,.14),(.09,1.37,-.02,.18)):
        m.limb([(x+bx,y,bz),(x+bx+dx*.5,y,bz+dz*.5),(x+bx+dx,y,bz+dz)],[.008,.055,.006],'sprig_leaf',.6,flat=.3,id=i)
    for a,z in((.19,.98),(.0,1.2)): m.loft([(z-.055,.03,.03,x+a,y-.03),(z,.052,.052,x+a,y-.03),(z+.055,.028,.028,x+a,y-.03)],'sprig_olive',.7)
def piece(): return {b:{v:dict(armR=shapes(built(v,lambda:held(.42*w),lambda:m.arm(1,w))[0])) for v in VIEWS} for b,w in m.BUILDS.items()}
