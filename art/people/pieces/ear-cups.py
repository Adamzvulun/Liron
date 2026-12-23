"""Listener's ear-cups: two big brass cups on a leather band."""
import model as m, _headback as hb
PLACES=dict({'ear-cupsLeather':dict(color='#8A5530'),'ear-cupsBrass':dict(color='#E9A93A'),'ear-cupsPad':dict(color='#5A3418')})
L,B,P=PLACES
def cups(s,_):
    m.limb([(s*.27,0,.36),(s*.35,0,.36)],[.14,.14],P,.8,ch=.3)
    m.limb([(s*.34,0,.36),(s*.41,0,.36),(s*.435,0,.36)],[.155,.13,.07],B,ch=.3)
    m.limb([(s*.43,0,.36),(s*.455,0,.36)],[.045,.035],P,.5,ch=.3)
def piece(): return hb.hat(hb.phones(L,cups,.045,None),covers=False)
