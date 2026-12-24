"""Gilded slippers: gold, the toes turned outward and curled up, a red stone on each."""
from _cloth import *

PLACES=dict(slippers_gold=dict(color='#EDB845'),slippers_edge=dict(color='#B07A2A'),slippers_gem=dict(color='#D0342C'))

def slipper(s,w,x,sit):
    foot(x,'skin',.008)
    i=newid(); foot(x,'slippers_gold',.015,.17,id=i)
    limb([(x,-.19,.07),(x+s*.07,-.31,.065),(x+s*.15,-.33,.12),(x+s*.19,-.28,.21)],[.085,.062,.038,.014],'slippers_gold',id=i)
    loft([(.16,.118,.145,x,-.012),(.195,.117,.127,x,-.006)],'slippers_edge',.6)
    loft([(.14,.02,.02,x,-.22),(.175,.042,.042,x,-.22),(.21,.015,.015,x,-.22)],'slippers_gem',.7)
def piece(): return footwear(slipper)
