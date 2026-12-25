"""The cupboard, as in the approved picture (art/rooms.py), its two doors on the long side toward the room."""
from toon import at,ball,box,plate,rect
from _models import WOOD,DARK,PALE,GOLD

def piece(state=None):
    with at(0,0,0,90):   # modeled with its doors toward -y, which this turns to +x
        box(0,0,.1,1.6,.76,2.42,WOOD); box(0,0,0,1.68,.84,.14,DARK); box(0,0,2.5,1.76,.92,.16,DARK)
        for s in(-1,1):
            plate(s*.385,-.40,.27,rect(0,0,.7,2.1),[],.06,PALE,.9)
            for z,h in((.38,.8),(1.32,.93)): plate(s*.385,-.44,z,rect(0,0,.48,h),[],.04,WOOD,.7)
            ball(s*.1,-.5,1.25,.06,GOLD,lw=.7)
