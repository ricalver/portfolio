"""Checks the coturn relay is no open relay: it needs fresh credentials and relays to Asterisk only.

The browser phone sends its audio through coturn (ADR 0031), so the relay is the second way in
from the internet after the SIP bridge. These tests make credentials as the site does, then ask
the relay for what a browser could ask: an allocation, and permissions to talk to peers.
"""

from __future__ import annotations

import socket

import pytest

from sip_harness.turn_client import TCP, TurnClient, error_code, turn_credentials

pytestmark = pytest.mark.sip

RELAY_PORTS = range(49160, 49200)
"""coturn's ``min-port`` to ``max-port``."""
MAX_LIFETIME = 300
"""coturn's ``max-allocate-lifetime``, in seconds."""


def private_ip(host: str) -> str:
    """Returns ``host``'s address as this container sees it: on the private network."""
    return socket.gethostbyname(host)


def test_a_binding_request_needs_credentials() -> None:
    """``secure-stun``: a stranger can't even ask the relay for their own address."""
    with TurnClient() as client:
        reply = client.binding()
    assert error_code(reply) == 401
    assert "XOR-MAPPED-ADDRESS" not in reply.attributes


def test_an_allocation_without_credentials_is_challenged() -> None:
    """The relay answers with its realm and a nonce, and opens nothing."""
    with TurnClient() as client:
        reply = client.allocate()
    assert error_code(reply) == 401
    assert reply.attributes["REALM"] == "rcalvert.dev"
    assert reply.attributes["NONCE"]
    assert "XOR-RELAYED-ADDRESS" not in reply.attributes


def test_credentials_signed_with_another_secret_are_refused() -> None:
    """Only the site, which holds the shared secret, can issue credentials."""
    with TurnClient(turn_credentials(secret="not-the-secret-the-relay-was-given")) as client:
        assert error_code(client.allocate()) == 401


def test_expired_credentials_are_refused() -> None:
    """Credentials stop working when their time is up."""
    with TurnClient(turn_credentials(lifetime=-1)) as client:
        assert error_code(client.allocate()) == 401


def test_an_allocation_relays_from_the_private_network() -> None:
    """With fresh credentials the relay opens a port on its private side, toward Asterisk."""
    with TurnClient(turn_credentials()) as client:
        reply = client.allocate()
    assert error_code(reply) is None
    relay_ip, relay_port = reply.attributes["XOR-RELAYED-ADDRESS"]
    assert relay_ip == private_ip("coturn")
    assert relay_port in RELAY_PORTS
    assert reply.attributes["LIFETIME"] <= MAX_LIFETIME


def test_an_allocation_over_tcp_works() -> None:
    """Browsers whose network blocks UDP can reach the relay over TCP."""
    with TurnClient(turn_credentials(), transport="tcp") as client:
        assert error_code(client.allocate()) is None


def test_a_tcp_relay_is_refused() -> None:
    """``no-tcp-relay``: the relay only carries UDP audio to its peer."""
    with TurnClient(turn_credentials()) as client:
        assert error_code(client.allocate(requested_transport=TCP)) == 442


def test_asterisk_is_an_allowed_peer() -> None:
    """The one peer a browser's audio may reach."""
    with TurnClient(turn_credentials()) as client:
        assert error_code(client.allocate()) is None
        assert error_code(client.create_permission(private_ip("asterisk"))) is None


@pytest.mark.parametrize(
    "peer",
    [
        pytest.param("this container", id="another-host-on-the-private-network"),
        pytest.param("coturn", id="the-relay-itself"),
        pytest.param("piper", id="another-service"),
        pytest.param("127.0.0.1", id="loopback"),
        pytest.param("8.8.8.8", id="the-internet"),
        pytest.param("10.0.0.1", id="a-private-range"),
    ],
)
def test_every_other_peer_is_refused(peer: str) -> None:
    """Not an open relay: any peer but Asterisk gets 403 Forbidden."""
    peer_ip = socket.gethostbyname(socket.gethostname()) if peer == "this container" else peer
    if not peer_ip[0].isdigit():
        peer_ip = private_ip(peer_ip)
    with TurnClient(turn_credentials()) as client:
        assert error_code(client.allocate()) is None
        assert error_code(client.create_permission(peer_ip)) == 403


def test_one_visitor_gets_at_most_two_allocations() -> None:
    """``user-quota``: a call needs one or two relays, so a third with the same user is refused."""
    credentials = turn_credentials()
    with TurnClient(credentials) as first, TurnClient(credentials, transport="tcp") as second:
        assert error_code(first.allocate()) is None
        assert error_code(second.allocate()) is None
        with TurnClient(credentials) as third:
            assert error_code(third.allocate()) == 486
