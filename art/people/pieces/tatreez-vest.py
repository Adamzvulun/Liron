"""The local's tatreez vest: black, open over the linen shirt, with rows of red cross-stitch."""
from _cloth import *

PLACES=dict(tatreez_black=dict(color='#2E272D'),tatreez_red=dict(color='#D8303A'))

def cross(w,x,z,side,i):
    for t in(-1,1): band(w,z-.036,z+.036,'tatreez_red',x-t*.032,x+t*.032,half=.012,side=side,lw=0,id=i)
def vest(w):
    shell(w,'tatreez_black')
    band(w,HEM,TOP,'shirt',half=.05,half1=.08); hoop_z=up(.22)
    band(w,hoop_z,hoop_z+.1,'belt',half=.052); box(0,-depth(hoop_z,w)-.014,hoop_z,.09,.025,.1,m.place('buckle'),.5)
    i=newid()
    for s in(-1,1):
        band(w,HEM+.01,up(.92),'tatreez_red',s*.072,s*.102,half=.012,lw=0,id=i)
        for k in range(4): cross(w,s*.17*w,up(.16)+k*.155,-1,i)
    for k in range(-2,3): cross(w,k*.11*w,up(.34),1,i); cross(w,k*.11*w,up(.72),1,i)
    hoop(w,HEM,HEM+.045,'tatreez_red',.6,.008)
def piece():
    def one(w):
        out=parts(dict(body=lambda:vest(w)),neck); out['sit']=dict(body=sitting_body(lambda:vest(w))); return out
    return pieces(one)
