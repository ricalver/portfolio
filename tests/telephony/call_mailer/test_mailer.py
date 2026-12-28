"""Unit tests for `call_apps.call_mailer.mailer`, against a real SMTP server here (aiosmtpd)."""

from __future__ import annotations

import os
import time
import wave
from collections.abc import Iterator
from email import message_from_bytes, policy
from email.message import EmailMessage
from pathlib import Path

import pytest
from aiosmtpd.controller import Controller
from aiosmtpd.smtp import SMTP, AuthResult, Envelope, Session

from call_apps.call_mailer.mailer import KEEP, Mailer, Settings, SettingsError, finished
from ivr_agi.config import CONFIG

ENV = {
    "CALL_MAIL_FOLDER": "/calls",
    "CALL_MAIL_TO": "owner@portfolio.test",
    "CALL_MAIL_FROM": "ivr@portfolio.test",
    "CALL_MAIL_SMTP_HOST": "mailpit",
}


class Inbox:
    """An aiosmtpd handler that keeps each email, or refuses them all."""

    def __init__(self) -> None:
        """Starts empty and accepting."""
        self.emails: list[EmailMessage] = []
        self.refuse = False
        self.goodbye = "221 Bye"

    async def handle_DATA(self, server: SMTP, session: Session, envelope: Envelope) -> str:
        """Answers one email, as aiosmtpd asks its handler to."""
        if self.refuse:
            return "451 try again later"
        assert isinstance(envelope.content, bytes)
        self.emails.append(message_from_bytes(envelope.content, policy=policy.default))
        return "250 OK"

    async def handle_QUIT(self, server: SMTP, session: Session, envelope: Envelope) -> str:
        """Answers the client's goodbye."""
        return self.goodbye


@pytest.fixture
def inbox() -> Inbox:
    return Inbox()


@pytest.fixture
def settings(inbox: Inbox, tmp_path: Path, unused_tcp_port: int) -> Iterator[Settings]:
    server = Controller(inbox, hostname="127.0.0.1", port=unused_tcp_port)
    server.start()
    yield Settings(
        folder=tmp_path, to=ENV["CALL_MAIL_TO"], sender=ENV["CALL_MAIL_FROM"],
        host="127.0.0.1", port=unused_tcp_port,
    )  # fmt: skip
    server.stop()


def record(folder: Path, name: str, seconds: int = 1) -> Path:
    """Writes ``seconds`` of silence to ``name``, in the format Asterisk records."""
    path = folder / name
    with wave.open(str(path), "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(8000)
        audio.writeframes(b"\0\0" * 8000 * seconds)
    return path


def test_a_finished_recording_is_emailed_and_deleted(settings: Settings, inbox: Inbox) -> None:
    recording = record(settings.folder, "1766470000.12.wav", seconds=75)
    audio = recording.read_bytes()

    assert Mailer(settings).run_once()

    [email] = inbox.emails
    assert email["To"] == settings.to
    assert email["From"] == settings.sender
    assert "1:15" in email["Subject"]
    assert "1766470000.12" in email.get_body(("plain",)).get_content()
    [attachment] = email.iter_attachments()
    assert attachment.get_content_type() == "audio/wav"
    assert attachment.get_filename().endswith(".wav")
    assert attachment.get_content() == audio
    assert not recording.exists()


def test_a_call_still_being_recorded_is_left_alone(settings: Settings, inbox: Inbox) -> None:
    recording = record(settings.folder, ".1766470000.12.wav")
    assert Mailer(settings).run_once()
    assert inbox.emails == []
    assert recording.exists()


def test_a_refused_email_is_kept_and_sent_later(settings: Settings, inbox: Inbox) -> None:
    recording = record(settings.folder, "1.1.wav")
    mailer = Mailer(settings)

    inbox.refuse = True
    assert not mailer.run_once()
    assert recording.exists()

    inbox.refuse = False
    assert mailer.run_once()
    assert len(inbox.emails) == 1
    assert not recording.exists()


def test_an_error_after_the_email_was_taken_does_not_repeat_it(
    settings: Settings, inbox: Inbox
) -> None:
    recording = record(settings.folder, "1.1.wav")
    inbox.goodbye = "451 try again later"
    mailer = Mailer(settings)
    assert mailer.run_once()
    assert mailer.run_once()
    assert len(inbox.emails) == 1
    assert not recording.exists()


def test_a_mail_server_that_is_down_loses_nothing(settings: Settings, tmp_path: Path) -> None:
    recording = record(tmp_path, "1.1.wav")
    # Port 1 is reserved, and nothing listens on it.
    down = Settings(
        folder=tmp_path, to=settings.to, sender=settings.sender, host="127.0.0.1", port=1
    )
    assert not Mailer(down).run_once()
    assert recording.exists()


def test_a_password_is_never_sent_without_tls(
    tmp_path: Path, inbox: Inbox, unused_tcp_port: int
) -> None:
    # The server offers no STARTTLS but would take a password in the clear, so only the mailer
    # itself keeps it from being sent.
    passwords: list[object] = []

    def authenticate(
        server: SMTP, session: Session, envelope: Envelope, mechanism: str, data: object
    ) -> AuthResult:
        passwords.append(data)
        return AuthResult(success=True)

    server = Controller(
        inbox, hostname="127.0.0.1", port=unused_tcp_port,
        authenticator=authenticate, auth_require_tls=False,
    )  # fmt: skip
    server.start()
    record(tmp_path, "1.1.wav")
    signed_in = Settings(
        folder=tmp_path, to=ENV["CALL_MAIL_TO"], sender=ENV["CALL_MAIL_FROM"],
        host="127.0.0.1", port=unused_tcp_port, user="user", password="secret",
    )  # fmt: skip
    try:
        assert not Mailer(signed_in).run_once()
    finally:
        server.stop()
    assert passwords == []
    assert inbox.emails == []


def test_a_recording_that_is_not_valid_wav_is_still_sent(settings: Settings, inbox: Inbox) -> None:
    (settings.folder / "1.1.wav").write_bytes(b"")
    assert Mailer(settings).run_once()
    assert "unknown" in inbox.emails[0]["Subject"]


def test_calls_past_the_daily_limit_are_deleted_unsent(settings: Settings, inbox: Inbox) -> None:
    for number in range(3):
        record(settings.folder, f"1.{number}.wav")
    limited = Settings(
        folder=settings.folder, to=settings.to, sender=settings.sender,
        host=settings.host, port=settings.port, daily_limit=2,
    )  # fmt: skip
    assert Mailer(limited).run_once()
    assert len(inbox.emails) == 2
    assert finished(settings.folder) == []


@pytest.mark.parametrize("name", ["1.1.wav", ".1.1.wav"])
def test_an_old_recording_is_deleted_unsent(settings: Settings, inbox: Inbox, name: str) -> None:
    recording = record(settings.folder, name)
    old = time.time() - KEEP.total_seconds() - 60
    os.utime(recording, (old, old))
    assert Mailer(settings).run_once()
    assert inbox.emails == []
    assert not recording.exists()


def test_a_recording_that_vanishes_does_not_stop_the_mailer(
    settings: Settings, inbox: Inbox
) -> None:
    # Listed but gone by the time it is read, like a file Asterisk removes in between.
    (settings.folder / ".1.1.wav").symlink_to(settings.folder / "gone")
    record(settings.folder, "2.2.wav")
    assert Mailer(settings).run_once()
    assert len(inbox.emails) == 1


def test_settings_come_from_the_environment() -> None:
    settings = Settings.from_env(ENV)
    assert (settings.host, settings.port, settings.daily_limit) == (
        "mailpit",
        587,
        CONFIG["call-mailer"].getint("daily_limit"),
    )
    assert settings.user == ""


@pytest.mark.parametrize("name", list(ENV))
def test_a_missing_setting_is_named(name: str) -> None:
    with pytest.raises(SettingsError, match=name):
        Settings.from_env({**ENV, name: ""})


def test_a_port_that_is_not_a_number_is_refused() -> None:
    with pytest.raises(SettingsError, match="CALL_MAIL_SMTP_PORT"):
        Settings.from_env({**ENV, "CALL_MAIL_SMTP_PORT": "smtp"})


def test_a_user_without_a_password_is_refused() -> None:
    with pytest.raises(SettingsError, match="CALL_MAIL_SMTP_PASSWORD"):
        Settings.from_env({**ENV, "CALL_MAIL_SMTP_USER": "user"})


def test_the_password_is_not_in_the_settings_text() -> None:
    settings = Settings.from_env(
        {**ENV, "CALL_MAIL_SMTP_USER": "user", "CALL_MAIL_SMTP_PASSWORD": "secret"}
    )
    assert "secret" not in repr(settings)
