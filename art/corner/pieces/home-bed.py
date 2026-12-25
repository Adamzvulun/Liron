"""The bed, as in the approved picture (art/rooms.py), a little shorter to stay on its squares, its
headboard low enough to leave a letterbox beside it in sight."""
from toon import at,box
from _models import WOOD,DARK,TEAL,CREAM

def piece(state=None):
    with at(0,0,0,90):   # modeled lying along x, its headboard on +x
        box(0,0,.1,3.1,2.2,.42,'#7A4A28')
        box(0,0,.5,3.0,2.1,.3,CREAM); box(-.47,0,.55,2.12,2.24,.33,TEAL)
        for x in(-1.13,-.47,.19): box(x,0,.885,.03,2.1,.004,'#7CC3C6',0)
        for y in(-.65,0,.65): box(-.47,y,.885,1.98,.03,.004,'#7CC3C6',0)
        box(1.06,0,.8,.58,1.6,.24,'#FFF8E6')
        box(1.61,0,0,.18,2.36,1.4,WOOD); box(1.6,0,1.4,.26,2.46,.14,DARK)
        box(-1.6,0,0,.16,2.35,.95,WOOD); box(-1.6,0,.95,.26,2.45,.12,DARK)
