"""The guildmaster's coat: red, long, gold down the front, on the shoulders and cuffs."""
from _cloth import GOLD
from _coat import coat

PLACES=dict(**GOLD,coat_cloth=dict(color='#B2352C'),coat_dark=dict(color='#6E1C18'))
def piece(): return coat('coat_cloth','coat_dark')
