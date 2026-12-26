"""Checks the coturn relay is no open relay: it needs fresh credentials and relays to Asterisk only.

The browser phone sends its audio through coturn (ADR 0031), so the relay is the second way in
from the internet after the SIP bridge. These tests make credentials as the site does, then ask
the relay, with aioice's TURN client, for what a browser could ask: an allocation, permissions
to reach peers, and data sent on to them.
"""

from __future__ import annotations

import asyncio
import socket
from collections.abc import Awaitable

import pytest
from aioice import stun

from telephony_harness.config import COTURN, RTP_PORTS, SIP_PORT, TESTS
from telephony_harness.turn_client import (
    LIFETIME,
    TCP,
    TURN_PORT,
    stun_request,
    turn_address,
    turn_client,
    turn_credentials,
)

pytestmark = [pytest.mark.sip, pytest.mark.asyncio]

RELAY_PORTS = range(COTURN.getint("min-port"), COTURN.getint("max-port") + 1)
"""The ports coturn relays from."""
QUIET_SECONDS = TESTS.getfloat("turn", "quiet")
"""How long a test waits to show that nothing comes back through the relay."""


def address_of(host: str) -> str:
    """Returns ``host``'s address as this container sees it."""
    return socket.gethostbyname(host)


def own_private_address() -> str:
    """Returns this container's address on the private network: the one that reaches Asterisk."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        probe.connect((address_of("asterisk"), 9))
        return probe.getsockname()[0]


def sip_options(relay: tuple[str, int], target: str) -> bytes:
    """A SIP OPTIONS request whose replies would come back to ``relay``, the allocation."""
    host, port = relay
    return (
        f"OPTIONS sip:probe@{target} SIP/2.0\r\n"
        f"Via: SIP/2.0/UDP {host}:{port};branch=z9hG4bK-turn-probe;rport\r\n"
        "Max-Forwards: 70\r\n"
        f"From: <sip:probe@{host}>;tag=turn-probe\r\n"
        f"To: <sip:probe@{target}>\r\n"
        "Call-ID: turn-probe@pytest\r\n"
        "CSeq: 1 OPTIONS\r\n"
        "Content-Length: 0\r\n\r\n"
    ).encode()


async def refused_with(request: Awaitable[object]) -> int:
    """Awaits an aioice request that must fail and returns the relay's error code."""
    with pytest.raises(stun.TransactionFailed) as failure:
        await request
    return failure.value.response.error_code


async def test_a_binding_request_needs_credentials() -> None:
    """``secure-stun``: a stranger can't even ask the relay for their own address."""
    async with turn_client() as client:
        assert await refused_with(client.request(stun_request(stun.Method.BINDING))) == 401


async def test_an_allocation_without_credentials_is_challenged() -> None:
    """The relay answers with its realm and a nonce, and opens nothing."""
    async with turn_client() as client:
        with pytest.raises(stun.TransactionFailed) as failure:
            await client.connect()
    reply = failure.value.response
    assert reply.error_code == 401
    assert reply.attributes["REALM"] == "rcalvert.dev"
    assert reply.attributes["NONCE"]
    assert "XOR-RELAYED-ADDRESS" not in reply.attributes


async def test_credentials_signed_with_another_secret_are_refused() -> None:
    """Only the site, which holds the shared secret, can issue credentials."""
    credentials = turn_credentials(secret="not-the-secret-the-relay-was-given")
    async with turn_client(credentials) as client:
        assert await refused_with(client.connect()) == 401


async def test_expired_credentials_are_refused() -> None:
    """Credentials stop working when their time is up."""
    async with turn_client(turn_credentials(lifetime=-1)) as client:
        assert await refused_with(client.connect()) == 401


async def test_an_allocation_relays_from_the_private_network() -> None:
    """The relay opens its port on its private side, not where browsers reach it.

    It also caps how long an allocation can live.
    """
    async with turn_client(turn_credentials()) as client:
        relay_ip, relay_port = await client.connect()
        reply, _ = await client.request_with_retry(stun_request(stun.Method.REFRESH, LIFETIME=3600))
    assert relay_ip != turn_address()[0]
    assert relay_port in RELAY_PORTS
    assert reply.attributes["LIFETIME"] <= LIFETIME


async def test_the_relay_listens_on_the_dmz_side_only() -> None:
    """``listening-ip``: nothing on the private network can reach the relay's TCP port."""
    async with turn_client(turn_credentials()) as client:
        relay_ip, _ = await client.connect()
    with pytest.raises(ConnectionRefusedError):
        await asyncio.open_connection(relay_ip, TURN_PORT)


async def test_the_relay_takes_no_udp_on_the_private_side() -> None:
    """``listening-ip`` over UDP, which browsers use: the port is closed on the private side.

    A connected UDP socket learns of the ICMP port-unreachable reply as ConnectionRefusedError.
    """
    async with turn_client(turn_credentials()) as client:
        relay_ip, _ = await client.connect()
    loop = asyncio.get_running_loop()
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as udp:
        udp.setblocking(False)
        udp.connect((relay_ip, TURN_PORT))
        udp.send(bytes(stun_request(stun.Method.BINDING)))
        with pytest.raises(ConnectionRefusedError):
            await asyncio.wait_for(loop.sock_recv(udp, 2048), QUIET_SECONDS)


async def test_an_allocation_over_tcp_works() -> None:
    """Browsers whose network blocks UDP can reach the relay over TCP."""
    async with turn_client(turn_credentials(), transport="tcp") as client:
        _, relay_port = await client.connect()
    assert relay_port in RELAY_PORTS


async def test_a_tcp_relay_is_refused() -> None:
    """``no-tcp-relay``: the relay only carries UDP audio to its peer."""
    request = stun_request(stun.Method.ALLOCATE, REQUESTED_TRANSPORT=TCP, LIFETIME=60)
    async with turn_client(turn_credentials()) as client:
        assert await refused_with(client.request_with_retry(request)) == 442


async def test_asterisk_is_an_allowed_peer() -> None:
    """The one peer a browser's audio may reach: binding a channel to it succeeds."""
    async with turn_client(turn_credentials()) as client:
        await client.connect()
        await client.channel_bind(0x4000, (address_of("asterisk"), RTP_PORTS.start))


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
async def test_every_other_peer_is_refused(peer: str) -> None:
    """Not an open relay: any peer but Asterisk gets 403 Forbidden."""
    if peer == "this container":
        peer_ip = own_private_address()
    elif peer[0].isdigit():
        peer_ip = peer
    else:
        peer_ip = address_of(peer)
    async with turn_client(turn_credentials()) as client:
        await client.connect()
        assert await refused_with(client.channel_bind(0x4000, (peer_ip, RTP_PORTS.start))) == 403


async def test_sip_on_asterisk_cannot_be_reached_through_the_relay() -> None:
    """A SIP OPTIONS sent through the relay to Asterisk's SIP port gets no reply.

    coturn allows a peer's address, not its ports, so Asterisk must not listen for SIP where the
    relay can reach it.
    """
    asterisk = address_of("asterisk")
    async with turn_client(turn_credentials()) as client:
        relay = await client.connect()
        await client.send_data(sip_options(relay, asterisk), (asterisk, SIP_PORT))
        with pytest.raises(TimeoutError):
            await asyncio.wait_for(client.receiver.datagrams.get(), QUIET_SECONDS)


async def test_one_visitor_gets_at_most_two_allocations() -> None:
    """``user-quota``: a call needs one or two relays, so a third with the same user is refused."""
    credentials = turn_credentials()
    async with (
        turn_client(credentials) as first,
        turn_client(credentials, transport="tcp") as second,
        turn_client(credentials) as third,
    ):
        await first.connect()
        await second.connect()
        assert await refused_with(third.connect()) == 486


async def unauthorized_replies(burst: int) -> int:
    """Sends ``burst`` Allocates without credentials at once; returns how many 401s came back."""
    loop = asyncio.get_running_loop()
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as udp:
        udp.setblocking(False)
        udp.connect(turn_address())
        for _ in range(burst):
            udp.send(bytes(stun_request(stun.Method.ALLOCATE, REQUESTED_TRANSPORT=17)))
        replies = 0
        while True:
            try:
                await asyncio.wait_for(loop.sock_recv(udp, 2048), 1.0)
            except TimeoutError:
                return replies
            replies += 1


async def test_unauthorized_replies_are_rate_limited() -> None:
    """``unauthorized-ratelimit``: a burst without credentials gets about 10 challenges a second.

    So the relay can't be used to bounce 401s at a spoofed address. Every test's first request
    also gets a 401 from this same address, so the burst may find part of this second's budget
    spent. The test doesn't count on any: it checks the cap, then that challenges come back
    once the second has passed, which shows a rate and not a block. Test order doesn't matter.
    """
    burst = 40
    assert await unauthorized_replies(burst) < burst / 2
    # unauthorized_replies waits a quiet second after the last reply, so the budget is new.
    assert await unauthorized_replies(1) == 1
