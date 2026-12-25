"""What Asterisk listens on where the TURN relay can reach it (ADR 0031).

coturn lets a visitor's relay send to any port on Asterisk's private address, so this test
lists every socket that address reaches, instead of probing ports one at a time, and fails on
anything but RTP, the bridge's WebSocket and PJSIP's DNS resolver. A module that opens a new
listener fails it too. ``ivr-listeners`` (compose.test.yaml) takes the list from inside
Asterisk's network.
"""

from __future__ import annotations

import os
import socket
from pathlib import Path

import pytest

from telephony_harness.ivr_stack import ASTERISK
from telephony_harness.listeners import LOOPBACK, Listener, read_snapshot, unexpected

pytestmark = pytest.mark.sip

SNAPSHOT = Path(os.environ.get("IVR_LISTENERS", "/listeners/asterisk.json"))
"""Where ivr-listeners writes Asterisk's listeners."""


def test_only_rtp_the_websocket_and_the_resolver_are_reachable() -> None:
    """Nothing else listens on Asterisk's private address or on every interface."""
    tester_ip = socket.gethostbyname(ASTERISK.split(":")[0])
    snapshot = read_snapshot(SNAPSHOT)
    assert unexpected(snapshot, frozenset({tester_ip})) == ()
    # The list is real: it has Asterisk's SIP, on the addresses only it may use.
    assert Listener("udp", LOOPBACK, 5060) in snapshot.listeners
    assert Listener("udp", tester_ip, 5060) in snapshot.listeners
