"""Plum cloak: from the shoulders to the shins, closed with a gold clasp."""
import _headback as hb
PLACES=dict(cloakCloth=dict(color='#7C428C'),cloakFold=dict(color='#5E2E70'),clasp=dict(color='#FFD36B'))
def piece(): return hb.cloak('cloakCloth','cloakFold')
