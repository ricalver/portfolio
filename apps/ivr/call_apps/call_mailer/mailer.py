"""Watches the folder Asterisk records browser calls into and emails each finished recording.

Asterisk records a call to a hidden file, ``.<call id>.wav``, and renames it to
``<call id>.wav`` once the call has ended (``extensions.conf``). So a file without the leading
dot is complete. The mailer sends it as an attachment and deletes it only after the mail server
has accepted it: a failed send is tried again on a later pass.
"""

from __future__ import annotations

import logging
import smtplib
import ssl
import time
import wave
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from pathlib import Path

from ivr_agi.config import CONFIG

log = logging.getLogger(__name__)

_LIMITS = CONFIG["call-mailer"]
KEEP = timedelta(days=_LIMITS.getfloat("keep_days"))
"""How long a recording that can't be sent is kept before it is deleted."""


class SettingsError(ValueError):
    """An environment variable is missing or has a value the mailer can't use."""


@dataclass(frozen=True)
class Settings:
    """Where recordings are, who gets them, and the mail server that takes them."""

    folder: Path
    to: str
    sender: str
    host: str
    port: int
    user: str = ""
    password: str = field(default="", repr=False)
    daily_limit: int = _LIMITS.getint("daily_limit")

    @classmethod
    def from_env(cls, env: Mapping[str, str]) -> Settings:
        """Reads the ``CALL_MAIL_*`` variables; raises `SettingsError` if one is unusable."""

        def required(name: str) -> str:
            value = env.get(name, "")
            if not value:
                raise SettingsError(f"{name} is not set")
            return value

        def number(name: str, default: int) -> int:
            value = env.get(name) or str(default)
            if not (value.isascii() and value.isdigit()):
                raise SettingsError(f"{name} is not a whole number")
            return int(value)

        user, password = env.get("CALL_MAIL_SMTP_USER", ""), env.get("CALL_MAIL_SMTP_PASSWORD", "")
        if bool(user) != bool(password):
            raise SettingsError("set both CALL_MAIL_SMTP_USER and CALL_MAIL_SMTP_PASSWORD, or none")
        return cls(
            folder=Path(required("CALL_MAIL_FOLDER")),
            to=required("CALL_MAIL_TO"),
            sender=required("CALL_MAIL_FROM"),
            host=required("CALL_MAIL_SMTP_HOST"),
            port=number("CALL_MAIL_SMTP_PORT", 587),
            user=user,
            password=password,
            daily_limit=number("CALL_MAIL_DAILY_LIMIT", _LIMITS.getint("daily_limit")),
        )


def finished(folder: Path) -> list[Path]:
    """Returns the recordings of calls that have ended, oldest first."""
    done = [path for path in folder.glob("*.wav") if not path.name.startswith(".")]
    return sorted(done, key=lambda path: path.stat().st_mtime)


def call_seconds(recording: Path) -> int | None:
    """Returns how long ``recording`` is, to the nearest second, or None if it isn't valid WAV."""
    try:
        with wave.open(str(recording), "rb") as audio:
            return round(audio.getnframes() / audio.getframerate())
    except (wave.Error, EOFError):
        return None


def compose_email(recording: Path, settings: Settings) -> EmailMessage:
    """Builds the email for ``recording``, with the audio attached.

    It names the call by its Asterisk id, the ``call=`` of the IVR's log lines.
    """
    seconds = call_seconds(recording)
    length = "unknown" if seconds is None else f"{seconds // 60}:{seconds % 60:02}"
    # Asterisk last wrote the file as the call ended.
    ended = datetime.fromtimestamp(recording.stat().st_mtime, UTC)
    started = ended - timedelta(seconds=seconds or 0)

    message = EmailMessage()
    message["To"] = settings.to
    message["From"] = settings.sender
    message["Subject"] = f"Browser call, {started:%b %d, %Y %H:%M} UTC, length {length}"
    message["Date"] = formatdate()
    message["Message-ID"] = make_msgid(domain=settings.sender.rpartition("@")[2])
    message.set_content(
        "Someone called the IVR from the browser phone. The recording is attached.\n\n"
        f"Started: {started:%Y-%m-%d %H:%M:%S} UTC\n"
        f"Length: {length}\n"
        f"Call id in the IVR's log: {recording.stem}\n"
    )
    message.add_attachment(
        recording.read_bytes(),
        maintype="audio",
        subtype="wav",
        filename=f"browser-call-{started:%Y%m%d-%H%M%S}Z.wav",
    )
    return message


def send(message: EmailMessage, settings: Settings) -> None:
    """Hands ``message`` to the mail server.

    With a user name it signs in, and only over TLS. Without one it sends in the clear, which is
    for the local test inbox. An error after the server took the message is not a failure: sending
    it again would only repeat the email.
    """
    accepted = False
    try:
        with smtplib.SMTP(
            settings.host, settings.port, timeout=_LIMITS.getfloat("smtp_seconds")
        ) as server:
            if settings.user:
                server.starttls(context=ssl.create_default_context())
                server.login(settings.user, settings.password)
            server.send_message(message)
            accepted = True
    except (smtplib.SMTPException, OSError) as error:
        if not accepted:
            raise
        log.warning("the mail server took the email, then failed: %s", type(error).__name__)


class Mailer:
    """Sends finished recordings, at most ``daily_limit`` of them per UTC day."""

    def __init__(self, settings: Settings) -> None:
        """Starts with nothing sent today."""
        self.settings = settings
        self._day: date | None = None
        self._sent = 0

    def run(self) -> None:
        """Sends recordings as they finish, forever."""
        log.info("watching %s", self.settings.folder)
        while True:
            time.sleep(_LIMITS.getfloat("poll_seconds" if self.run_once() else "retry_seconds"))

    def run_once(self) -> bool:
        """Sends every finished recording once; returns False if any send failed."""
        self._delete_expired()
        all_sent = True
        for recording in finished(self.settings.folder):
            if self._limit_reached():
                log.warning("call=%s not sent: daily limit reached, deleted", recording.stem)
                recording.unlink(missing_ok=True)
                continue
            try:
                send(compose_email(recording, self.settings), self.settings)
            except (smtplib.SMTPException, OSError) as error:
                # The name only: a mail server's reply can hold the owner's address.
                log.error("call=%s not sent: %s", recording.stem, type(error).__name__)
                all_sent = False
                continue
            self._sent += 1
            recording.unlink(missing_ok=True)
            log.info("call=%s sent", recording.stem)
        return all_sent

    def _limit_reached(self) -> bool:
        """Says whether today's emails are used up; the count starts over each UTC day."""
        today = datetime.now(UTC).date()
        if today != self._day:
            self._day, self._sent = today, 0
        return self._sent >= self.settings.daily_limit

    def _delete_expired(self) -> None:
        """Deletes recordings older than `KEEP`, also those a stopped Asterisk left unfinished."""
        oldest = time.time() - KEEP.total_seconds()
        for recording in self.settings.folder.glob("*.wav"):
            try:
                expired = recording.stat().st_mtime < oldest
            except FileNotFoundError:
                continue  # Asterisk removes its unfinished files itself.
            if expired:
                log.warning("call=%s expired unsent, deleted", recording.stem.lstrip("."))
                recording.unlink(missing_ok=True)
