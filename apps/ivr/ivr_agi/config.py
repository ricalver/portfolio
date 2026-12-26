"""The IVR's settings: ``ivr.ini`` for how it works, ``prompts.ini`` for what is said.

Both files are in this package, so their place is the same in the Asterisk image, in the call
mailer's and in a checkout. They are read once, when a script starts, so an edit counts from the
next call on. The tests import the same `CONFIG`.
"""

from __future__ import annotations

from configparser import ConfigParser
from pathlib import Path

FILES = tuple(Path(__file__).with_name(name) for name in ("ivr.ini", "prompts.ini"))


def read_config(*files: Path) -> ConfigParser:
    """Returns the settings in ``files``. A missing file is an error."""
    config = ConfigParser(interpolation=None)
    for path in files:
        with path.open(encoding="utf-8") as file:
            config.read_file(file)
    return config


CONFIG = read_config(*FILES)
"""The settings of this IVR."""
