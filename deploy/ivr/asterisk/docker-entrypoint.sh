#!/bin/sh
# Fills pjsip.conf from the environment, speaks the prompts once in the background, then runs
# Asterisk in the foreground. Unset passwords get a random value, so a stack started without
# test settings still has no known credentials.
set -eu

random_secret() {
  head -c 24 /dev/urandom | base64 | tr -d '/+='
}

: "${SIP_BROWSER_PASSWORD:=$(random_secret)}"
: "${SIP_TESTER_PASSWORD:=$(random_secret)}"
: "${SIP_ALLOWED_NET:?set SIP_ALLOWED_NET to the private network, such as 172.31.250.0/24}"

sed -e "s|@SIP_BROWSER_PASSWORD@|${SIP_BROWSER_PASSWORD}|" \
    -e "s|@SIP_TESTER_PASSWORD@|${SIP_TESTER_PASSWORD}|" \
    -e "s|@SIP_ALLOWED_NET@|${SIP_ALLOWED_NET}|" \
    /etc/asterisk/pjsip.conf.template > /etc/asterisk/pjsip.conf
unset SIP_BROWSER_PASSWORD SIP_TESTER_PASSWORD

/usr/share/asterisk/agi-bin/tts.py --warm &

exec asterisk -f -n -vvv
