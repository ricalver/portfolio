"""The settings of what is under test, read from the same files that the apps read.

- `VOICE`: ``config/voice.json``, which the site and the SIP bridge share.
- `DIALPLAN`: the ``[globals]`` of the IVR's ``extensions.conf``.
- `asterisk_config` and `COTURN`: the ports and limits of the two servers, from their own files.
- `TESTS`: the tests' own values, such as SIPp's ports and how long to wait, in ``tests.ini``.

The IVR's scripts have theirs in `ivr_agi.config`.
"""

from __future__ import annotations

import json
from configparser import ConfigParser, SectionProxy
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
"""The checkout."""


def read_ini(path: Path, section: str | None = None) -> ConfigParser:
    """Reads an INI-like file, such as Asterisk's, whose sections and keys may repeat.

    A file without sections, such as coturn's, is read as one, named ``section``.
    """
    config = ConfigParser(interpolation=None, strict=False, allow_no_value=True, delimiters=("=",))
    text = path.read_text(encoding="utf-8")
    config.read_string(f"[{section}]\n{text}" if section else text, str(path))
    return config


def asterisk_config(name: str) -> ConfigParser:
    """Returns Asterisk's config file ``name``, such as ``rtp.conf``."""
    return read_ini(REPO / "deploy/ivr/asterisk/config" / name)


def package_name(app: str) -> str:
    """Returns the package name of the app in ``apps/<app>``."""
    return json.loads((REPO / "apps" / app / "package.json").read_text(encoding="utf-8"))["name"]


VOICE = json.loads((REPO / "config/voice.json").read_text(encoding="utf-8"))
"""The settings the site and the SIP bridge share."""
TOKEN_ISSUER = package_name("web")
"""The ``iss`` of call tokens: the site, as in ``config/voice.ts``."""
TOKEN_AUDIENCE = package_name("sip-bridge")
"""The ``aud`` of call tokens: the SIP bridge."""

DIALPLAN: SectionProxy = read_ini(REPO / "apps/ivr/extensions.conf")["globals"]
"""The dialplan's waits and limits."""
COTURN: SectionProxy = read_ini(
    REPO / "deploy/ivr/coturn/turnserver.conf.template", section="coturn"
)["coturn"]
"""The TURN relay's ports and limits."""

_rtp = asterisk_config("rtp.conf")["general"]
RTP_PORTS = range(_rtp.getint("rtpstart"), _rtp.getint("rtpend") + 1)
"""Asterisk's RTP ports, the only UDP ports the relay is meant to reach."""
WEBSOCKET_PORT = asterisk_config("http.conf").getint("general", "bindport")
"""Asterisk's HTTP server, which carries the bridge's SIP over WebSocket."""
SIP_PORT = int(asterisk_config("pjsip.conf.template")["transport-loopback"]["bind"].split(":")[1])
"""Asterisk's port for SIP over UDP, on loopback and on the tester's network."""

TESTS = read_ini(Path(__file__).with_name("tests.ini"))
"""The tests' own values, a section per test module."""
