"""Checks that only Asterisk is given a way to Piper and Vosk (ADR 0035).

Compose containers reach each other only over a network they share, so this reads who joins which
in the compose files. Needs no running stack.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
import yaml

REPO = Path(__file__).resolve().parents[3]
"""The checkout."""
SPEECH = "speech"
"""The network Piper and Vosk are on."""


def compose(name: str) -> dict[str, Any]:
    """Returns the compose file ``name``."""
    return yaml.safe_load((REPO / name).read_text(encoding="utf-8"))


def members(services: dict[str, Any], network: str) -> set[str]:
    """Returns the services that join ``network``."""
    return {name for name, service in services.items() if network in service.get("networks", ())}


def test_only_asterisk_joins_the_speech_services_network() -> None:
    stack = compose("compose.yaml")
    assert members(stack["services"], SPEECH) == {"asterisk", "piper", "vosk"}
    assert stack["networks"][SPEECH] == {"internal": True}


@pytest.mark.parametrize("service", ["piper", "vosk"])
def test_a_speech_service_has_no_other_way_in(service: str) -> None:
    settings = compose("compose.yaml")["services"][service]
    assert settings["networks"] == [SPEECH]
    assert not {"ports", "network_mode"} & settings.keys()


def test_the_test_stack_adds_only_the_tests() -> None:
    services = compose("compose.test.yaml")["services"]
    assert members(services, SPEECH) == {"ivr-tests"}
    assert not {"piper", "vosk"} & services.keys()
