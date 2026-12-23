#!/usr/bin/env python3
"""Asterisk runs this as ``EAGI(listen.py,...)``; the code is in `ivr_agi.listen`."""

import sys

from ivr_agi.listen import main

sys.exit(main())
