#!/bin/sh
# Finds the addresses coturn needs by compose service name, writes its config with
# turn-config.sh and runs it in the foreground. The relay listens only where browsers reach it
# (the DMZ side, TURN_LISTEN_HOST, a name only the DMZ network knows), opens relays only on
# the address that reaches Asterisk, and may reach no peer but Asterisk. An unset secret gets a
# random value, so a stack started without one issues nothing that works.
set -eu

random_secret() {
  head -c 32 /dev/urandom | base64 | tr -d '/+='
}

resolve() {
  getent ahostsv4 "$1" | awk 'NR == 1 { print $1 }'
}

: "${TURN_SECRET:=$(random_secret)}"
: "${TURN_REALM:=rcalvert.dev}"
: "${TURN_PEER_HOST:=asterisk}"
: "${TURN_LISTEN_HOST:=turn}"

TURN_PEER_IP=$(resolve "${TURN_PEER_HOST}")
[ -n "${TURN_PEER_IP}" ] || { echo "cannot resolve ${TURN_PEER_HOST}" >&2; exit 1; }
TURN_LISTEN_IP=$(resolve "${TURN_LISTEN_HOST}")
[ -n "${TURN_LISTEN_IP}" ] || { echo "cannot resolve ${TURN_LISTEN_HOST}" >&2; exit 1; }
TURN_RELAY_IP=$(ip -o -4 route get "${TURN_PEER_IP}" | sed -n 's/.* src \([0-9.]*\).*/\1/p')
[ -n "${TURN_RELAY_IP}" ] || { echo "no route to ${TURN_PEER_HOST}" >&2; exit 1; }
export TURN_SECRET TURN_REALM TURN_PEER_IP TURN_LISTEN_IP TURN_RELAY_IP

turn-config.sh /etc/coturn/turnserver.conf.template > /tmp/turnserver.conf
unset TURN_SECRET

echo "TURN relay listening on ${TURN_LISTEN_IP}, relaying from ${TURN_RELAY_IP}" \
  "to ${TURN_PEER_HOST} (${TURN_PEER_IP}) only"
exec turnserver -c /tmp/turnserver.conf
