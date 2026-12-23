"""The letterbox, as in the approved picture (art/rooms.py); with mail, a letter shows on its front."""
from toon import add,box,tint,tube
from _models import TEAL,CREAM

STATES=('mail',)

def piece(state=None):
    z=-.02   # above a bed's headboard
    box(0,-.16,z,.62,.26,.68,TEAL); box(0,-.16,z+.68,.73,.36,.12,tint(TEAL,.75)); box(0,-.295,z+.48,.42,.03,.07,'#2A1810',0)
    if state=='mail':
        add([(x,-.3,z+h) for x,h in((-.19,.1),(.19,.1),(.19,.35),(-.19,.35))],[(0,1,2,3)],CREAM,.6)
        tube([(-.19,-.31,z+.35),(0,-.31,z+.21),(.19,-.31,z+.35)],.014,'#7A4A28',lw=0)
