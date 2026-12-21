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
# The IVR and the DTMF echo app must share this one. A random one leaves option 4 unable to
# connect, which the IVR says to the caller.
: "${SIP_BRIDGE_PASSWORD:=$(random_secret)}"
# The DTMF echo app's compose service name; Docker's DNS finds its address.
: "${DTMF_ECHO_HOST:=dtmf-echo}"
printf '%s' "${DTMF_ECHO_HOST}" | grep -Eq '^[A-Za-z0-9.-]+$' \
  || { echo "DTMF_ECHO_HOST must be a host name" >&2; exit 1; }
: "${SIP_ALLOWED_NET:=$(own_networks)}"
# Browser calls are taken only from the SIP bridge, found by its compose service name.
: "${SIP_BRIDGE_HOST:=sip-bridge}"
[ -n "${SIP_ALLOWED_NET}" ] || { echo "no network found for the SIP ACL" >&2; exit 1; }

sed -e "s|@SIP_TESTER_PASSWORD@|${SIP_TESTER_PASSWORD}|" \
    -e "s|@SIP_BRIDGE_PASSWORD@|${SIP_BRIDGE_PASSWORD}|" \
    -e "s|@SIP_BRIDGE_HOST@|${SIP_BRIDGE_HOST}|" \
    -e "s|@DTMF_ECHO_HOST@|${DTMF_ECHO_HOST}|" \
    -e "s|@SIP_ALLOWED_NET@|${SIP_ALLOWED_NET}|" \
    /etc/asterisk/pjsip.conf.template > /etc/asterisk/pjsip.conf
unset SIP_TESTER_PASSWORD SIP_BRIDGE_PASSWORD

# Tests set IVR_NOTICE_LOG to read the IVR's notices from a shared volume (compose.test.yaml).
# A restarted container keeps its logger.conf, so the line is added only once; twice would log
# every notice twice.
if [ -n "${IVR_NOTICE_LOG:-}" ]; then
  line="${IVR_NOTICE_LOG} => notice"
  grep -qxF "${line}" /etc/asterisk/logger.conf || printf '%s\n' "${line}" >> /etc/asterisk/logger.conf
fi

/usr/share/asterisk/agi-bin/tts.py --warm &

exec asterisk -f -n -vvv
