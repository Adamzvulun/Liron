"""The operator's coat: the guildmaster's cut in the tower's blue, with a gold spark on the breast."""
from _cloth import GOLD
from _coat import coat

PLACES=dict(**GOLD,operator_cloth=dict(color='#2E5AB4'),operator_dark=dict(color='#1B3670'))
def piece(): return coat('operator_cloth','operator_dark','wear_gold')
