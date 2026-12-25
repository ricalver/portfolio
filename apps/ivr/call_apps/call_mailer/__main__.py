"""Runs the mailer until it is stopped: ``python -m call_apps.call_mailer``."""

from __future__ import annotations

import logging
import os
import sys

from call_apps.call_mailer.mailer import Mailer, Settings, SettingsError


def main() -> int:
    """Runs the mailer with the environment's settings; returns 1 if they are wrong."""
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s", stream=sys.stdout)
    try:
        settings = Settings.from_env(os.environ)
    except SettingsError as error:
        logging.error("%s", error)
        return 1
    Mailer(settings).run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
