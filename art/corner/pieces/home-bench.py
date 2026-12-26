"""A long bench: a thick plank on two broad legs, a rail between them."""
from toon import box
from _models import WOOD,DARK

def piece(state=None):
    for x in(-1.0,1.0): box(x,0,0,.14,.46,.5,DARK)
    box(0,0,.2,1.86,.09,.12,DARK,.8)
    box(0,0,.5,2.5,.62,.13,WOOD)
