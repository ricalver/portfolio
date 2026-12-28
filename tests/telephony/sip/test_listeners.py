"""Unit tests for ``telephony_harness.listeners``: which of Asterisk's listeners ADR 0031 allows.

No stack needed: the snapshots are made up.
"""

from __future__ import annotations

import json
import socket
import time
from pathlib import Path
from types import SimpleNamespace

import psutil
import pytest

from telephony_harness.config import WEBSOCKET_PORT
from telephony_harness.listeners import (
    LOOPBACK,
    WILDCARD,
    Listener,
    Snapshot,
    exposed,
    read_snapshot,
    take_snapshot,
    unexpected,
    write_snapshot,
)

PRIVATE = "172.19.0.4"
"""Asterisk's address on the private network, which the relay reaches."""
TESTER = "172.24.0.2"
"""Asterisk's address on the tester's own network."""
HIDDEN = frozenset({TESTER})
"""Addresses only the tester reaches."""
WEBSOCKET = Listener("tcp", WILDCARD, WEBSOCKET_PORT)
"""The HTTP server that carries the bridge's WebSocket."""
RESOLVER = Listener("udp", WILDCARD, 36150)
"""PJSIP's DNS resolver, at a random port."""
RESOLVER_IPV6 = Listener("udp", "::", 44746)
"""The resolver's second socket, which it opens where the host has IPv6."""


def snapshot(*listeners: Listener) -> Snapshot:
    """A snapshot of Asterisk with these listeners, taken now."""
    return Snapshot(
        taken_at=time.time(),
        addresses=(LOOPBACK, PRIVATE, TESTER),
        ephemeral_ports=(32768, 60999),
        listeners=listeners,
    )


def test_loopback_and_the_testers_network_are_not_exposed() -> None:
    """Loopback (Docker's DNS too) and the tester's network don't count as reachable."""
    sip = [Listener("udp", LOOPBACK, 5060), Listener("udp", TESTER, 5060)]
    docker_dns = [Listener("udp", "127.0.0.11", 40613), Listener("tcp", "127.0.0.11", 37391)]
    rtp = Listener("udp", PRIVATE, 10000)
    assert exposed(snapshot(*sip, *docker_dns, rtp, WEBSOCKET), HIDDEN) == (rtp, WEBSOCKET)


def test_rtp_the_websocket_and_one_resolver_are_allowed() -> None:
    """RTP, the bridge's WebSocket and PJSIP's resolver are what ADR 0031 lists."""
    allowed = snapshot(
        Listener("udp", WILDCARD, 10000),
        Listener("udp", PRIVATE, 10099),
        WEBSOCKET,
        RESOLVER,
        Listener("udp", LOOPBACK, 5060),
        Listener("udp", TESTER, 5060),
    )
    assert unexpected(allowed, HIDDEN) == ()


@pytest.mark.parametrize(
    "listener",
    [
        pytest.param(Listener("udp", WILDCARD, 5060), id="sip-on-every-interface"),
        pytest.param(Listener("udp", PRIVATE, 5060), id="sip-on-private"),
        pytest.param(Listener("udp", PRIVATE, 10100), id="past-the-rtp-range"),
        pytest.param(Listener("udp", PRIVATE, 36150), id="random-port-on-private"),
        pytest.param(Listener("udp", WILDCARD, 4569), id="fixed-port-on-every-interface"),
        pytest.param(Listener("tcp", WILDCARD, 5060), id="sip-over-tcp"),
        pytest.param(Listener("tcp", PRIVATE, 5038), id="manager-interface"),
    ],
)
def test_anything_else_reachable_is_unexpected(listener: Listener) -> None:
    """Any other listener the private network can reach fails, whatever module opened it."""
    assert unexpected(snapshot(WEBSOCKET, RESOLVER, listener), HIDDEN) == (listener,)


def test_a_second_random_port_on_every_interface_is_unexpected() -> None:
    """The resolver has one socket per IP version, so the next module with its own is caught."""
    second = Listener("udp", WILDCARD, 41000)
    second_ipv6 = Listener("udp", "::", 41001)
    found = snapshot(RESOLVER, RESOLVER_IPV6, second, second_ipv6)
    assert unexpected(found, HIDDEN) == (second, second_ipv6)


def test_a_written_snapshot_reads_back_the_same(tmp_path: Path) -> None:
    """The writer and the tests agree on the file."""
    path = tmp_path / "asterisk.json"
    original = snapshot(RESOLVER, WEBSOCKET)
    write_snapshot(original, path)
    assert read_snapshot(path) == original
    assert not path.with_suffix(".partial").exists()


def test_an_old_snapshot_fails(tmp_path: Path) -> None:
    """A writer that stopped can't pass the tests with what it saw earlier."""
    path = tmp_path / "asterisk.json"
    write_snapshot(snapshot(), path)
    data = json.loads(path.read_text())
    data["taken_at"] -= 60
    path.write_text(json.dumps(data))
    with pytest.raises(AssertionError, match="60 s old"):
        read_snapshot(path)


def test_this_containers_own_listener_is_seen() -> None:
    """The snapshot really finds an unconnected UDP socket and a listening TCP socket here."""
    with (
        socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as udp,
        socket.socket(socket.AF_INET, socket.SOCK_STREAM) as tcp,
    ):
        udp.bind((LOOPBACK, 0))
        tcp.bind((LOOPBACK, 0))
        tcp.listen()
        expected = [
            Listener("udp", LOOPBACK, udp.getsockname()[1]),
            Listener("tcp", LOOPBACK, tcp.getsockname()[1]),
        ]
        listeners = take_snapshot().listeners
    assert all(item in listeners for item in expected)


def test_a_socket_on_every_ipv6_address_is_listed_and_unexpected(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A socket on ``::`` takes IPv4 packets as well, so it must not go unseen."""
    # Stands in for psutil, since a test host without IPv6 can't open such a socket.
    found = SimpleNamespace(
        type=socket.SOCK_STREAM,
        laddr=SimpleNamespace(ip="::", port=8089),
        raddr=(),
        status=psutil.CONN_LISTEN,
    )
    monkeypatch.setattr(
        psutil, "net_connections", lambda kind: [found] if kind in ("inet", "all") else []
    )
    item = Listener("tcp", "::", 8089)
    assert take_snapshot().listeners == (item,)
    assert unexpected(snapshot(item), HIDDEN) == (item,)
