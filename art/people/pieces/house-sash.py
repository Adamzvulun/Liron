"""The sash of the house: red, over the left shoulder, knotted and tasseled at the right hip."""
from _cloth import *

PLACES=dict(**GOLD,sash_red=dict(color='#C23C30'))
KNOT=up(.2)

def sash(w):
    for side in(-1,1): band(w,KNOT,up(.93),'sash_red',-.22*w,.21*w,half=.085,half1=.075,side=side,lw=.9)
    i=newid()
    for k in range(5):
        t=(k+.5)/5.4; z=KNOT+(up(.93)-KNOT)*t; stud(w,w*(-.22+.43*t),z,.016,'wear_gold',id=i)
    x=-.24*w; y=-depth(KNOT,w)-.03; j=newid()
    for dx in(-.06,0,.06): limb([(x,y,KNOT),(x+dx*.7,y-.02,KNOT-.14),(x+dx,y-.02,KNOT-.27)],[.02,.016,.026],'wear_gold',.6,id=j)
    loft([(KNOT-.06,.045,.03,x,y),(KNOT,.075,.04,x,y),(KNOT+.06,.045,.03,x,y)],'sash_red')
def piece():
    def one(w):
        torso=lambda:m.torso(w)     # no shell all round: the body hides what is on its far side
        out=parts(dict(body=lambda:sash(w)),torso); out['sit']=dict(body=sitting_body(lambda:sash(w),torso)); return out
    return pieces(one)
