"""Tarboosh: the tall red felt cap with its black tassel."""
import model as m, _headback as hb
PLACES=dict(tarbooshFelt=dict(color='#B8352C'),tarbooshTassel=dict(color='#2A1810'))
def draw():
    m.loft([(.57,.27,.27,0,.02),(.99,.2,.2,0,.04)],'tarbooshFelt',ch=.3)
    m.limb([(0,.04,1.02),(.17,.01,1.01),(.26,-.02,.86),(.28,-.04,.77)],[.018,.018,.016,.016],'tarbooshTassel',.6)
    m.limb([(.28,-.04,.8),(.29,-.05,.62)],[.03,.055],'tarbooshTassel',.6,flat=.6)
def piece(): return hb.hat(draw)
