"""The bookcase, three shelves of books in it (after art/rooms.py's shelf_case), its back to the wall."""
from toon import at,box
from _models import WOOD,DARK,TEAL,RED,GOLD

PURPLE,PAPER,DEEP='#7A5A9C','#EBD9AE','#1F6E78'
ROWS=(((RED,.15,.4),(GOLD,.11,.34),(TEAL,.15,.44),(DEEP,.15,.44),(PURPLE,.12,.36),(None,.2),(RED,.16,.4),(PAPER,.11,.33),(TEAL,.15,.42)),
      ((TEAL,.12,.36),(PURPLE,.16,.44),(PURPLE,.16,.44),(PAPER,.11,.35),(RED,.15,.41),(GOLD,.13,.37),(DEEP,.16,.43),(None,.24)),
      ((GOLD,.14,.4),(DEEP,.12,.35),(RED,.16,.44),(RED,.16,.44),(None,.24),(TEAL,.14,.38),(GOLD,.11,.34),(PURPLE,.16,.42)))

def piece(state=None):
    w,h,d,t=1.62,2.02,.54,.1; rh=(h-.14)/3
    with at(0,.13):
        box(0,d/2-.03,0,w,.06,h,'#4A2E1E')
        for s in(-1,1): box(s*(w-t)/2,-.03,0,t,d-.06,h,WOOD)
        box(0,-.02,h,w+.1,d+.08,.13,DARK); box(0,-.03,0,w-2*t,d-.06,.14,WOOD,.8)
        for r,row in enumerate(ROWS):
            z=.14+r*rh; x=-w/2+t+.02
            if r: box(0,-.03,z-.07,w-2*t,d-.06,.07,WOOD,.8)
            for c,bw,*bh in row:
                if c: box(x+bw/2,-.06,z,bw,.34,bh[0],c,.6)
                x+=bw+.012
