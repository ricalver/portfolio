"""The sockets Asterisk listens on, as seen from inside its own network namespace.

The ``ivr-listeners`` container in ``compose.test.yaml`` shares Asterisk's network and runs
``python -m telephony_harness.listeners PATH``, which writes a snapshot to ``PATH`` every second.
The tests read it with :func:`read_snapshot` and check it with :func:`exposed`: anything that
listens on Asterisk's private address is reachable through the TURN relay (ADR 0031), so the
test lists those listeners instead of probing ports one at a time. psutil reads the sockets.
"""

import argparse
import ipaddress
import json
import os
import socket
import time
from dataclasses import dataclass
from pathlib import Path

import psutil

from telephony_harness.config import RTP_PORTS, WEBSOCKET_PORT

LOOPBACK = "127.0.0.1"
"""Asterisk's loopback address, which nothing outside the container can reach."""

WILDCARD = "0.0.0.0"
"""The address of a socket bound to every interface."""
WILDCARD_IPV6 = "::"
"""The address of a socket bound to every IPv6 interface."""

PORT_RANGE_FILE = Path("/proc/sys/net/ipv4/ip_local_port_range")
"""Where Linux keeps the range it picks random (ephemeral) ports from."""


@dataclass(frozen=True)
class Listener:
    """One socket that takes packets or connections from any peer.

    Attributes:
        protocol: ``udp`` or ``tcp``.
        address: The address it is bound to, ``0.0.0.0`` or ``::`` for every interface.
        port: The port it is bound to.
    """

    protocol: str
    address: str
    port: int


@dataclass(frozen=True)
class Snapshot:
    """Asterisk's listeners and addresses at one moment.

    Attributes:
        taken_at: When it was taken, in seconds since the epoch.
        addresses: Every IPv4 address on Asterisk's interfaces, loopback included.
        ephemeral_ports: The first and last port Linux picks random ports from.
        listeners: Unconnected UDP sockets and listening TCP sockets.
    """

    taken_at: float
    addresses: tuple[str, ...]
    ephemeral_ports: tuple[int, int]
    listeners: tuple[Listener, ...]


def take_snapshot() -> Snapshot:
    """List this network namespace's listeners and IPv4 addresses.

    IPv6 sockets count too: one bound to ``::`` also takes IPv4 packets.

    A UDP socket counts when it has no peer (a connected one drops packets from anyone
    else), a TCP socket when it is listening.

    Returns:
        The snapshot.
    """
    listeners = {
        Listener(
            protocol="udp" if conn.type == socket.SOCK_DGRAM else "tcp",
            address=conn.laddr.ip,
            port=conn.laddr.port,
        )
        for conn in psutil.net_connections(kind="inet")
        if (conn.type == socket.SOCK_DGRAM and not conn.raddr)
        or (conn.type == socket.SOCK_STREAM and conn.status == psutil.CONN_LISTEN)
    }
    addresses = {
        address.address
        for addresses_of_interface in psutil.net_if_addrs().values()
        for address in addresses_of_interface
        if address.family == socket.AF_INET
    }
    low, high = (int(port) for port in PORT_RANGE_FILE.read_text().split())
    return Snapshot(
        taken_at=time.time(),
        addresses=tuple(sorted(addresses)),
        ephemeral_ports=(low, high),
        listeners=tuple(sorted(listeners, key=lambda item: (item.protocol, item.port))),
    )


def write_snapshot(snapshot: Snapshot, path: Path) -> None:
    """Write a snapshot as JSON, replacing the file in one step so readers never see half.

    Args:
        snapshot: What to write.
        path: The file to write.
    """
    data = {
        "taken_at": snapshot.taken_at,
        "addresses": list(snapshot.addresses),
        "ephemeral_ports": list(snapshot.ephemeral_ports),
        "listeners": [[item.protocol, item.address, item.port] for item in snapshot.listeners],
    }
    partial = path.with_suffix(".partial")
    partial.write_text(json.dumps(data))
    os.replace(partial, path)


def read_snapshot(path: Path, max_age: float = 10.0) -> Snapshot:
    """Read the snapshot ``ivr-listeners`` wrote.

    Args:
        path: The file it writes.
        max_age: The oldest snapshot to accept, in seconds; older means the writer stopped.

    Returns:
        The snapshot.

    Raises:
        AssertionError: The snapshot is older than ``max_age``.
    """
    data = json.loads(path.read_text())
    snapshot = Snapshot(
        taken_at=float(data["taken_at"]),
        addresses=tuple(data["addresses"]),
        ephemeral_ports=(int(data["ephemeral_ports"][0]), int(data["ephemeral_ports"][1])),
        listeners=tuple(
            Listener(protocol=str(protocol), address=str(address), port=int(port))
            for protocol, address, port in data["listeners"]
        ),
    )
    age = time.time() - snapshot.taken_at
    assert age <= max_age, f"the listener snapshot is {age:.0f} s old; is ivr-listeners running?"
    return snapshot


def exposed(snapshot: Snapshot, hidden: frozenset[str]) -> tuple[Listener, ...]:
    """The listeners a host on Asterisk's other networks can reach.

    Args:
        snapshot: Asterisk's listeners.
        hidden: Addresses no other network reaches, besides loopback, such as the tester's.

    Returns:
        Listeners on every interface, or on an address that is neither loopback nor hidden.
        All of 127.0.0.0/8 is loopback, including Docker's own DNS server at 127.0.0.11.
    """
    return tuple(
        item
        for item in snapshot.listeners
        if item.address in (WILDCARD, WILDCARD_IPV6)
        or not (ipaddress.ip_address(item.address).is_loopback or item.address in hidden)
    )


def unexpected(snapshot: Snapshot, hidden: frozenset[str]) -> tuple[Listener, ...]:
    """The reachable listeners ADR 0031 doesn't allow.

    Allowed: UDP on the RTP ports; TCP on the WebSocket port (the relay carries no TCP to
    peers); and one UDP socket on ``0.0.0.0`` and one on ``::``, each at a random port, which
    are PJSIP's DNS resolver. res_pjsip always creates it, and pjproject binds it to every
    interface, with no setting to change either. A second socket on either is unexpected.

    Args:
        snapshot: Asterisk's listeners.
        hidden: Addresses no other network reaches, besides loopback, such as the tester's.

    Returns:
        Every reachable listener outside those, in the snapshot's order.
    """
    low, high = snapshot.ephemeral_ports
    resolver_seen: set[str] = set()
    found = []
    for item in exposed(snapshot, hidden):
        if item.protocol == "udp" and item.port in RTP_PORTS:
            continue
        if item.protocol == "tcp" and item.port == WEBSOCKET_PORT:
            continue
        is_resolver = (
            item.protocol == "udp"
            and item.address in (WILDCARD, WILDCARD_IPV6)
            and low <= item.port <= high
        )
        if is_resolver and item.address not in resolver_seen:
            resolver_seen.add(item.address)
            continue
        found.append(item)
    return tuple(found)


def main() -> None:
    """Write a snapshot to the given file every second, until stopped."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("path", type=Path, help="the JSON file to write")
    parser.add_argument("--interval", type=float, default=1.0, help="seconds between snapshots")
    args = parser.parse_args()
    while True:
        write_snapshot(take_snapshot(), args.path)
        time.sleep(args.interval)


if __name__ == "__main__":
    main()
