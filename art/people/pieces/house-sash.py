"""The sash of the house: red, over the left shoulder, knotted and tasseled at the right hip."""
from _cloth import *

PLACES=dict(**GOLD,sash_red=dict(color='#C23C30'))
KNOT=up(.2)

def surface(x,w):
    """the shirt's shoulder at x: its height, and its half depth there"""
    t=min(1,max(0,(.29*w-x)/(.29*w-.12))); return up(.93)+(TOP-up(.93))*t,.17-.05*t
def strap(w):
    """one strip from the hip up the chest, over the left shoulder and down the back"""
    way=[]                                     # (x, half width, z, y); z is None on top of the shoulder
    for z in(KNOT,up(.25),up(.7),up(.93)):
        t=(z-KNOT)/(up(.93)-KNOT); way.append((-.22*w+.43*w*t,.085-.01*t,z,-(depth(z,w)+.004)))
    top=way[-1][:2]
    # behind, it ends at the side of the waist and no further out, or it lies over the hand
    pull=max(0,.22*w+.11-at_height(KNOT,w,1))
    way=way+[(*top,None,-1),(*top,None,1)]+[(x+pull*(up(.93)-z)/(up(.93)-KNOT),h,z,-y) for x,h,z,y in reversed(way)]
    def point(x,z,y):
        if z is not None: return Vector((x,y,z))
        high,deep=surface(x,w); return Vector((x,y*(deep+.004),high+.012))
    pts=[point(x,z,y) for x,_,z,y in way]; side=Vector((1,0,0)); v=[]
    for k,(x,half,z,y) in enumerate(way):
        inward=(pts[min(k+1,len(way)-1)]-pts[max(k-1,0)]).cross(side).normalized()
        for a,b in m.ring(half,.014,m.CH): v.append(tuple(point(x+a,z,y)+inward*b))
    m.skin_of(v,len(way),'sash_red',.9,None)

def sash(w,tassels=True):
    strap(w)
    i=newid()
    for k in range(5):
        t=(k+.5)/5.4; z=KNOT+(up(.93)-KNOT)*t; stud(w,w*(-.22+.43*t),z,.016,'wear_gold',id=i)
    x=-.24*w; y=-depth(KNOT,w)-.03; j=newid()
    for dx in(-.06,0,.06) if tassels else(): limb([(x,y,KNOT),(x+dx*.7,y-.02,KNOT-.14),(x+dx,y-.02,KNOT-.27)],[.02,.016,.026],'wear_gold',.6,id=j)
    loft([(KNOT-.06,.045,.03,x,y),(KNOT,.075,.04,x,y),(KNOT+.06,.045,.03,x,y)],'sash_red')
def piece():
    def one(w):
        torso=lambda:m.torso(w)     # no shell all round: the body hides what is on its far side
        out=parts(dict(body=lambda:sash(w)),torso)
        # seated, the thigh covers the tassels but for a loose scrap, so they are left off
        out['sit']=dict(body=sitting_body(lambda:sash(w,False),torso)); return out
    return pieces(one)
