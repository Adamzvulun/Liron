"""The gold-stitched sirwal: crimson, with gold stitching down the side and gold at the ankles."""
from _cloth import GOLD
from _sirwal import sirwal

PLACES=dict(**GOLD,goldsirwal_cloth=dict(color='#B23038'),goldsirwal_cuff=dict(color='#E8A93A'))
def piece(): return sirwal('goldsirwal_cloth','goldsirwal_cuff','wear_gold')
