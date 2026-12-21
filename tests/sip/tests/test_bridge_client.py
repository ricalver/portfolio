"""Unit tests for the bridge client's tokens and SIP messages; no stack needed."""

from __future__ import annotations

import jwt

from sip_harness.bridge_client import (
    TOKEN_AUDIENCE,
    TOKEN_ISSUER,
    TOKEN_SECRET,
    call_token,
    header,
    invite,
    request,
)


def test_call_token_has_the_claims_the_bridge_checks() -> None:
    claims = jwt.decode(
        call_token(issued=1_000, lifetime=60),
        TOKEN_SECRET,
        algorithms=["HS256"],
        audience=TOKEN_AUDIENCE,
        issuer=TOKEN_ISSUER,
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
