# syntax=docker/dockerfile:1
# The TURN relay for browser calls (ADR 0031): the official coturn image, Alpine variant, whose
# busybox has the `ip` the entry point uses to find which address reaches Asterisk.

FROM coturn/coturn:4.19.2-alpine

COPY --chmod=0755 docker-entrypoint.sh /usr/local/bin/turn-entrypoint.sh
COPY --chmod=0755 turn-config.sh /usr/local/bin/turn-config.sh
COPY turnserver.conf.template /etc/coturn/turnserver.conf.template
USER 65534:65533

EXPOSE 3478/udp 3478/tcp
# A Binding request needs credentials here (secure-stun), so the check only asks whether the
# server process is up.
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s CMD ["pgrep", "-x", "turnserver"]
ENTRYPOINT ["/usr/local/bin/turn-entrypoint.sh"]
