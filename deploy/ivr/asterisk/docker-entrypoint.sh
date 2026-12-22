#!/bin/sh
# Fills pjsip.conf from the environment, speaks the prompts once in the background, then runs
# Asterisk in the foreground. An unset tester password gets a random value, so a stack started
# without test settings still has no known credentials.
set -eu

random_secret() {
  head -c 24 /dev/urandom | base64 | tr -d '/+='
}

# The networks this container is on, such as 192.0.2.0/24, comma separated. Asterisk sits on the
# private network only, so by default only that network may send SIP.
own_networks() {
  ip -o -4 addr show scope global | awk '{print $4}' | python3 -c \
    'import ipaddress, sys; print(",".join(str(ipaddress.ip_interface(a).network) for a in sys.stdin.read().split()))'
}

: "${SIP_TESTER_PASSWORD:=$(random_secret)}"
: "${SIP_ALLOWED_NET:=$(own_networks)}"
# Browser calls are taken only from the SIP bridge, found by its compose service name.
: "${SIP_BRIDGE_HOST:=sip-bridge}"
[ -n "${SIP_ALLOWED_NET}" ] || { echo "no network found for the SIP ACL" >&2; exit 1; }

# SIPp's UDP transport listens on SIP_TEST_HOST, a name only the test stack's own network
# knows (compose.test.yaml). Without it, the transport sits on loopback, out of reach. It
# never listens on the private network, which the TURN relay can reach (ADR 0031).
if [ -n "${SIP_TEST_HOST:-}" ]; then
  test_ip=$(getent ahostsv4 "${SIP_TEST_HOST}" | awk 'NR == 1 { print $1 }')
  [ -n "${test_ip}" ] || { echo "cannot resolve ${SIP_TEST_HOST}" >&2; exit 1; }
  SIP_TEST_BIND="${test_ip}:5060"
else
  SIP_TEST_BIND="127.0.0.1:5070"
fi

# Every value goes into sed below, where & | or \ would change the result, so each must match
# what it is before it is used.
matches() {
  printf '%s' "$2" | grep -Eqx "$1"
}
matches '[A-Za-z0-9._~-]{8,128}' "${SIP_TESTER_PASSWORD}" ||
  { echo "SIP_TESTER_PASSWORD may hold only letters, digits and . _ ~ -" >&2; exit 1; }
matches '[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?' "${SIP_BRIDGE_HOST}" ||
  { echo "SIP_BRIDGE_HOST is not a host name" >&2; exit 1; }
matches '[0-9./]+(,[0-9./]+)*' "${SIP_ALLOWED_NET}" ||
  { echo "SIP_ALLOWED_NET is not a list of IPv4 networks" >&2; exit 1; }
matches '[0-9.]+:[0-9]+' "${SIP_TEST_BIND}" ||
  { echo "the SIPp transport address is not IPv4:port" >&2; exit 1; }

sed -e "s|@SIP_TESTER_PASSWORD@|${SIP_TESTER_PASSWORD}|" \
    -e "s|@SIP_BRIDGE_HOST@|${SIP_BRIDGE_HOST}|" \
    -e "s|@SIP_ALLOWED_NET@|${SIP_ALLOWED_NET}|" \
    -e "s|@SIP_TEST_BIND@|${SIP_TEST_BIND}|" \
    /etc/asterisk/pjsip.conf.template > /etc/asterisk/pjsip.conf
unset SIP_TESTER_PASSWORD

# Tests set IVR_NOTICE_LOG to read the IVR's notices from a shared volume (compose.test.yaml).
# A restarted container keeps its logger.conf, so the line is added only once; twice would log
# every notice twice.
if [ -n "${IVR_NOTICE_LOG:-}" ]; then
  line="${IVR_NOTICE_LOG} => notice"
  grep -qxF "${line}" /etc/asterisk/logger.conf || printf '%s\n' "${line}" >> /etc/asterisk/logger.conf
fi

/usr/share/asterisk/agi-bin/tts.py --warm &

exec asterisk -f -n -vvv
