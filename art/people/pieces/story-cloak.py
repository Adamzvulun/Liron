"""Storyteller's cloak: deep red, a gold hem."""
import _headback as hb
PLACES={'story-cloakCloth':dict(color='#A82C24'),'story-cloakFold':dict(color='#7A1814'),'story-cloakGold':dict(color='#FFD36B'),'clasp':dict(color='#FFD36B')}
C,F,G,_=PLACES
def trim(w,hem):
    z,hw,hd,y=hem
    hb.band(z+.035,hw,hd,y,G,w,.11)
def piece(): return hb.cloak(C,F,trim)
