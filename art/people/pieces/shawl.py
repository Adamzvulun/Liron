"""The woven shawl: orange wool round the shoulders, its two ends down the front, striped and fringed."""
from _cloth import *

PLACES=dict(**GOLD,shawl_wool=dict(color='#CB7A3A'),shawl_stripe=dict(color='#6E2416'))
END=up(.2)

def shawl(w):
    i=newid()
    loft([(up(.63),.35*w+.03,.245),(up(.93),.29*w+.03,.2),(TOP+.03,.15,.15)],'shawl_wool',id=i)
    band(w,up(.66),TOP+.03,'shirt',half=.004,half1=.1,lw=.8)
    j=newid(); f=newid()
    for s in(-1,1):
        band(w,END,up(.66),'shawl_wool',s*.17*w,s*.19*w,half=.085*w,half1=.11*w,lw=1)
        for z in(END+.08,END+.19): band(w,z,z+.05,'shawl_stripe',s*.172*w,half=.09*w,lw=0,id=j)
        band(w,END+.14,END+.17,'wear_gold',s*.172*w,half=.088*w,lw=0)
        for k in(-1,0,1): box(s*.17*w+k*.05*w,-depth(END,w)-.015,END-.085,.022,.02,.085,m.place('shawl_wool'),.5,id=f)
    wedge([(-.3*w,.2,up(.66)),(.3*w,.2,up(.66)),(0,.245,up(.28)),(0,.14,up(.66))],'shawl_wool',id=i)
    for z,x in((up(.52),.17),(up(.64),.24)): band(w,z,z+.045,'shawl_stripe',0,half=x*w,side=1,lw=0,id=j)
def piece():
    def one(w):
        torso=lambda:m.torso(w)     # no shell all round: the body hides what is on its far side
        out=parts(dict(body=lambda:shawl(w)),torso); out['sit']=dict(body=sitting_body(lambda:shawl(w),torso)); return out
    return pieces(one)
