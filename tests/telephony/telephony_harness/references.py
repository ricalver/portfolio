"""Makes each test's newest call recording its verified reference: ``pnpm ivr:references``.

Listen to the newest recordings first. A reference is committed, and ``test_recordings.py``
compares every later recording of that test with it.
"""

from __future__ import annotations

import sys

from telephony_harness.ivr_stack import RECORDINGS, promote_references


def main() -> int:
    """Promotes the references in ``IVR_RECORDINGS`` and lists them; 1 if recording is off."""
    if RECORDINGS is None:
        print("IVR_RECORDINGS is not set: run this in the ivr-tests container", file=sys.stderr)
        return 1
    for reference in promote_references(RECORDINGS):
        print(reference.name)
    return 0


if __name__ == "__main__":
    sys.exit(main())
