"""Checks the settings that two programs hold in formats of their own, so they can't drift apart.

Everything else is defined once: see `telephony_harness.config` and `ivr_agi.config`.
"""

from __future__ import annotations

import re
from pathlib import Path
from urllib.parse import urlsplit

import pytest

from ivr_agi import config, listen
from ivr_agi.config import CONFIG
from telephony_harness.config import (
    COTURN,
    DIALPLAN,
    REPO,
    RTP_PORTS,
    SIP_PORT,
    VOICE,
    WEBSOCKET_PORT,
)

ASTERISK_RATES = {"slin": 8000, "slin16": 16000}
"""Asterisk's names for raw audio, with their samples a second."""


def test_a_missing_settings_file_is_an_error(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        config.read_config(*config.FILES, tmp_path / "missing.ini")


def test_the_ivr_asks_for_the_voice_in_pipers_image() -> None:
    dockerfile = (REPO / "deploy/ivr/piper/Dockerfile").read_text()
    assert re.findall(r"^ARG PIPER_VOICE=(\S+)", dockerfile, re.M) == [CONFIG["tts"]["voice"]]


def test_asterisk_gives_the_script_audio_at_the_rate_it_tells_vosk() -> None:
    assert ASTERISK_RATES[DIALPLAN["LISTEN_FORMAT"]] == listen.SAMPLE_RATE


def test_the_ivr_ends_a_long_call_before_the_bridge_does() -> None:
    assert DIALPLAN.getint("MAX_CALL_SECONDS") < VOICE["bridge"]["maxCallSeconds"]


def test_the_bridge_dials_the_port_asterisk_listens_on() -> None:
    url = urlsplit(VOICE["bridge"]["asteriskUrl"])
    assert (url.scheme, url.port, url.path) == ("ws", WEBSOCKET_PORT, "/ws")


def test_a_relay_lasts_as_long_as_the_sites_credentials() -> None:
    assert COTURN.getint("max-allocate-lifetime") == VOICE["turn"]["credentialSeconds"]


def test_the_capture_covers_asterisks_ports() -> None:
    compose = (REPO / "compose.test.yaml").read_text()
    ports = f"udp port {SIP_PORT} or (udp portrange {RTP_PORTS[0]}-{RTP_PORTS[-1]} and"
    assert ports in compose
