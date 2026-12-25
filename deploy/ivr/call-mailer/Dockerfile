# syntax=docker/dockerfile:1
# Emails recordings of browser calls to the owner (ADR 0037). Build context: deploy/ivr/call-mailer,
# plus the IVR app (apps/ivr) as the named context `ivr-app` (compose.yaml).
FROM python:3.13-slim

# Asterisk writes the recordings and this container deletes them once sent, so both are in one
# group with a fixed id, the same as in deploy/ivr/asterisk/Dockerfile. A new volume takes the
# folder's owner and mode from the image that mounts it first, so both images make it alike.
RUN groupadd --gid 2000 call-recordings \
 && useradd --system --uid 2000 --gid 2000 --no-create-home mailer \
 && install -d -o mailer -g call-recordings -m 2770 /var/spool/calls

# hadolint ignore=DL3022
COPY --from=ivr-app call_apps/ /opt/call-mailer/call_apps/
# hadolint ignore=DL3022
COPY --from=ivr-app ivr_agi/ /opt/call-mailer/ivr_agi/

USER 2000:2000
WORKDIR /opt/call-mailer
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
CMD ["python3", "-m", "call_apps.call_mailer"]
