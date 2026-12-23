"""The cut the guildmaster's and the operator's coats share."""
from _cloth import *

FLARE,LOW=.43,.34
def coat(cloth,dark,spark=None):
    def upper(w,hem=HEM,flare=0):
        shell(w,cloth,hem,flare)
        band(w,up(.2),TOP,'wear_gold',half=.028,flare=flare,hem=hem)
        band(w,up(.68),TOP,'shirt',half=.006,half1=.055)
        for s in(-1,1): band(w,up(.66),TOP,'wear_gold',0,s*.068,half=.016,half1=.024,lw=0)
        i=newid()
        for t in(.28,.47,.66): stud(w,.085,up(t),.032,'wear_gold',id=i)
        if spark:
            j=newid()
            for a,b in(((-.14,up(.62)),(-.22,up(.57))),((-.22,up(.57)),(-.14,up(.57))),((-.14,up(.57)),(-.23,up(.43)))):
                (x0,z0),(x1,z1)=sorted((a,b),key=lambda p:p[1]); z1=max(z1,z0+.03)
                band(w,z0,z1,spark,x0*w,x1*w,half=.022,lw=0,id=j)
    def one(w):
        def body():
            upper(w,LOW,FLARE); k=dict(flare=FLARE,hem=LOW)
            band(w,LOW+.05,up(.2),'wear_gold',half=.028,lw=0,**k)
            band(w,LOW,HEM-.14,dark,half=.075,half1=.004,side=1,lw=0,**k)
            hoop(w,LOW,LOW+.07,'wear_gold',.6,**k)
        def shoulder(s,w):
            a,mid,e,h,d=arm_points(s,w); limb([a+(mid-a)*.25,a+(mid-a)*.8],[.118,.132],'wear_gold',.6)
        out=merged(parts(dict(body=body),neck),sleeves(w,cloth,'wear_gold',shoulder))
        out['sit']=dict(body=sitting_body(lambda:upper(w)),legR=lap(w,cloth,LOW-.04,'wear_gold'))
        return out
    return pieces(one)
