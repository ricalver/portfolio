"""Unit tests for the bridge client's tokens and SIP messages; no stack needed."""

from __future__ import annotations

import re

import jwt

from telephony_harness.bridge_client import (
    TOKEN_SECRET,
    body,
    call_token,
    header,
    invite,
    request,
    sdp_answer,
)
from telephony_harness.config import VOICE


def test_call_token_has_the_claims_the_bridge_checks() -> None:
    claims = jwt.decode(
        call_token(issued=1_000, lifetime=60),
        TOKEN_SECRET,
        algorithms=["HS256"],
        audience=VOICE["token"]["audience"],
        issuer=VOICE["token"]["issuer"],
        options={"verify_exp": False, "verify_iat": False},
    )
    assert claims["iat"] == 1_000
    assert claims["exp"] == 1_060
    assert claims["jti"]


def test_call_tokens_each_get_their_own_id() -> None:
    first, second = (
        jwt.decode(call_token(), options={"verify_signature": False})["jti"] for _ in range(2)
    )
    assert first != second


def test_invite_calls_the_extension_with_no_sdp() -> None:
    message = invite("t-1")
    assert message.startswith("INVITE sip:ivr@ivr.invalid SIP/2.0\r\n")
    assert header(message, "X-Test-Id") == "t-1"
    assert header(message, "Content-Length") == "0"
    assert message.endswith("\r\n\r\n")


def test_request_tags_the_to_header_inside_a_call() -> None:
    message = request("BYE", "t-1", "ivr", "c-1", cseq=2, to_tag="abc")
    assert header(message, "To") == "<sip:ivr@ivr.invalid>;tag=abc"
    assert header(message, "CSeq") == "2 BYE"


def test_header_ignores_the_body_and_case() -> None:
    assert header("SIP/2.0 200 OK\r\ncall-id: x\r\n\r\nCall-ID: body", "Call-ID") == "x"
    assert header("SIP/2.0 200 OK\r\n\r\n", "To") is None


def test_sdp_answer_answers_the_offer_in_sdp_lines() -> None:
    offer = "v=0\r\nm=audio 10068 UDP/TLS/RTP/SAVPF 107 0\r\na=mid:audio-0\r\n"
    answer = sdp_answer(offer)
    lines = answer.removesuffix("\r\n").split("\r\n")
    assert all(re.fullmatch(r"[a-z]=[\x20-\x7e]*", line) for line in lines), lines
    assert "m=audio 9 UDP/TLS/RTP/SAVPF 0" in lines
    assert "a=mid:audio-0" in lines
    assert "a=group:BUNDLE audio-0" in lines


def test_request_carries_an_sdp_body() -> None:
    sdp = "v=0\r\n"
    message = request("ACK", "t1", "ivr", "c1", to_tag="a", sdp=sdp)
    assert header(message, "Content-Type") == "application/sdp"
    assert header(message, "Content-Length") == str(len(sdp))
    assert body(message) == sdp
