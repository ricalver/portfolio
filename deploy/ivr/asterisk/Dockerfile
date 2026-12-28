# syntax=docker/dockerfile:1
# Asterisk for the sample IVR. Build context: deploy/ivr/asterisk, plus the IVR app (apps/ivr)
# as the named context `ivr-app` (compose.yaml).
#
# Stages: `runtime` is what gets deployed. `test` adds pytest, uv and SIPp on top of that same
# image, so the tests run where the IVR runs (compose.test.yaml, service ivr-tests). The last
# stage is `runtime` again, so a plain build gives the deployable image.
# Asterisk 22 LTS from Ubuntu 26.04 LTS: security fixes until 2028, arm64 and amd64 (ADR 0026).
FROM ubuntu:26.04 AS runtime

# Ubuntu LTS ships security fixes as new package versions, so versions aren't pinned: a pin
# would break the build as soon as the archive drops the old one.
# hadolint ignore=DL3008
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      asterisk iproute2 python3 python3-websockets sox \
 && rm -rf /var/lib/apt/lists/* \
 # Keep only asterisk.conf (its module path is per-architecture) and the tone tables; the IVR
 # brings every other config, so none of the package's samples can load.
 && find /etc/asterisk -mindepth 1 ! -name asterisk.conf ! -name indications.conf -delete

COPY --chown=asterisk:asterisk config/ /etc/asterisk/
# The IVR app: its dialplan, its prompts, and the scripts that speak them and hear the caller.
# Asterisk runs the scripts in agi-bin; Python finds the ivr_agi and
# call_apps packages beside them.
# hadolint ignore=DL3022
COPY --from=ivr-app --chown=asterisk:asterisk extensions.conf call_apps/dtmf-echo.conf call_apps/call-return.conf /etc/asterisk/
# hadolint ignore=DL3022
COPY --from=ivr-app --chmod=755 agi-bin/ /usr/share/asterisk/agi-bin/
# hadolint ignore=DL3022
COPY --from=ivr-app ivr_agi/ /usr/share/asterisk/agi-bin/ivr_agi/
# hadolint ignore=DL3022
COPY --from=ivr-app call_apps/ /usr/share/asterisk/agi-bin/call_apps/
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN mkdir -p /var/cache/asterisk/tts /var/run/asterisk /var/log/ivr \
 && chown -R asterisk:asterisk /etc/asterisk /var/cache/asterisk /var/lib/asterisk \
      /var/spool/asterisk /var/log/asterisk /var/run/asterisk /var/log/ivr

# Browser calls are recorded here for the call mailer (ADR 0037). The two containers share the
# group and its id, so the mailer can delete what it has sent (deploy/ivr/call-mailer).
RUN groupadd --gid 2000 call-recordings \
 && usermod --append --groups call-recordings asterisk \
 && install -d -o asterisk -g call-recordings -m 2770 /var/spool/calls

# The asterisk user comes from the package, so its uid isn't fixed here.
# hadolint ignore=DL3066
USER asterisk
# 8088: SIP over WebSocket. 5060/udp: SIPp tests. 10000-10099/udp: RTP.
EXPOSE 8088 5060/udp 10000-10099/udp
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s \
  CMD ["asterisk", "-rx", "core show version"]
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]

# The deployed image plus the test tools: pytest, uv, SIPp, and tcpdump for the DTMF counts
# (ivr-capture in compose.test.yaml). Needs the repo as the named context `repo`.
FROM runtime AS test
# Back to root to install the test tools; the last USER below drops it again.
USER 0
# hadolint ignore=DL3008
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      python3-pip sip-tester tcpdump \
 && rm -rf /var/lib/apt/lists/*
ARG UV_VERSION=0.14.0
RUN pip install --no-cache-dir --break-system-packages "uv==${UV_VERSION}"
# The venv lives outside /repo, so the read-only repo mount can't hide it, and uses the
# image's own Python: the one tts.py runs on, not the version in the repo's .python-version.
ENV UV_PROJECT_ENVIRONMENT=/opt/venv \
    UV_PYTHON_PREFERENCE=only-system \
    UV_PYTHON=/usr/bin/python3 \
    UV_LINK_MODE=copy \
    PYTHONDONTWRITEBYTECODE=1
WORKDIR /repo
# The locked dev tools and both workspace packages, installed now: the private network has no
# internet when the tests run.
# hadolint ignore=DL3022
COPY --from=repo pyproject.toml uv.lock ./
# hadolint ignore=DL3022
COPY --from=repo apps/ivr/pyproject.toml apps/ivr/
# hadolint ignore=DL3022
COPY --from=repo apps/ivr/ivr_agi apps/ivr/ivr_agi
# hadolint ignore=DL3022
COPY --from=repo apps/ivr/call_apps apps/ivr/call_apps
# hadolint ignore=DL3022
COPY --from=repo tests/telephony/pyproject.toml tests/telephony/
# hadolint ignore=DL3022
COPY --from=repo tests/telephony/telephony_harness tests/telephony/telephony_harness
# /listeners: where ivr-listeners writes Asterisk's sockets; a new volume takes its owner.
RUN uv sync --locked --no-cache \
 && chown -R asterisk:asterisk /opt/venv \
 && install -d -o asterisk -g asterisk /listeners
# hadolint ignore=DL3066
USER asterisk
ENV UV_NO_SYNC=1 \
    PYTEST_ADDOPTS="-p no:cacheprovider"
HEALTHCHECK NONE
ENTRYPOINT []
CMD ["uv", "run", "pytest"]

# Default build target: the deployable image.
FROM runtime
