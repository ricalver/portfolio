#!/bin/sh
# Prints coturn's config: the template ($1), then the settings that come from the environment.
# Every value is checked first, and written with printf, never put through sed or the shell, so
# characters such as & | / in a secret are written as they are. Exits 1 on a bad value.
#
#   TURN_SECRET     the shared secret: at least 32 printable characters, no spaces, quotes,
#                   backslashes, ] or #, which coturn's config parser could misread
#   TURN_REALM      a host name
#   TURN_LISTEN_IP  the IPv4 address browsers reach (the DMZ side)
#   TURN_RELAY_IP   the IPv4 address relays open on (the private side)
#   TURN_PEER_IP    the IPv4 address of the one allowed peer, Asterisk
set -eu

fail() {
  echo "turn-config: $1" >&2
  exit 1
}

check_ipv4() {
  printf '%s' "$2" | grep -Eqx '((25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])' ||
    fail "$1 is not an IPv4 address"
}

template=${1:?usage: turn-config.sh TEMPLATE}
secret=${TURN_SECRET:?TURN_SECRET is unset}
realm=${TURN_REALM:?TURN_REALM is unset}

# printf counts bytes here; a newline anywhere would start a new config line.
[ "${#secret}" -ge 32 ] || fail "TURN_SECRET must be at least 32 characters"
[ "$(printf '%s' "${secret}" | wc -l)" -eq 0 ] || fail "TURN_SECRET has a line break"
if printf '%s' "${secret}" | LC_ALL=C grep -q "[^!\$%&()*+,./0-9:;<=>?@A-Z^_\`a-z{|}~[-]"; then
  fail "TURN_SECRET may hold only printable characters other than space, quotes, \\, ] and #"
fi
printf '%s' "${realm}" | grep -Eqx '[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?' ||
  fail "TURN_REALM is not a host name"
check_ipv4 TURN_LISTEN_IP "${TURN_LISTEN_IP:-}"
check_ipv4 TURN_RELAY_IP "${TURN_RELAY_IP:-}"
check_ipv4 TURN_PEER_IP "${TURN_PEER_IP:-}"

cat "${template}"
printf '\n# From the environment (turn-config.sh)\n'
printf 'listening-ip=%s\n' "${TURN_LISTEN_IP}"
printf 'relay-ip=%s\n' "${TURN_RELAY_IP}"
printf 'allowed-peer-ip=%s\n' "${TURN_PEER_IP}"
printf 'realm=%s\n' "${realm}"
printf 'static-auth-secret=%s\n' "${secret}"
