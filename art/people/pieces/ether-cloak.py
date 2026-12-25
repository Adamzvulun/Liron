"""Cloak of the ether: pale as the night sky over the tower, with dots and dashes at the hem."""
import model as m, _headback as hb
PLACES={'ether-cloakCloth':dict(color='#D3E3F8'),'ether-cloakFold':dict(color='#8FB0D8'),'ether-cloakHem':dict(color='#3A4E78'),'ether-cloakMark':dict(color='#FFFFFF'),'clasp':dict(color='#FFD36B')}
C,F,H,M,_=PLACES
def trim(w,hem):
    z,hw,hd,y=hem
    hb.band(z+.03,hw,hd,y,H,w,.14)
    marks=m.newid()
    for side in(-1,1):
        for x,long in((-.36,0),(-.23,1),(-.05,0),(.07,0),(.22,1),(.37,0)):
            m.box(x*w,y+side*(hd+.022),z+.075,(.1 if long else .04)*w,.012,.05,m.place(M),0,id=marks)
def piece(): return hb.cloak(C,F,trim)
