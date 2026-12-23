"""Signal headset: a steel band, teal cups and a mouthpiece with a gold tip."""
import model as m, _headback as hb
PLACES=dict(headsetSteel=dict(color='#8494A4'),headsetCup=dict(color='#2E8FA3'),headsetTip=dict(color='#FFD36B'))
def cups(s,_): m.loft([(.22,.05,.07,s*.33,.01),(.3,.075,.11,s*.34,.01),(.45,.075,.11,s*.34,.01),(.52,.05,.07,s*.33,.01)],'headsetCup')
def boom():
    m.limb([(-.34,-.05,.27),(-.3,-.22,.14),(-.17,-.3,.1)],[.018,.016,.016],'headsetSteel',.6)
    m.loft([(.065,.028,.025,-.155,-.305),(.135,.028,.025,-.155,-.305)],'headsetTip',.7)
def piece(): return hb.hat(hb.phones('headsetSteel',cups,.032,None,boom),covers=False)
