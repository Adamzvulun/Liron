"""Copper-toe boots: brown leather to the calf, a strap at the top, a copper cap on each toe."""
from _cloth import *

PLACES=dict(boots_leather=dict(color='#8A4E2A'),boots_dark=dict(color='#4E2A14'),boots_copper=dict(color='#E8924E'))

def boot(s,w,x,sit):
    a,top=shin(s,w,sit,.39); i=newid()
    foot(x,'boots_leather',id=i); limb([a,top],[.114,.116*w],'boots_leather',id=i)
    limb([a.lerp(top,.86),top+(top-a)*.02],[.119*w,.12*w],'boots_dark',.7)
    loft([(0,.126,.07,x,-.23),(.075,.124,.066,x,-.228),(.14,.092,.04,x,-.18)],'boots_copper',.9)
def piece(): return footwear(boot)
