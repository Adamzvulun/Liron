"""Indigo silks: straight and loose, a gold stripe down the outside of each leg."""
from _cloth import *

PLACES=dict(**GOLD,silks_indigo=dict(color='#4A55A8'))

def piece():
    def build(w):
        def stripes(pts,ws,s,i):
            for side in(-1,1): limb([(p[0]+s*v*.83,p[1]+side*v*.83,p[2]) for p,v in zip(map(Vector,pts),ws)],[.022]*len(ws),'wear_gold',0,id=i)
        def stand(s):
            a,k,f=standing_leg(s,w); ws=[.147*w,.132*w,.128]; limb([a,k,f],ws,'silks_indigo'); stripes([a,k,f],ws,s,newid())
        def sit(s):
            thigh,low,_=sitting_leg(s,w); i=newid(); j=newid(); tw,lw=[.147*w,.14*w,.126*w],[.126*w,.127*w,.128]
            limb(thigh,tw,'silks_indigo',id=i); limb(low,lw,'silks_indigo',id=i); stripes(thigh,tw,s,j); stripes(low,lw,s,j)
        return stand,sit
    return trousers(build,'silks_indigo')
