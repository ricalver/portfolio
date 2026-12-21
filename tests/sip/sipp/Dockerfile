# syntax=docker/dockerfile:1
# SIPp for the IVR tests. Build context: tests/sip/sipp.
FROM ubuntu:26.04
# Unpinned for the same reason as deploy/ivr/asterisk/Dockerfile.
# hadolint ignore=DL3008
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends sip-tester \
 && rm -rf /var/lib/apt/lists/*
# The unprivileged ubuntu user that Ubuntu images ship.
USER 1000:1000
# Scenarios are mounted read-only at /scenarios; SIPp writes its error logs here.
WORKDIR /tmp
ENTRYPOINT ["sipp"]
