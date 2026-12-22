#!/bin/sh
# Writes turnserver.conf from the environment and runs coturn in the foreground. The relay may
# reach exactly one peer, Asterisk, found by its compose service name; every other address is
# denied. An unset secret gets a random value, so a stack started without one issues nothing
# that works.
set -eu

random_secret() {
  head -c 32 /dev/urandom | base64 | tr -d '/+='
}

: "${TURN_SECRET:=$(random_secret)}"
: "${TURN_REALM:=rcalvert.dev}"
: "${TURN_PEER_HOST:=asterisk}"

# Asterisk's address, and the address of ours that reaches it: relays are opened there, on the
# private network, never on the DMZ side.
peer_ip=$(getent ahostsv4 "${TURN_PEER_HOST}" | awk 'NR == 1 { print $1 }')
[ -n "${peer_ip}" ] || { echo "cannot resolve ${TURN_PEER_HOST}" >&2; exit 1; }
relay_ip=$(ip -o -4 route get "${peer_ip}" | sed -n 's/.* src \([0-9.]*\).*/\1/p')
[ -n "${relay_ip}" ] || { echo "no route to ${TURN_PEER_HOST} (${peer_ip})" >&2; exit 1; }

sed -e "s|@TURN_SECRET@|${TURN_SECRET}|" \
    -e "s|@TURN_REALM@|${TURN_REALM}|" \
    -e "s|@TURN_PEER_IP@|${peer_ip}|" \
    -e "s|@TURN_RELAY_IP@|${relay_ip}|" \
    /etc/coturn/turnserver.conf.template > /tmp/turnserver.conf
unset TURN_SECRET

echo "TURN relay on ${relay_ip}, peers limited to ${TURN_PEER_HOST} (${peer_ip})"
exec turnserver -c /tmp/turnserver.conf
