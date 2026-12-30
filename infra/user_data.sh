#!/bin/bash
set -euxo pipefail

exec > >(tee /var/log/beumerang-web-deploy.log) 2>&1
export DEBIAN_FRONTEND=noninteractive

apt-get update
apt-get install -y --no-install-recommends ca-certificates curl git
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y --no-install-recommends docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker

if [ -d /opt/beumerang-web-preview/.git ]; then
  git -C /opt/beumerang-web-preview fetch --all --prune
else
  git clone "${repo_url}" /opt/beumerang-web-preview
fi
git -C /opt/beumerang-web-preview checkout "${repo_ref}"
cd /opt/beumerang-web-preview
docker compose up -d --build

for attempt in $(seq 1 60); do
  if curl -fsS http://127.0.0.1/health; then
    echo "Preview server healthy"
    exit 0
  fi
  sleep 2
done

echo "Preview server did not become healthy" >&2
exit 1
