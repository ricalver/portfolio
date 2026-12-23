"""Reads the test inbox (Mailpit) that the call mailer sends to in the test stack.

It holds the emails of ``pnpm ivr:up``'s stack; a person can read them at http://localhost:8025.
"""

from __future__ import annotations

import json
import os
import time
import urllib.parse
import urllib.request
from typing import Any

MAILPIT_URL = os.environ.get("MAILPIT_URL", "http://mailpit:8025")
"""Mailpit's address; ``compose.test.yaml`` sets it."""


def get(path: str) -> bytes:
    """Returns the answer to a GET of Mailpit's API at ``path``."""
    with urllib.request.urlopen(f"{MAILPIT_URL}/api/v1/{path}", timeout=10) as answer:
        return answer.read()


def call_emails(call: str, wait: float = 30) -> list[dict[str, Any]]:
    """Returns the emails about ``call``, an Asterisk call id, waiting up to ``wait`` seconds.

    Each is a message as Mailpit describes it: ``To``, ``Subject``, ``Text``, ``Attachments``.
    """
    query = urllib.parse.urlencode({"query": f'"{call}"'})
    deadline = time.monotonic() + wait
    while True:
        found = json.loads(get(f"search?{query}"))["messages"]
        if found or time.monotonic() > deadline:
            return [json.loads(get(f"message/{message['ID']}")) for message in found]
        time.sleep(0.5)


def attachment(email: dict[str, Any]) -> bytes:
    """Returns the content of ``email``'s first attachment."""
    return get(f"message/{email['ID']}/part/{email['Attachments'][0]['PartID']}")
