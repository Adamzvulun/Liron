"""Leather sandals: bare feet on a brown sole, two straps over each and one at the ankle."""
from _cloth import *

PLACES=dict(sandals_sole=dict(color='#5A3418'),sandals_strap=dict(color='#8A5530'))

def sandal(s,w,x,sit):
    foot(x,'skin',.008)
    foot(x,'sandals_sole',.024,.04)
    i=newid()
    for t in(-1,1):
        limb([(x+t*.122,-.16,.045),(x+t*.06,-.205,.155),(x-t*.04,-.225,.17),(x-t*.122,-.235,.045)],[.022]*4,'sandals_strap',.5,id=i)
    loft([(.165,.118,.145,x,-.008),(.2,.118,.135,x,-.004)],'sandals_strap',.6)
def piece(): return footwear(sandal)
