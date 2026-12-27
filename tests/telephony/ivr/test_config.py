"""Checks the settings themselves, before anything runs on them.

- Values that depend on each other agree, also where two programs hold them in formats of their
  own.
- Every number is in a range that makes sense, so a slip such as a missing zero fails here. A new
  number needs a range, or its test fails.
- Every setting is used by the code it is for.

That the running stack holds to them is for the SIP tests: ``bridge/test_limits.py`` and
``ivr/test_limits.py``, and for the site ``tests/e2e/call/voice-token.spec.ts``. Where each setting
is defined: `telephony_harness.config` and `ivr_agi.config`.
"""

from __future__ import annotations

import math
import re
from collections.abc import Iterator, Mapping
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

RTP_PORTS_PER_CALL = 6
"""RTP and RTCP for the caller's leg, and for both ends of the DTMF echo app's (option 4)."""

Range = tuple[float, float]

VOICE_RANGES: dict[str, Range] = {
    "token.lifetimeSeconds": (15, 300),
    "token.maxAgeSeconds": (15, 600),
    "token.maxRemembered": (1_000, 100_000),
    # HS256 wants 256 bits; more only makes good secrets fail.
    "token.minSecretBytes": (32, 64),
    "token.maxPerVisitor": (2, 20),
    "token.visitorWindowSeconds": (10, 600),
    # The bridge runs without root, which ports below 1024 need.
    "bridge.port": (1024, 65535),
    "bridge.maxCalls": (1, 10),
    "bridge.maxCallSeconds": (60, 600),
    "bridge.inviteWaitSeconds": (3, 30),
    "bridge.callEndGraceSeconds": (1, 15),
    # A browser's INVITE is up to 10 KB; ws would take 100 MB.
    "bridge.maxFrameBytes": (16_384, 262_144),
    "bridge.maxFramesPerWindow": (10, 200),
    "bridge.frameWindowSeconds": (1, 60),
    "bridge.maxRefusedFrames": (1, 20),
    "bridge.handshakeSeconds": (1, 15),
    # The call token is in the request line, and Node's own limit is 16 KB.
    "bridge.maxHandshakeHeaderBytes": (2_048, 16_384),
    "bridge.asteriskConnectSeconds": (1, 15),
    # ADR 0044: long enough to hang up and look at the phone, short enough to wait for.
    "callback.minDelaySeconds": (3, 15),
    "callback.maxDelaySeconds": (15, 120),
    "callback.defaultDelaySeconds": (5, 60),
    "callback.answerWindowSeconds": (10, 60),
    "turn.credentialSeconds": (60, 900),
    # Long enough to look back at a call, short enough that a shared computer forgets it.
    "phone.historyMinutes": (5, 240),
}
IVR_RANGES: dict[str, Range] = {
    "tts.length": (0.5, 2),
    "tts.synthesize_seconds": (5, 60),
    "tts.convert_seconds": (5, 60),
    "tts.sample_rate": (8_000, 16_000),
    "tts.warm_attempts": (1, 100),
    "tts.warm_delay_seconds": (1, 10),
    "asr.sample_rate": (16_000, 16_000),
    "asr.piece_seconds": (0.02, 0.5),
    "asr.connect_seconds": (1, 10),
    "asr.final_seconds": (0.5, 10),
    "asr.confidence": (0.5, 1),
    "prompt-echo.late_seconds": (0.1, 2),
    "prompt-echo.early_seconds": (0, 1),
    "prompt-echo.quiet": (-60, -20),
    "prompt-echo.quiet_after_pieces": (0, 20),
    "call-mailer.poll_seconds": (1, 60),
    "call-mailer.retry_seconds": (10, 3_600),
    "call-mailer.smtp_seconds": (5, 120),
    "call-mailer.keep_days": (1, 30),
    "call-mailer.daily_limit": (1, 200),
}
DIALPLAN_RANGES: dict[str, Range] = {
    "MAX_CALL_SECONDS": (60, 600),
    "MENU_WAIT": (3, 30),
    "KEYPAD_DIGITS": (1, 20),
    "KEYPAD_WAIT": (3, 30),
    "BRIDGE_WAIT": (3, 30),
    "MAX_NO_INPUT": (1, 5),
    "DTMF_ECHO_WAIT": (5, 60),
    "CALLBACK_RING": (10, 60),
}


def is_number(value: object) -> bool:
    """Whether ``value``, from JSON or an INI file, is a number."""
    try:
        float(str(value))
    except ValueError:
        return False
    return True


def flat(sections: Mapping[str, Mapping[str, object]]) -> dict[str, object]:
    """Returns the settings in ``sections`` by their full names, such as ``bridge.port``."""
    return {f"{name}.{key}": sections[name][key] for name in sections for key in sections[name]}


VOICE_SETTINGS = flat(VOICE)
IVR_SETTINGS = flat({name: CONFIG[name] for name in ("tts", "asr", "prompt-echo", "call-mailer")})
ALL_SETTINGS = {
    "voice.json": (VOICE_SETTINGS, VOICE_RANGES),
    "ivr.ini": (IVR_SETTINGS, IVR_RANGES),
    # configparser turns the names to lower case.
    "extensions.conf": ({name.upper(): DIALPLAN[name] for name in DIALPLAN}, DIALPLAN_RANGES),
}


def test_a_missing_settings_file_is_an_error(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        config.read_config(*config.FILES, tmp_path / "missing.ini")


# Ranges.


@pytest.mark.parametrize("file", ALL_SETTINGS)
def test_every_number_has_a_range(file: str) -> None:
    settings, ranges = ALL_SETTINGS[file]
    assert {name for name, value in settings.items() if is_number(value)} == set(ranges)


@pytest.mark.parametrize(
    ("file", "name"),
    [(file, name) for file, (_, ranges) in ALL_SETTINGS.items() for name in ranges],
)
def test_a_number_is_in_its_range(file: str, name: str) -> None:
    settings, ranges = ALL_SETTINGS[file]
    low, high = ranges[name]
    assert low <= float(str(settings[name])) <= high


def test_the_names_and_addresses_are_well_formed() -> None:
    token, bridge = VOICE["token"], VOICE["bridge"]
    assert token["issuer"]
    assert token["audience"]
    assert token["issuer"] != token["audience"]
    assert re.fullmatch(r"/[a-z0-9-]+", bridge["path"])
    assert re.fullmatch(r"[a-z0-9]+", bridge["extension"])
    assert re.fullmatch(r"[a-z0-9]+", VOICE["callback"]["extension"])
    assert VOICE["callback"]["extension"] != bridge["extension"]
    assert urlsplit(CONFIG["tts"]["url"]).scheme == "http"
    assert urlsplit(CONFIG["asr"]["url"]).scheme == "ws"


# Call tokens.


def test_a_token_is_not_too_old_before_it_expires() -> None:
    assert VOICE["token"]["maxAgeSeconds"] >= VOICE["token"]["lifetimeSeconds"]


def test_the_bridge_can_remember_every_token_its_callers_can_use() -> None:
    """Past ``maxRemembered`` it turns good tokens away.

    A token is remembered for ``maxAgeSeconds``. That can touch one more of the site's windows
    than fit in it, and each window gives a visitor ``maxPerVisitor`` tokens.
    """
    token = VOICE["token"]
    windows = math.ceil(token["maxAgeSeconds"] / token["visitorWindowSeconds"]) + 1
    per_visitor = token["maxPerVisitor"] * windows
    assert token["maxRemembered"] >= VOICE["bridge"]["maxCalls"] * per_visitor


# How long a call and its parts last.


def test_the_ivr_ends_a_long_call_before_the_bridge_does() -> None:
    bridge = VOICE["bridge"]
    ivr_done = DIALPLAN.getint("MAX_CALL_SECONDS") + bridge["callEndGraceSeconds"]
    assert ivr_done <= bridge["maxCallSeconds"]


def test_the_default_callback_delay_is_one_a_visitor_may_pick() -> None:
    callback = VOICE["callback"]
    delays = callback["minDelaySeconds"], callback["defaultDelaySeconds"]
    assert delays[0] <= delays[1] <= callback["maxDelaySeconds"]


def test_the_callback_stops_ringing_before_the_bridge_stops_waiting() -> None:
    assert DIALPLAN.getint("CALLBACK_RING") < VOICE["callback"]["answerWindowSeconds"]


def test_a_late_callback_still_has_time_for_a_call() -> None:
    # The bridge's time limit counts from the moment the connection opens (ADR 0044).
    callback = VOICE["callback"]
    waited = callback["maxDelaySeconds"] + callback["answerWindowSeconds"]
    assert VOICE["bridge"]["maxCallSeconds"] - waited >= 60


def test_the_menu_gives_up_on_a_silent_caller_before_the_call_runs_out() -> None:
    waits = DIALPLAN.getint("MENU_WAIT") * DIALPLAN.getint("MAX_NO_INPUT")
    assert waits < DIALPLAN.getint("MAX_CALL_SECONDS")


def test_relay_credentials_outlast_a_token_and_the_longest_call() -> None:
    needed = VOICE["token"]["lifetimeSeconds"] + VOICE["bridge"]["maxCallSeconds"]
    assert VOICE["turn"]["credentialSeconds"] >= needed


def test_a_relay_lasts_as_long_as_the_sites_credentials() -> None:
    assert COTURN.getint("max-allocate-lifetime") == VOICE["turn"]["credentialSeconds"]


# Room for as many calls as the bridge lets in.


def test_the_relay_has_room_for_every_call() -> None:
    ports = COTURN.getint("max-port") - COTURN.getint("min-port") + 1
    assert COTURN.getint("total-quota") >= VOICE["bridge"]["maxCalls"] * COTURN.getint("user-quota")
    assert ports >= COTURN.getint("total-quota")


def test_asterisk_has_rtp_ports_for_every_call() -> None:
    assert len(RTP_PORTS) >= VOICE["bridge"]["maxCalls"] * RTP_PORTS_PER_CALL


# What two programs hold in formats of their own.


def test_the_bridge_dials_the_port_asterisk_listens_on() -> None:
    url = urlsplit(VOICE["bridge"]["asteriskUrl"])
    assert (url.scheme, url.port, url.path) == ("ws", WEBSOCKET_PORT, "/ws")


def test_the_ivr_asks_for_the_voice_in_pipers_image() -> None:
    dockerfile = (REPO / "deploy/ivr/piper/Dockerfile").read_text()
    assert re.findall(r"^ARG PIPER_VOICE=(\S+)", dockerfile, re.M) == [CONFIG["tts"]["voice"]]


def test_asterisk_gives_the_script_audio_at_the_rate_it_tells_vosk() -> None:
    assert ASTERISK_RATES[DIALPLAN["LISTEN_FORMAT"]] == listen.SAMPLE_RATE


def test_the_capture_covers_asterisks_ports() -> None:
    compose = (REPO / "compose.test.yaml").read_text()
    ports = f"udp port {SIP_PORT} or (udp portrange {RTP_PORTS[0]}-{RTP_PORTS[-1]} and"
    assert ports in compose


# Use.


def sources(*globs: str) -> str:
    """Returns the text of the repo's files that match ``globs``."""
    files = [path for glob in globs for path in REPO.glob(glob)]
    assert files
    return "\n".join(path.read_text(encoding="utf-8") for path in files)


def unused() -> Iterator[str]:
    """Yields each setting that nothing it is for reads."""
    typescript = sources(
        "apps/sip-bridge/src/*.ts",
        "apps/web/lib/voice/*.ts",
        "apps/web/app/api/voice/**/*.ts",
        "apps/web/components/features/phone/*.tsx",
    )
    python = sources("apps/ivr/ivr_agi/*.py", "apps/ivr/call_apps/**/*.py")
    dialplan = sources(
        "apps/ivr/extensions.conf", "apps/ivr/**/dtmf-echo.conf", "apps/ivr/**/call-return.conf"
    )
    for name in VOICE_SETTINGS:
        if not re.search(rf"\b{name.rsplit('.', 1)[1]}\b", typescript):
            yield name
    for name in IVR_SETTINGS:
        if f'"{name.split(".", 1)[1]}"' not in python:
            yield name
    for name in DIALPLAN:
        if f"${{{name.upper()}}}" not in dialplan:
            yield name


def test_every_setting_is_used() -> None:
    assert list(unused()) == []
