#!/usr/bin/env bash
set -euo pipefail

# =====================================================================
# ISOLATED DEPLOYMENT SCRIPT FOR attendance.example.com
# RED-LINE RULE: NEVER TOUCH /var/www/nasr-anbar, nasr-anbar PM2,
#                anbar.example.com Nginx, or existing cron jobs!
# =====================================================================

DOMAIN="attendance.example.com"
APP_DIR="/var/www/karkard"
APP_NAME="karkard-site"
BACKUP_DIR="/root/backups/karkard"
ARCHIVE="/root/karkard-deploy.tar.gz"

echo "=========================================="
echo "  Karkard System - Isolated VPS Installer"
echo "  Domain: https://${DOMAIN}"
echo "  Target dir: ${APP_DIR}"
echo "=========================================="

# 1. Read-only pre-flight inspection
echo "[1/8] Read-only pre-flight check..."
pm2 list || true
ss -tulpn || netstat -tulpn || true
ls -la /var/www/
ls -la /etc/nginx/sites-enabled/
free -h
swapon --show || true

# 2. Preserve existing port on re-run, otherwise choose free port (prefer 3010; fallback 3011, 3020)
PORT=""
if pm2 describe "${APP_NAME}" >/dev/null 2>&1 && [ -f "/etc/nginx/sites-available/${DOMAIN}" ]; then
  EXISTING_PORT=$(grep -oE '127\.0\.0\.1:[0-9]+' "/etc/nginx/sites-available/${DOMAIN}" | head -n1 | cut -d: -f2 || true)
  if [ -n "${EXISTING_PORT}" ]; then
    PORT="${EXISTING_PORT}"
    echo "✅ Preserving existing ${APP_NAME} port: ${PORT}"
  fi
fi
if [ -z "${PORT}" ]; then
  for CANDIDATE in 3010 3011 3020 3030; do
    if ! ss -tln | awk '{print $4}' | grep -qE "(:|\])${CANDIDATE}$"; then
      PORT="${CANDIDATE}"
      break
    fi
  done
fi
if [ -z "${PORT}" ]; then
  echo "ERROR: No free port found among 3010, 3011, 3020, 3030!"
  exit 1
fi
echo "✅ Selected port: ${PORT}"

# 3. Ensure at least 2GB total Swap WITHOUT running swapoff on active swap
TOTAL_SWAP_MB=$(free -m | awk '/^Swap:/ {print $2}')
echo "Current total swap: ${TOTAL_SWAP_MB} MB"
if [ "${TOTAL_SWAP_MB:-0}" -lt 1536 ]; then
  echo "[2/8] Expanding swap safely via additive /swapfile2 (1536MB)..."
  if [ ! -f /swapfile2 ]; then
    fallocate -l 1536M /swapfile2 || dd if=/dev/zero of=/swapfile2 bs=1M count=1536
    chmod 600 /swapfile2
    mkswap /swapfile2
  fi
  swapon /swapfile2 || true
  grep -q '/swapfile2' /etc/fstab || echo '/swapfile2 none swap sw 0 0' >> /etc/fstab
  free -h
  swapon --show
else
  echo "[2/8] Swap is already sufficient (${TOTAL_SWAP_MB} MB)."
fi

# 4. Verify required system tools (never upgrade global Node.js!)
echo "[3/8] Checking system tools (node, sqlite3, nginx, certbot, pm2)..."
node -v
npm -v
if ! command -v sqlite3 >/dev/null 2>&1; then
  DEBIAN_FRONTEND=noninteractive apt-get update -y && DEBIAN_FRONTEND=noninteractive apt-get install -y sqlite3
fi
if ! command -v certbot >/dev/null 2>&1; then
  DEBIAN_FRONTEND=noninteractive apt-get update -y && DEBIAN_FRONTEND=noninteractive apt-get install -y certbot python3-certbot-nginx
fi

# 5. Extract isolated project archive ONLY inside /var/www/karkard
echo "[4/8] Extracting archive into ${APP_DIR}..."
mkdir -p "${APP_DIR}"
if [ -f "${ARCHIVE}" ]; then
  tar -xzf "${ARCHIVE}" -C "${APP_DIR}"
else
  echo "ERROR: Archive ${ARCHIVE} not found!"
  exit 1
fi

cd "${APP_DIR}"

# Generate isolated production .env if missing
if [ ! -f .env ]; then
  JWT_RAND=$(openssl rand -hex 32)
  cat > .env <<EOF
DATABASE_URL="file:./dev.db"
JWT_SECRET="${JWT_RAND}"
USE_HTTPS="true"
EOF
  chmod 600 .env
  echo "Created isolated production .env"
fi

# 6. Install, push schema, import real Excel (only if Worker table empty), build with capped heap
echo "[5/8] Installing deps, pushing SQLite schema, importing real data & building..."
npm install --no-audit --no-fund
npx prisma generate
npx prisma db push

WORKER_COUNT=$(sqlite3 prisma/dev.db "SELECT COUNT(*) FROM Worker;" 2>/dev/null || echo "0")
if [ "${WORKER_COUNT}" = "0" ]; then
  echo "Importing real Excel data into /var/www/karkard/prisma/dev.db..."
  npm run db:import
else
  echo "Existing Worker rows (${WORKER_COUNT}) detected — skipping destructive import."
fi

NODE_OPTIONS="--max-old-space-size=1280" npm run build

# 7. Start ONLY the isolated PM2 process (never pm2 restart all / delete all!)
echo "[6/8] Starting isolated PM2 process ${APP_NAME} on port ${PORT}..."
pm2 delete "${APP_NAME}" 2>/dev/null || true
pm2 start npm --name "${APP_NAME}" -- start -- -p "${PORT}"
pm2 save

# 8. Configure isolated Nginx server block (preserve existing SSL config if present!)
echo "[7/8] Configuring isolated Nginx block for ${DOMAIN}..."
if [ -f "/etc/nginx/sites-available/${DOMAIN}" ] && grep -q "ssl_certificate" "/etc/nginx/sites-available/${DOMAIN}"; then
  echo "✅ Existing SSL Nginx config detected for ${DOMAIN} — preserving it untouched."
else
  cat > "/etc/nginx/sites-available/${DOMAIN}" <<EOF
server {
    listen 80;
    server_name ${DOMAIN};

    client_max_body_size 15M;

    location / {
        proxy_pass http://127.0.0.1:${PORT};
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
    }
}
EOF

  ln -sf "/etc/nginx/sites-available/${DOMAIN}" "/etc/nginx/sites-enabled/${DOMAIN}"
  nginx -t
  systemctl reload nginx

  # SSL certificate ONLY for attendance.example.com
  certbot --nginx -d "${DOMAIN}" --non-interactive --agree-tos --register-unsafely-without-email || \
    echo "⚠️ Certbot returned non-zero; check DNS/Cloudflare or run: certbot --nginx -d ${DOMAIN}"
fi

# 9. Add isolated daily SQLite backup cron (30-day retention) without altering existing cronjobs
echo "[8/8] Adding isolated daily SQLite backup cron (30-day retention)..."
mkdir -p "${BACKUP_DIR}"
cat > /usr/local/bin/backup-karkard.sh <<EOF
#!/usr/bin/env bash
DATE=\$(date +%F_%H-%M)
mkdir -p "${BACKUP_DIR}"
sqlite3 "${APP_DIR}/prisma/dev.db" ".backup '${BACKUP_DIR}/dev-\${DATE}.db'"
find "${BACKUP_DIR}" -type f -mtime +30 -delete
EOF
chmod +x /usr/local/bin/backup-karkard.sh
EXISTING_CRON=$(crontab -l 2>/dev/null || true)
(printf "%s\n" "${EXISTING_CRON}" | grep -v "backup-karkard.sh" | grep -v "^$" || true; echo "30 3 * * * /usr/local/bin/backup-karkard.sh") | crontab -

echo ""
echo "=========================================="
echo "  POST-DEPLOY VERIFICATION (BOTH SITES)"
echo "=========================================="
pm2 list
echo "--- anbar.example.com ---"
curl -sS -o /dev/null -w "HTTP %{http_code}\n" -I https://anbar.example.com || true
echo "--- attendance.example.com ---"
curl -sS -o /dev/null -w "HTTP %{http_code}\n" http://127.0.0.1:${PORT}/api/health || true
curl -sS http://127.0.0.1:${PORT}/api/health || true
echo ""
curl -sS -o /dev/null -w "HTTPS HTTP %{http_code}\n" -I https://${DOMAIN} || true
echo "=========================================="
echo "  DEPLOYMENT COMPLETE!"
echo "=========================================="
