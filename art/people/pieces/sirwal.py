"""Sirwal trousers: cream, baggy, gathered into a band at the ankle."""
from _cloth import GOLD
from _sirwal import sirwal

PLACES=dict(**GOLD,sirwal_cloth=dict(color='#E0CDA2'),sirwal_cuff=dict(color='#8F7C52'))
def piece(): return sirwal('sirwal_cloth','sirwal_cuff')
