# syntax=docker/dockerfile:1
# Asterisk for the sample IVR. Build context: deploy/ivr/asterisk, plus the IVR app (apps/ivr)
# as the named context `ivr-app` (compose.yaml).
# Asterisk 22 LTS from Ubuntu 26.04 LTS: security fixes until 2028, arm64 and amd64 (ADR 0026).
FROM ubuntu:26.04

# Ubuntu LTS ships security fixes as new package versions, so versions aren't pinned: a pin
# would break the build as soon as the archive drops the old one.
# hadolint ignore=DL3008
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      asterisk iproute2 python3 sox \
 && rm -rf /var/lib/apt/lists/* \
 # Keep only asterisk.conf (its module path is per-architecture) and the tone tables; the IVR
 # brings every other config, so none of the package's samples can load.
 && find /etc/asterisk -mindepth 1 ! -name asterisk.conf ! -name indications.conf -delete

COPY --chown=asterisk:asterisk config/ /etc/asterisk/
# The IVR app: its dialplan, its prompts and the script that speaks them.
# hadolint ignore=DL3022
COPY --from=ivr-app --chown=asterisk:asterisk extensions.conf prompts.ini /etc/asterisk/
# hadolint ignore=DL3022
COPY --from=ivr-app --chmod=755 ivr_agi/tts.py /usr/share/asterisk/agi-bin/tts.py
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN mkdir -p /var/cache/asterisk/tts /var/run/asterisk \
 && chown -R asterisk:asterisk /etc/asterisk /var/cache/asterisk /var/lib/asterisk \
      /var/spool/asterisk /var/log/asterisk /var/run/asterisk

# The asterisk user comes from the package, so its uid isn't fixed here.
# hadolint ignore=DL3066
USER asterisk
# 8088: SIP over WebSocket. 5060/udp: SIPp tests. 10000-10099/udp: RTP.
EXPOSE 8088 5060/udp 10000-10099/udp
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s \
  CMD ["asterisk", "-rx", "core show version"]
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
