#!/usr/bin/env bash
# Naya code server par lagane ke liye. Sirf `tuggotaxi` user se:
#   sudo -iu tuggotaxi bash /var/www/tuggo-taxi/deploy/deploy.sh
# Purane commit par wapas (rollback):
#   sudo -iu tuggotaxi env REF=<commit-id> bash /var/www/tuggo-taxi/deploy/deploy.sh
set -euo pipefail

# Poora script ek function me: git checkout ye file badal de to bhi chalta hua script na toote
main() {
  local APP_DIR=/var/www/tuggo-taxi
  local BRANCH=${BRANCH:-main}
  local TARGET=${REF:-origin/$BRANCH}
  local PORT=5100

  # Root se chala to app root ke PM2 (purane apps wale) me chala jata: rok do
  if [ "$(id -un)" != "tuggotaxi" ]; then
    echo "Ye script sirf tuggotaxi user se chalayein: sudo -iu tuggotaxi bash $APP_DIR/deploy/deploy.sh" >&2
    return 1
  fi
  # Node 24 tuggotaxi ke home se (system ka Node 20 purane apps ka hai)
  export PATH="$HOME/.local/node/bin:$PATH"
  case "$(node -v)" in v24.*) ;; *) echo "Node 24 nahi mila: $(command -v node)" >&2; return 1 ;; esac

  cd "$APP_DIR"
  echo "==> Code laa rahe hain ($TARGET)"
  git fetch --prune origin
  git checkout -B "$BRANCH" "$TARGET"

  echo "==> Backend dependencies"
  cd "$APP_DIR/backend"
  npm ci --omit=dev

  echo "==> Admin build"
  cd "$APP_DIR/admin"
  npm ci
  npm run build

  echo "==> API restart"
  cd "$APP_DIR"
  pm2 startOrReload deploy/ecosystem.config.cjs --update-env
  pm2 save

  echo "==> Health check"
  for _ in $(seq 1 20); do
    if curl -fsS "http://127.0.0.1:$PORT/api/v1/health" >/dev/null; then
      echo "API up. Deploy ho gaya: $(git rev-parse --short HEAD)"
      return 0
    fi
    sleep 1
  done
  echo "API 20 second me up nahi hui. Logs: pm2 logs taxi-api --lines 100" >&2
  return 1
}

main "$@"
