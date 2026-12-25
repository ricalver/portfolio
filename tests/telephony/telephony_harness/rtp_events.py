"""RFC 4733 telephone events: the packets SIPp plays into a call, and counting them in captures.

SIPp has no way to send a long key press, nor the keys A to D, and its capture playback
(``play_pcap_audio``) needs a raw socket, so root. So in the DTMF echo test SIPp only places
the call, and the test sends the key presses itself, from an ordinary UDP socket on the media
port that SIPp's offer names. Scapy builds the packets. After the call the test reads the
capture that tcpdump took on the IVR's interfaces (``ivr-capture`` in ``compose.test.yaml``) and
counts the event packets that went into the IVR's bridge and came out of it, key by key.

The bridge's far side is the DTMF echo app in the same Asterisk, reached over loopback, so both
ends of that leg have the same address. `echo_leg` finds the leg in the capture's SIP by its
From and To users and the test id, and reads its two media ports from the SDP.

The functions that read captures import ``scapy.layers.inet`` themselves. Importing it makes
Scapy list the network interfaces, which on Windows loads Npcap, and Npcap asks for admin rights.
At the top of this module, that import would bring up the prompt whenever an editor collects
the tests.
"""

from __future__ import annotations

import re
import socket
import struct
import threading
import time
from collections import Counter
from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass
from pathlib import Path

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
    sport: int
    """The sender's UDP port."""
    dport: int
    """The receiver's UDP port."""
    key: str
    """The key it carries, one of `KEYS`, or ``event-<code>`` for any other event code
    (such as 16, flash), so a stray event shows up in the counts too."""
    end: bool
    """Whether the end bit is set: the key was let go."""
    duration: int
    """How long the key has been down so far, in RTP clock ticks (8000 a second)."""
    timestamp: int
    """The RTP timestamp: the same in every packet of one press."""


def event_payload(key: str, duration: int, end: bool, volume: int = 10) -> bytes:
    """Returns the 4-byte RFC 4733 payload for ``key`` held for ``duration`` clock ticks."""
    if key not in KEYS:
        raise ValueError(f"{key!r} is not a DTMF key")
    if not 0 <= duration <= 0xFFFF:
        raise ValueError("duration must fit in 16 bits")
    return _EVENT.pack(KEYS.index(key), (0x80 if end else 0) | (volume & 0x3F), duration)


class RtpCaller:
    """Sends RTP as a phone does: G.711 audio every 20 ms, and key presses as RFC 4733 events.

    Use it as a context manager: the audio, digital silence unless `say` gives it speech, runs in
    a thread from the start until the end of the ``with`` block, and `press` sends events on the
    same stream (one SSRC, one run of sequence numbers, one clock). While a key is down the audio
    pauses, as phones do, unless ``audio_during_presses`` is set.
    """

    FRAME = 0.02
    """Seconds of audio per packet."""
    SILENCE = b"\xff" * 160
    """20 ms of G.711 mu-law silence."""

    def __init__(
        self,
        sock: socket.socket,
        destination: tuple[str, int],
        *,
        ssrc: int = 0x5150_4D46,
        audio_during_presses: bool = False,
        loudspeaker: bool = False,
    ) -> None:
        """Sends from ``sock`` to ``destination``, the far end's RTP address.

        With ``loudspeaker`` set, the audio is all that ``sock`` receives, sent straight back as
        if the phone's microphone heard it; `say` does nothing then.
        """
        self._sock = sock
        self._destination = destination
        self._ssrc = ssrc
        self._audio_during_presses = audio_during_presses
        self._loudspeaker = loudspeaker
        self._lock = threading.Lock()
        self._sequence = 0
        self._speech: Iterator[bytes] = iter(())
        self._spoken = threading.Event()
        self._pressing = threading.Event()
        self._stop = threading.Event()
        self._started = time.monotonic()
        self._thread = threading.Thread(target=self._audio, daemon=True)

    def __enter__(self) -> RtpCaller:
        """Starts the audio."""
        self._started = time.monotonic()
        self._thread.start()
        return self

    def __exit__(self, *_exc: object) -> None:
        """Stops the audio."""
        self._stop.set()
        self._thread.join()

    def _clock(self) -> int:
        """Returns the RTP clock now: 8 kHz ticks since the audio started."""
        return round((time.monotonic() - self._started) * CLOCK_RATE)

    def _send(self, payload_type: int, marker: bool, timestamp: int, payload: bytes) -> None:
        with self._lock:
            rtp = RTP(
                payload_type=payload_type,
                marker=int(marker),
                sequence=self._sequence & 0xFFFF,
                timestamp=timestamp & 0xFFFF_FFFF,
                sourcesync=self._ssrc,
            ) / Raw(payload)
            self._sequence += 1
            self._sock.sendto(bytes(rtp), self._destination)

    def _audio(self) -> None:
        frame = 0
        while not self._stop.is_set():
            due = self._started + frame * self.FRAME
            delay = due - time.monotonic()
            if delay > 0:
                time.sleep(delay)
            if self._audio_during_presses or not self._pressing.is_set():
                self._send(0, frame == 0, frame * 160, self._next_frame())
            frame += 1

    def _heard(self) -> bytes:
        """Returns the audio of the next packet received, or silence if there is none."""
        try:
            packet = RTP(self._sock.recv(2048, socket.MSG_DONTWAIT))
        except BlockingIOError:
            return self.SILENCE
        return bytes(packet.payload) if packet.payload_type == 0 else self.SILENCE

    def _next_frame(self) -> bytes:
        if self._loudspeaker:
            return self._heard()
        frame = next(self._speech, None)
        if frame is None:
            self._spoken.set()
            return self.SILENCE
        return frame.ljust(len(self.SILENCE), self.SILENCE[:1])

    def say(self, audio: bytes) -> None:
        """Sends ``audio``, G.711 mu-law, in place of the silence; returns once it's all sent."""
        size = len(self.SILENCE)
        self._spoken.clear()
        self._speech = iter([audio[at : at + size] for at in range(0, len(audio), size)])
        self._spoken.wait(timeout=len(audio) / CLOCK_RATE + 1)

    def press(
        self, keys: Iterable[str], duration: float, gap: float, interval: float = INTERVAL
    ) -> None:
        """Holds each of ``keys`` down for ``duration`` seconds, ``gap`` seconds apart.

        Each press is an event packet every ``interval`` seconds, all with the press's start
        timestamp and a growing duration, then `END_PACKETS` end packets.
        """
        for key in keys:
            self._pressing.set()
            began = time.monotonic()
            timestamp = self._clock()
            steps = max(1, round(duration / interval))
            for step in range(steps):
                delay = began + step * interval - time.monotonic()
                if delay > 0:
                    time.sleep(delay)
                ticks = round((step + 1) * interval * CLOCK_RATE)
                self._send(PAYLOAD_TYPE, step == 0, timestamp, event_payload(key, ticks, False))
            delay = began + steps * interval - time.monotonic()
            if delay > 0:
                time.sleep(delay)
            for _ in range(END_PACKETS):
                self._send(PAYLOAD_TYPE, False, timestamp, event_payload(key, ticks, True))
            self._pressing.clear()
            time.sleep(gap)


def parse_event(payload: bytes) -> tuple[str, bool, int, int] | None:
    """Returns an RTP packet's key, end bit, duration and timestamp, or None if not an event."""
    if len(payload) < 12 or payload[0] >> 6 != 2 or payload[1] & 0x7F != PAYLOAD_TYPE:
        return None
    header = 12 + 4 * (payload[0] & 0x0F)
    if payload[0] & 0x10:  # a header extension: skip it too
        if len(payload) < header + 4:
            return None
        header += 4 + 4 * struct.unpack_from("!H", payload, header + 2)[0]
    if len(payload) < header + _EVENT.size:
        return None
    code, flags, duration = _EVENT.unpack_from(payload, header)
    return (
        (KEYS[code] if code < len(KEYS) else f"event-{code}"),
        bool(flags & 0x80),
        duration,
        struct.unpack_from("!I", payload, 4)[0],
    )


def read_events(capture: Path, since: float = 0.0) -> Iterator[EventPacket]:
    """Yields the telephone-event packets in ``capture`` captured at or after ``since``.

    tcpdump may still be writing the file, so a half-written last packet ends the reading.
    """
    from scapy.layers.inet import IP, UDP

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
                    float(packet.time),
                    packet[IP].src,
                    packet[IP].dst,
                    int(packet[UDP].sport),
                    int(packet[UDP].dport),
                    *event,
                )


Flow = Callable[[EventPacket], bool]
"""Picks the packets of one direction of one call leg."""


def between(src: str, dst: str) -> Flow:
    """Returns a `Flow` for the packets from address ``src`` to address ``dst``."""
    return lambda event: event.src == src and event.dst == dst


def ports(sport: int, dport: int) -> Flow:
    """Returns a `Flow` for the packets from port ``sport`` to port ``dport``."""
    return lambda event: event.sport == sport and event.dport == dport


def presses(events: Iterable[EventPacket], flow: Flow) -> list[tuple[str, int]]:
    """Returns each key press in ``flow``, in order, with how long it was held.

    A press is the packets with one RTP timestamp; its length is the duration in its first
    end packet, in RTP clock ticks.
    """
    held: dict[int, tuple[str, int]] = {}
    for event in events:
        if flow(event) and event.end:
            held.setdefault(event.timestamp, (event.key, event.duration))
    return list(held.values())


def packets_per_press(events: Iterable[EventPacket], flow: Flow) -> list[tuple[str, int]]:
    """Returns each key press in ``flow``, in order, with how many packets it took."""
    counts: dict[int, tuple[str, int]] = {}
    for event in events:
        if flow(event):
            key, count = counts.get(event.timestamp, (event.key, 0))
            counts[event.timestamp] = (key, count + 1)
    return list(counts.values())


def count_by_key(events: Iterable[EventPacket], flow: Flow) -> Counter[str]:
    """Counts the packets in ``flow``, key by key."""
    return Counter(event.key for event in events if flow(event))


@dataclass(frozen=True)
class EchoLeg:
    """The leg from the IVR to the DTMF echo app, as its SIP in a capture shows it."""

    call_id: str
    """The leg's Call-ID."""
    ivr_port: int
    """The IVR side's media port: the one in the INVITE's SDP offer."""
    app_port: int
    """The echo app's media port: the one in the 200 OK's SDP answer."""


def read_sip(capture: Path, since: float = 0.0) -> Iterator[str]:
    """Yields the text of each SIP message in ``capture`` captured at or after ``since``."""
    from scapy.layers.inet import UDP

    with PcapReader(str(capture)) as reader:
        while True:
            try:
                packet = reader.read_packet()
            except EOFError:
                return
            if packet is None or float(packet.time) < since or UDP not in packet:
                continue
            udp = packet[UDP]
            if 5060 in (udp.sport, udp.dport):
                yield bytes(udp.payload).decode("utf-8", errors="replace")


def sip_header(message: str, name: str) -> str | None:
    """Returns the first value of header ``name`` in SIP ``message``, or None."""
    for line in message.split("\r\n\r\n", 1)[0].split("\r\n")[1:]:
        key, _, value = line.partition(":")
        if key.strip().lower() == name.lower():
            return value.strip()
    return None


def _uri_user(value: str | None) -> str | None:
    match = re.search(r"sips?:([^@;>]+)@", value or "")
    return match[1] if match else None


def _audio_port(message: str) -> int | None:
    match = re.search(r"^m=audio (\d+) ", message, re.MULTILINE)
    return int(match[1]) if match else None


def echo_leg(
    messages: Iterable[str], test_id: str, from_user: str = "ivr-bridge", to_user: str = "echo"
) -> EchoLeg | None:
    """Finds the IVR's leg to the echo app for ``test_id`` in ``messages``, or None.

    The leg is the INVITE from ``from_user`` to ``to_user`` that carries ``test_id`` in its
    X-Test-Id header; its media ports come from that INVITE's offer and the 200 OK's answer.
    """
    leg: tuple[str, int] | None = None
    for message in messages:
        call_id = sip_header(message, "Call-ID")
        if leg is None and message.startswith("INVITE "):
            port = _audio_port(message)
            if (
                _uri_user(sip_header(message, "From")) == from_user
                and _uri_user(sip_header(message, "To")) == to_user
                and sip_header(message, "X-Test-Id") == test_id
                and call_id
                and port
            ):
                leg = (call_id, port)
        elif leg and message.startswith("SIP/2.0 200 ") and call_id == leg[0]:
            port = _audio_port(message)
            if port and (sip_header(message, "CSeq") or "").endswith(" INVITE"):
                return EchoLeg(call_id=leg[0], ivr_port=leg[1], app_port=port)
    return None
