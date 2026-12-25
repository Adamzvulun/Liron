"""A plain wooden chair, a red pad on its back; from behind, the gap under the back shows the seat."""
from toon import box,plate,rect
from _models import WOOD,DARK,PALE,RED

def piece(state=None):
    for x in(-.28,.28):
        box(x,-.25,0,.1,.1,.56,DARK)
        box(x,.27,0,.1,.1,1.5,DARK)
        box(x,.01,.24,.06,.44,.07,DARK,.7)
    box(0,-.02,.56,.68,.66,.11,WOOD)
    box(0,.27,.92,.46,.07,.46,PALE,.8)
    plate(0,.21,.96,rect(0,0,.44,.38),[],.02,RED,.8)
    box(0,.27,1.36,.74,.13,.17,WOOD)
