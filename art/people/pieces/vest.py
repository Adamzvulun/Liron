"""The embroidered vest: two dark red panels, open over the linen shirt, stitched in gold."""
from _cloth import *

PLACES=dict(**GOLD,vest_cloth=dict(color='#7A3434'))

def vest(w):
    shell(w,'vest_cloth')
    band(w,HEM,TOP,'shirt',half=.065,half1=.085); hoop_z=up(.22)
    band(w,hoop_z,hoop_z+.1,'belt',half=.068); stud(w,0,hoop_z+.05,.055,'wear_gold')
    i=newid()
    for s in(-1,1):
        band(w,HEM+.01,up(.92),'wear_gold',s*.092,s*.108,half=.012,lw=0,id=i)
        for k in range(5): stud(w,s*.19*w,up(.14)+k*.13,.017,'wear_gold',id=i)
    hoop(w,HEM,HEM+.04,'wear_gold',.6,.008)
def piece():
    def one(w):
        out=parts(dict(body=lambda:vest(w)),neck); out['sit']=dict(body=sitting_body(lambda:vest(w))); return out
    return pieces(one)
