#!/usr/bin/env bash

set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "Usage: ./scripts/open-port.sh <port>"
  exit 1
fi

PORT="$1"

if ! [[ "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1 || PORT > 65535 )); then
  echo "Port must be an integer between 1 and 65535."
  exit 1
fi

if ! command -v ufw >/dev/null 2>&1; then
  echo "ufw is not installed. Install it first or open TCP port $PORT with your firewall tool."
  exit 1
fi

if [[ "$(id -u)" -ne 0 ]]; then
  echo "This script must be run with sudo so it can update ufw rules."
  exit 1
fi

ufw allow "${PORT}/tcp"

LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"

if [[ -n "${LAN_IP:-}" ]]; then
  echo "Port $PORT/tcp is now allowed through ufw."
  echo "LAN access hint: http://${LAN_IP}:${PORT}"
else
  echo "Port $PORT/tcp is now allowed through ufw."
  echo "LAN access hint: http://<your-lan-ip>:${PORT}"
fi
