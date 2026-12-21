# syntax=docker/dockerfile:1
# Piper text to speech for the IVR's prompts (ADR 0026). Build context: deploy/ivr/piper.
# Listens on 5000 on the private network only; Asterisk's tts.py posts prompt text to it.
FROM python:3.13-slim

ARG PIPER_VERSION=1.9.2
ARG PIPER_VOICE=en_US-lessac-medium

RUN pip install --no-cache-dir "piper-tts[http]==${PIPER_VERSION}" \
 && useradd --system --uid 1000 --user-group --home-dir /data --create-home piper

USER 1000:1000
WORKDIR /data
# The voice is downloaded at build time, so the container needs no internet when it runs.
RUN python3 -m piper_tts.download_voices --data-dir /data "${PIPER_VOICE}"

ENV PIPER_VOICE=${PIPER_VOICE}
EXPOSE 5000
HEALTHCHECK --interval=10s --timeout=5s --start-period=90s \
  CMD ["python3", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5000/health', timeout=4)"]
CMD ["sh", "-c", "exec python3 -m piper_tts.http_server --host 0.0.0.0 --port 5000 --data-dir /data -m \"$PIPER_VOICE\""]
