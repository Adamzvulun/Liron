"""Signal master's cap: tower blue, a black visor, the gold spark on the front."""
import model as m, _headback as hb
PLACES=dict({'signal-capCloth':dict(color='#2F58B0'),'signal-capGold':dict(color='#FFD36B'),'signal-capVisor':dict(color='#1A2032')})
C,G,V=PLACES
def draw():
    m.loft([(.57,.305,.305,0,.015),(.74,.32,.32,0,.015),(.9,.37,.35,0,.03),(.96,.25,.25,0,.05)],C)
    m.loft([(.575,.318,.318,0,.015),(.655,.325,.325,0,.015)],G,.8)
    m.loft([(.55,.2,.13,0,-.33),(.59,.19,.12,0,-.32)],V,ch=.35)
    m.limb([(-.04,-.345,.9),(.05,-.345,.8),(-.02,-.345,.78),(.06,-.345,.68)],[.018,.022,.022,.008],G,.4,flat=.5)
def piece(): return hb.hat(draw)
