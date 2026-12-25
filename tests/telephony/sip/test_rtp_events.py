"""Unit tests for finding the echo leg and its packets in a capture; no stack needed."""

from __future__ import annotations

import subprocess
import sys

from telephony_harness.rtp_events import (
    EchoLeg,
    EventPacket,
    between,
    count_by_key,
    echo_leg,
    ports,
    sip_header,
)


def message(start: str, *headers: str, sdp_port: int | None = None) -> str:
    """Builds a SIP message with ``headers`` and, given ``sdp_port``, an audio offer."""
    body = f"v=0\r\nc=IN IP4 127.0.0.1\r\nm=audio {sdp_port} RTP/AVP 0 101\r\n" if sdp_port else ""
    return "\r\n".join([start, *headers, f"Content-Length: {len(body)}", "", body])


def invite(test_id: str, from_user: str = "ivr-bridge", call_id: str = "leg-1") -> str:
    """The INVITE the IVR sends its echo app over loopback."""
    return message(
        "INVITE sip:echo@localhost:5060 SIP/2.0",
        f"From: <sip:{from_user}@127.0.0.1>;tag=a",
        "To: <sip:echo@localhost>",
        f"Call-ID: {call_id}",
        "CSeq: 1 INVITE",
        f"X-Test-Id: {test_id}",
        sdp_port=10010,
    )


def answer(call_id: str = "leg-1", cseq: str = "1 INVITE") -> str:
    """The echo app's 200 OK to that INVITE."""
    return message(
        "SIP/2.0 200 OK",
        f"Call-ID: {call_id}",
        f"CSeq: {cseq}",
        "To: <sip:echo@localhost>;tag=b",
        sdp_port=10020,
    )


def test_echo_leg_reads_both_media_ports() -> None:
    assert echo_leg([invite("t1"), answer()], "t1") == EchoLeg("leg-1", 10010, 10020)


def test_echo_leg_skips_other_tests_callers_and_answers() -> None:
    messages = [
        invite("t2", call_id="other-test"),
        invite("t1", from_user="tester", call_id="not-the-bridge"),
        answer("other-test"),
        invite("t1"),
        answer(cseq="2 BYE"),
        answer(),
    ]
    assert echo_leg(messages, "t1") == EchoLeg("leg-1", 10010, 10020)
    assert echo_leg([invite("t1")], "t1") is None


def test_sip_header_reads_only_the_headers() -> None:
    assert sip_header(invite("t1"), "x-test-id") == "t1"
    assert sip_header(invite("t1"), "m") is None


def test_flows_pick_packets_by_address_or_by_port() -> None:
    def packet(src: str, sport: int, dport: int, key: str) -> EventPacket:
        return EventPacket(0.0, src, "127.0.0.1", sport, dport, key, False, 160, 1)

    events = [
        packet("127.0.0.1", 10010, 10020, "1"),
        packet("127.0.0.1", 10020, 10010, "2"),
        packet("192.0.2.9", 5202, 10000, "3"),
    ]
    assert count_by_key(events, ports(10010, 10020)) == {"1": 1}
    assert count_by_key(events, between("192.0.2.9", "127.0.0.1")) == {"3": 1}


def test_importing_the_harness_leaves_the_network_interfaces_alone() -> None:
    """On Windows, ``scapy.arch`` loads Npcap, which asks for admin rights."""
    code = "import sys, telephony_harness.rtp_events; sys.exit('scapy.arch' in sys.modules)"
    # A new interpreter: another test may already have read a capture in this one.
    assert subprocess.run([sys.executable, "-c", code], check=False).returncode == 0
