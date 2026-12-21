"""RFC 4733 telephone events: the packets SIPp plays into a call, and counting them in captures.

SIPp has no way to send a long key press, nor the keys A to D, and its capture playback
(``play_pcap_audio``) needs a raw socket, so root. So in the DTMF echo test SIPp only places
the call, and the test sends the key presses itself, from an ordinary UDP socket on the media
port that SIPp's offer names. Scapy builds the packets. After the call the test reads the
capture that tcpdump took on the IVR's interface (``ivr-capture`` in ``compose.test.yaml``) and
counts the event packets that went into the IVR's bridge and came out of it, key by key.
"""

from __future__ import annotations

import socket
import struct
import time
from collections import Counter
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass
from pathlib import Path

from scapy.layers.inet import IP, UDP
from scapy.layers.rtp import RTP
from scapy.packet import Raw
from scapy.utils import PcapReader

KEYS = "0123456789*#ABCD"
"""Every DTMF key, in RFC 4733 event-code order: the code of a key is its index here."""
PAYLOAD_TYPE = 101
"""The telephone-event payload type: SIPp's offer and Asterisk's default both use 101."""
CLOCK_RATE = 8000
"""Telephone events share the audio's 8 kHz RTP clock (G.711)."""
INTERVAL = 0.05
"""Seconds between the packets of one key press, the rate RFC 4733 suggests."""
END_PACKETS = 3
"""How many times the last packet of a key press is sent, with the end bit set."""

_EVENT = struct.Struct("!BBH")


@dataclass(frozen=True)
class EventPacket:
    """One telephone-event packet seen in a capture."""

    time: float
    """When it was captured, in seconds since the epoch."""
    src: str
    """The sender's IPv4 address."""
    dst: str
    """The receiver's IPv4 address."""
    key: str
    """The key it carries, one of `KEYS`."""
    end: bool
    """Whether the end bit is set: the key was let go."""


def packets_per_press(duration: float, interval: float = INTERVAL) -> int:
    """Returns how many packets a key press of ``duration`` seconds takes, end packets included."""
    return max(1, round(duration / interval)) + END_PACKETS


def event_payload(key: str, duration: int, end: bool, volume: int = 10) -> bytes:
    """Returns the 4-byte RFC 4733 payload for ``key`` held for ``duration`` clock ticks."""
    if key not in KEYS:
        raise ValueError(f"{key!r} is not a DTMF key")
    if not 0 <= duration <= 0xFFFF:
        raise ValueError("duration must fit in 16 bits")
    return _EVENT.pack(KEYS.index(key), (0x80 if end else 0) | (volume & 0x3F), duration)


@dataclass(frozen=True)
class TimedPacket:
    """One RTP packet to send, and when."""

    offset: float
    """Seconds after the first packet that this one goes out."""
    key: str
    """The key it carries."""
    data: bytes
    """The whole RTP packet: header and event payload."""


def key_presses(
    keys: Iterable[str],
    duration: float,
    gap: float,
    *,
    ssrc: int = 0x5150_4D46,
    first_sequence: int = 0,
    first_timestamp: int = 0,
    interval: float = INTERVAL,
) -> list[TimedPacket]:
    """Returns the RTP packets that press each of ``keys`` for ``duration`` seconds.

    Presses are ``gap`` seconds apart. Each one is a packet every ``interval`` seconds, all
    with the press's start timestamp and a growing duration, then `END_PACKETS` end packets.
    A later batch on the same stream must go on from the earlier one's sequence numbers and
    timestamps (``first_sequence``, ``first_timestamp``): a receiver takes a press with an
    old timestamp for a repeat of the earlier press and drops it.
    """
    packets: list[TimedPacket] = []
    sequence = first_sequence
    start = 0.0
    for key in keys:
        steps = packets_per_press(duration, interval) - END_PACKETS
        ticks = [round((step + 1) * interval * CLOCK_RATE) for step in range(steps)]
        frames = [(tick, False, step * interval) for step, tick in enumerate(ticks)]
        frames += [(ticks[-1], True, steps * interval)] * END_PACKETS
        for index, (tick, end, offset) in enumerate(frames):
            rtp = RTP(
                payload_type=PAYLOAD_TYPE,
                marker=1 if index == 0 else 0,
                sequence=sequence & 0xFFFF,
                timestamp=(first_timestamp + round(start * CLOCK_RATE)) & 0xFFFF_FFFF,
                sourcesync=ssrc,
            ) / Raw(event_payload(key, tick, end))
            packets.append(TimedPacket(start + offset, key, bytes(rtp)))
            sequence += 1
        start += duration + gap
    return packets


def send_paced(
    sock: socket.socket, destination: tuple[str, int], packets: Sequence[TimedPacket]
) -> None:
    """Sends ``packets`` to ``destination``, each at its offset from now."""
    began = time.monotonic()
    for packet in packets:
        delay = began + packet.offset - time.monotonic()
        if delay > 0:
            time.sleep(delay)
        sock.sendto(packet.data, destination)


def parse_event(payload: bytes) -> tuple[str, bool] | None:
    """Returns the key and end bit of an RTP packet, or None if it isn't a telephone event."""
    if len(payload) < 12 or payload[0] >> 6 != 2 or payload[1] & 0x7F != PAYLOAD_TYPE:
        return None
    header = 12 + 4 * (payload[0] & 0x0F)
    if payload[0] & 0x10:  # a header extension: skip it too
        if len(payload) < header + 4:
            return None
        header += 4 + 4 * struct.unpack_from("!H", payload, header + 2)[0]
    if len(payload) < header + _EVENT.size:
        return None
    code, flags, _duration = _EVENT.unpack_from(payload, header)
    if code >= len(KEYS):
        return None
    return KEYS[code], bool(flags & 0x80)


def read_events(capture: Path, since: float = 0.0) -> Iterator[EventPacket]:
    """Yields the telephone-event packets in ``capture`` captured at or after ``since``.

    tcpdump may still be writing the file, so a half-written last packet ends the reading.
    """
    with PcapReader(str(capture)) as reader:
        while True:
            try:
                packet = reader.read_packet()
            except EOFError:
                return
            if packet is None or float(packet.time) < since:
                continue
            if IP not in packet or UDP not in packet:
                continue
            event = parse_event(bytes(packet[UDP].payload))
            if event is not None:
                yield EventPacket(
                    float(packet.time), packet[IP].src, packet[IP].dst, event[0], event[1]
                )


def count_by_key(events: Iterable[EventPacket], src: str, dst: str) -> Counter[str]:
    """Counts the packets from ``src`` to ``dst``, key by key."""
    return Counter(event.key for event in events if event.src == src and event.dst == dst)
