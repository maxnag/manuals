#!/usr/bin/env bash
# Prepares a fresh Ubuntu LTS server (24.04 or 26.04) for the app; safe to run again.
#   scp deploy/setup.sh root@<server>:
#   ssh root@<server> bash setup.sh "<public key of the deploy workflow>"
# Installs Docker, opens only SSH, HTTP and HTTPS, creates the user "deploy" the workflow signs in as and the directory
# /opt/manuals with the uploads directory; the workflow writes /opt/manuals/.env. Prints the host key of the server for
# the variable SERVER_SSH_KNOWN_HOSTS.
set -euo pipefail

APP_DIR=/opt/manuals
UPLOADS_DIR=$APP_DIR/data/uploads
DEPLOY_USER=deploy
# Docker Engine from the official repository, a fixed version rather than the newest
DOCKER_VERSION=29.9.3
# The API runs as the user "node" of the Node.js image: uid and gid 1000.
APP_UID=1000

if [[ $EUID -ne 0 ]]; then
  echo "Run as root: sudo bash $0 \"<deploy public key>\"" >&2
  exit 1
fi

# shellcheck source=/dev/null
. /etc/os-release
if [[ $ID != ubuntu || ! $VERSION_ID =~ ^(24|26)\.04$ ]]; then
  echo "Ubuntu LTS 24.04 or 26.04 expected, found $PRETTY_NAME" >&2
  exit 1
fi

DEPLOY_KEY=${1:-}

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get upgrade -yq
apt-get install -yq ca-certificates curl ufw unattended-upgrades

if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh -s -- --version "$DOCKER_VERSION"
fi
systemctl enable --now docker

ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash "$DEPLOY_USER"
fi
usermod -aG docker "$DEPLOY_USER"

if [[ -n $DEPLOY_KEY ]]; then
  install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh"
  keys=/home/$DEPLOY_USER/.ssh/authorized_keys
  touch "$keys"
  grep -qxF "$DEPLOY_KEY" "$keys" || echo "$DEPLOY_KEY" >>"$keys"
  chown "$DEPLOY_USER:$DEPLOY_USER" "$keys"
  chmod 600 "$keys"
fi

if [[ -s /root/.ssh/authorized_keys ]]; then
  printf 'PasswordAuthentication no\nPermitRootLogin prohibit-password\n' >/etc/ssh/sshd_config.d/99-manuals.conf
  systemctl reload ssh
else
  echo "Warning: root has no SSH key, password login is left on" >&2
fi

install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR" "$APP_DIR/backups"
install -d -o "$APP_UID" -g "$APP_UID" "$APP_DIR/data" "$UPLOADS_DIR"

echo "Server ready: $(docker --version), ufw: $(ufw status | head -1)"
echo "SERVER_SSH_KNOWN_HOSTS (the address you put into SERVER_HOST, a space, then):"
cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub
