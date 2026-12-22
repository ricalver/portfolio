"""Unit tests for ``deploy/ivr/coturn/turn-config.sh``, which writes coturn's config.

The script checks each value from the environment and writes it with printf, so a secret with
``&`` or ``|`` is written exactly, and anything coturn could misread is refused. No relay
needed: the script runs with ``sh``, as in the container.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

COTURN = Path(__file__).resolve().parents[3] / "deploy" / "ivr" / "coturn"
"""The coturn image's files."""
SECRET = "voice-turn-secret-for-tests-only-&|-0000"
"""A good secret with the characters a sed replacement would trip over."""
GOOD = {
    "TURN_SECRET": SECRET,
    "TURN_REALM": "rcalvert.dev",
    "TURN_LISTEN_IP": "172.18.0.3",
    "TURN_RELAY_IP": "172.19.0.5",
    "TURN_PEER_IP": "172.19.0.4",
}
"""Settings the script accepts."""


def turn_config(**changes: str) -> subprocess.CompletedProcess[str]:
    """Runs the script with `GOOD`, changed by ``changes``, and returns what it printed."""
    env = {"PATH": "/usr/bin:/bin", **GOOD, **changes}
    return subprocess.run(
        ["sh", str(COTURN / "turn-config.sh"), str(COTURN / "turnserver.conf.template")],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def settings(config: str) -> dict[str, list[str]]:
    """Reads ``name=value`` lines, keeping every value of a repeated name."""
    found: dict[str, list[str]] = {}
    for line in config.splitlines():
        if line and not line.startswith("#") and "=" in line:
            name, value = line.split("=", 1)
            found.setdefault(name, []).append(value)
    return found


def test_the_secret_is_written_exactly_even_with_ampersand_and_pipe() -> None:
    result = turn_config()
    assert result.returncode == 0, result.stderr
    config = settings(result.stdout)
    assert config["static-auth-secret"] == [SECRET]
    assert config["realm"] == ["rcalvert.dev"]
    assert config["listening-ip"] == ["172.18.0.3"]
    assert config["relay-ip"] == ["172.19.0.5"]
    assert config["allowed-peer-ip"] == ["172.19.0.4"]


def test_every_other_punctuation_mark_coturn_reads_safely_passes_through() -> None:
    secret = "a" * 32 + "!$%&()*+,./:;<=>?@^_`{|}~[-"
    result = turn_config(TURN_SECRET=secret)
    assert result.returncode == 0, result.stderr
    assert settings(result.stdout)["static-auth-secret"] == [secret]


def test_the_template_keeps_the_relay_locked_down() -> None:
    config = settings(turn_config().stdout)
    assert config["denied-peer-ip"] == [
        "0.0.0.0-255.255.255.255",
        "::-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff",
    ]
    assert "allowed-peer-ip" in config
    assert config["unauthorized-ratelimit"] == ["enforce"]


@pytest.mark.parametrize(
    ("name", "value", "message"),
    [
        ("TURN_SECRET", "too-short", "at least 32"),
        ("TURN_SECRET", SECRET + "\nrealm=evil.example", "line break"),
        ("TURN_SECRET", SECRET + " space", "printable characters"),
        ("TURN_SECRET", SECRET + "#comment", "printable characters"),
        ("TURN_SECRET", SECRET + '"quote', "printable characters"),
        ("TURN_SECRET", SECRET + "\\back", "printable characters"),
        ("TURN_REALM", "rcalvert.dev&x", "host name"),
        ("TURN_REALM", "rcalvert.dev|x", "host name"),
        ("TURN_LISTEN_IP", "172.18.0.3|0.0.0.0", "IPv4"),
        ("TURN_RELAY_IP", "172.19.0.5&", "IPv4"),
        ("TURN_PEER_IP", "0.0.0.0-255.255.255.255", "IPv4"),
        ("TURN_PEER_IP", "256.1.1.1", "IPv4"),
    ],
)
def test_a_value_coturn_could_misread_is_refused(name: str, value: str, message: str) -> None:
    result = turn_config(**{name: value})
    assert result.returncode == 1
    assert result.stdout == ""
    assert message in result.stderr
