"""The woven shawl: orange wool round the shoulders, its two ends down the front, striped and fringed."""
from _cloth import *

PLACES=dict(**GOLD,shawl_wool=dict(color='#CB7A3A'),shawl_stripe=dict(color='#6E2416'))
END=up(.2)

def shawl(w):
    i=newid()
    # the wrap is cloth behind only, so the front is open and whatever is worn under it shows
    loft([(up(.63),.35*w+.03,.12,0,.125),(up(.93),.29*w+.03,.1,0,.1),(TOP+.03,.15,.08,0,.07)],'shawl_wool',id=i)
    j=newid(); f=newid()
    for s in(-1,1):
        band(w,END,up(.66),'shawl_wool',s*.18*w,s*.2*w,half=.085*w,half1=.11*w,lw=1)
        # over the shoulder, from the hanging end up to the neck
        band(w,up(.66),up(.93),'shawl_wool',s*.2*w,s*(.16*w+.055),half=.11*w,half1=.16*w-.02,lw=1)
        band(w,up(.93),TOP+.03,'shawl_wool',s*(.16*w+.055),s*.115,half=.16*w-.02,half1=.04,lw=1)
        limb([(s*(.16*w+.06),-.13,up(.93)),(s*(.14*w+.05),0,TOP+.02),(s*(.16*w+.06),.1,up(.93))],[.09*w]*3,'shawl_wool',lw=1,id=i,flat=.5)
        for z in(END+.08,END+.19): band(w,z,z+.05,'shawl_stripe',s*.182*w,half=.09*w,lw=0,id=j,proud=.006)
        band(w,END+.14,END+.17,'wear_gold',s*.182*w,half=.088*w,lw=0,proud=.006)
        for k in(-1,0,1): box(s*.18*w+k*.05*w,-depth(END,w)-.015,END-.085,.022,.02,.085,m.place('shawl_wool'),.5,id=f)
    wedge([(-.3*w,.2,up(.66)),(.3*w,.2,up(.66)),(0,.245,up(.28)),(0,.14,up(.66))],'shawl_wool',id=i)
    for z,x in((up(.52),.17),(up(.64),.24)): band(w,z,z+.045,'shawl_stripe',0,half=x*w,side=1,lw=0,id=j)
def piece():
    def one(w):
        torso=lambda:m.torso(w)     # no shell all round: the body hides what is on its far side
        out=parts(dict(body=lambda:shawl(w)),torso); out['sit']=dict(body=sitting_body(lambda:shawl(w),torso)); return out
    return pieces(one)
