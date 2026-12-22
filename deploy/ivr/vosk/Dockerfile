# syntax=docker/dockerfile:1
# Vosk speech recognition for the IVR (ADR 0035). Build context: deploy/ivr/vosk.
# Listens on 2700 on the private network only; Asterisk's listen.py streams callers' audio to it.
#
# This is Vosk's own WebSocket server (alphacep/vosk-server) with the small English model. The
# project's ready-made image is amd64 only and holds the 1.8 GB model, which can't take a phrase
# list, so the same server script is installed here, pinned by commit and checksum.
FROM python:3.13-slim AS model
ARG VOSK_MODEL=vosk-model-small-en-us-0.15
ADD --checksum=sha256:30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498 \
    https://alphacephei.com/vosk/models/${VOSK_MODEL}.zip /tmp/model.zip
RUN python3 -m zipfile -e /tmp/model.zip /tmp/model && mv "/tmp/model/${VOSK_MODEL}" /model

FROM python:3.13-slim
ARG VOSK_VERSION=0.3.45
ARG VOSK_SERVER_COMMIT=47998a26f232252f7baaed53dd8ce89d38bbfbce
# The server script uses websockets' older handler signature, which version 14 dropped.
ARG WEBSOCKETS_VERSION=13.1

# Vosk's arm64 build, which the servers run, needs libatomic; the base image doesn't have it.
# hadolint ignore=DL3008
RUN apt-get update \
 && apt-get install -y --no-install-recommends libatomic1 \
 && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir "vosk==${VOSK_VERSION}" "websockets==${WEBSOCKETS_VERSION}" \
 && useradd --system --uid 1000 --user-group --no-create-home vosk \
 # ADD would give a folder it creates the file's mode, which no one could enter.
 && mkdir /opt/vosk-server

ADD --chmod=644 --checksum=sha256:e43640b3db99b95f50fb7b0e1f8679a8cdd5c08a69e0a89ce96bfd37f38d62af \
    https://raw.githubusercontent.com/alphacep/vosk-server/${VOSK_SERVER_COMMIT}/websocket/asr_server.py \
    /opt/vosk-server/asr_server.py
COPY --from=model /model /opt/vosk-server/model

USER 1000:1000
WORKDIR /opt/vosk-server
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
EXPOSE 2700
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s \
  CMD ["python3", "-c", "from websockets.sync.client import connect; connect('ws://127.0.0.1:2700', open_timeout=4).close()"]
CMD ["python3", "asr_server.py", "model"]
