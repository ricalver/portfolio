#!/usr/bin/env python3
"""Asterisk runs this as ``AGI(tts.py,...)``; the code is in `ivr_agi.tts`."""

import sys

from ivr_agi.tts import main

sys.exit(main())
