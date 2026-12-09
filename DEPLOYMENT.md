# Tuggo Taxi: VPS par deployment (taxi.tuggo.in)

Server: `200.97.165.152` (Ubuntu 24.04, 2 CPU, 7.8 GB RAM, swap nahi).
Admin panel aur API: **https://taxi.tuggo.in**. User/Owner apps ka base URL: `https://taxi.tuggo.in/api/v1`.

## Is server par pehle se kya hai (haath nahi lagana)

Survey 9 Dec 2026 (sirf padha, kuch badla nahi):

| Cheez | Kis ka hai |
|---|---|
| `/root/Tuggo/Backend`, root ka PM2 (9 process: `indian-foods-*`) | Purana app (tuggo.in), Node 20 |
| Ports 5000, 5001, 5002 | Purana app |
| `/var/www/tuggo`, `/var/www/uploads` | Purana app ka frontend aur uploads |
| `/etc/nginx/sites-available/tuggo.conf`, `conf.d/tuggo-limits.conf` | tuggo.in ki Nginx config (zones `api_limit`, `perip`) |
| `/etc/letsencrypt/live/tuggo.in` | tuggo.in ka certificate |
| Redis (127.0.0.1:6379), system Node 20 (`/usr/bin/node`) | Purana app |
| Firewall (ufw): sirf OpenSSH + Nginx Full | Waisa hi rahega |

**Dhyan dein:** purane app ka PM2 auto-start set nahi hai (`pm2-root` service nahi). Server reboot hua to purana app apne aap wapas nahi chalega. Ise theek karna purane app wale ka faisla hai; Tuggo Taxi ka setup ispe asar nahi daalta.

## Tuggo Taxi ke naye, alag naam

| Cheez | Naam |
|---|---|
| Linux user | `tuggotaxi` (apna Node 24 `~/.local/node` me, apna PM2) |
| Code | `/var/www/tuggo-taxi` |
| Uploads, backups | `/var/tuggo-taxi/uploads`, `/var/tuggo-taxi/backups` |
| API port | `5100` (firewall bahar se band rakhta hai; sirf Nginx se) |
| PM2 app | `taxi-api`, systemd service `pm2-tuggotaxi` |
| Nginx | `sites-available/zz-taxi.tuggo.in.conf`, `snippets/taxi-tuggo-proxy.conf`, zone `taxi_auth` |
| Certificate | `/etc/letsencrypt/live/taxi.tuggo.in` (alag) |

System-wide sirf ye judta hai: naya user, Nginx ki do nayi files (phir `reload`, jo chalte connections nahi todta), naya certificate, aur MongoDB service (sirf localhost). System ka Node, root ka PM2, purani Nginx files, firewall: kuch nahi badalta.

```
Browser / apps ──https──> Nginx ─┬─ taxi.tuggo.in /api/* → 127.0.0.1:5100 (tuggotaxi PM2)
                                 ├─ taxi.tuggo.in baaki  → /var/www/tuggo-taxi/admin/dist
                                 └─ tuggo.in            → purana app (jaisa tha)
```

## 0. Shuru karne se pehle

- [ ] **SMS provider (launch ke liye zaroori).** Production me OTP bhejna band hai ([sms.js](backend/src/modules/auth/sms.js)). Iske bina admin panel chalega, lekin user/owner login nahi.
- [ ] **Razorpay keys.** Bina keys production me payment band. Pehle `rzp_test_` keys.
- [ ] **DNS (Cloudflare):** `tuggo.in` ke DNS me `taxi` A record → `200.97.165.152`, **DNS only (grey cloud)**. Orange cloud baad me chahiye to pehle SSL mode **Full (strict)** aur Nginx me `real_ip_header CF-Connecting-IP`.
- [x] **MongoDB:** isi server par (step 3).

## 1. Naya user aur folders (root)

```bash
adduser --disabled-password --gecos "" tuggotaxi
mkdir -p /var/www/tuggo-taxi /var/tuggo-taxi/uploads /var/tuggo-taxi/backups
chown -R tuggotaxi:tuggotaxi /var/www/tuggo-taxi /var/tuggo-taxi
chmod 700 /var/tuggo-taxi/uploads /var/tuggo-taxi/backups   # KYC files
```

## 2. Node 24 aur PM2, sirf tuggotaxi ke liye ✅ (9 Dec 2026)

nodejs.org ka official tarball, SHA256 milaa kar, `~/.local/node` me (nvm ya system install nahi):

```bash
sudo -iu tuggotaxi bash -c '
  cd /tmp && BASE=https://nodejs.org/dist/latest-v24.x
  FILE=$(curl -fsSL $BASE/SHASUMS256.txt | awk "/linux-x64.tar.xz\$/{print \$2}")
  curl -fsSLO $BASE/$FILE && curl -fsSL $BASE/SHASUMS256.txt | grep " $FILE\$" | sha256sum -c -
  mkdir -p ~/.local/node && tar -xJf $FILE -C ~/.local/node --strip-components=1 && rm $FILE
  echo "export PATH=\"\$HOME/.local/node/bin:\$PATH\"" >> ~/.profile
  ~/.local/node/bin/npm install -g pm2
'
```

Laga hua: Node v24.23.0, PM2 7.1.4. `sudo -iu tuggotaxi` se login karne par `node`, `pm2` yahi wale milte hain. System ka `/usr/bin/node` (v20) aur root ka PM2 waise hi.

## 3. MongoDB, isi server par ✅ (9 Dec 2026)

Laga hua: MongoDB 8.0.40 (official apt repo `/etc/apt/sources.list.d/mongodb-org-8.0.list`), service `mongod`, sirf `127.0.0.1:27017`, replica set `rs0`, auth + keyfile (`/etc/mongod-keyfile`), cache 1 GB. Original config: `/etc/mongod.conf.orig`.

| User | Kahan rakha (chmod 600) | Kaam |
|---|---|---|
| `root` (admin DB) | `/root/.tuggo-taxi-mongo-root` | Sirf maintenance |
| `tuggotaxi` (readWrite `tuggo_taxi`) | `/home/tuggotaxi/.tuggo-taxi-mongo-uri` | App ka `MONGO_URI` |

Passwords server par random bane; kahin aur nahi likhe. Admin shell:

```bash
mongosh "$(grep ^uri= /root/.tuggo-taxi-mongo-root | cut -d= -f2-)"
```

Doosre server par dobara banana ho to: apt repo + `apt install mongodb-org`, upar wali `mongod.conf` (`replication.replSetName: rs0`, `security.authorization: enabled`, `keyFile`, `bindIp: 127.0.0.1`, `cacheSizeGB: 1`), `rs.initiate`, phir localhost se pehla `root` user aur `tuggotaxi` user.

## 4. Code (tuggotaxi)

Repo public hai, key nahi chahiye:

```bash
sudo -iu tuggotaxi git clone https://github.com/appzetogit/Tuggo.git /var/www/tuggo-taxi
```

## 5. `backend/.env` (tuggotaxi, `chmod 600`)

`/var/www/tuggo-taxi/backend/.env`:

```ini
NODE_ENV=production
PORT=5100
MONGO_URI=<cat /home/tuggotaxi/.tuggo-taxi-mongo-uri>
CORS_ORIGIN=https://taxi.tuggo.in
JWT_SECRET=<openssl rand -hex 48>
UPLOAD_DIR=/var/tuggo-taxi/uploads
TRUST_PROXY=1
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
SEED_ADMIN_EMAIL=<super admin ka email>
SEED_ADMIN_PASSWORD=<kam se kam 8 characters>
```

Pehli login ke baad Account page se super admin ka password badlein aur `SEED_ADMIN_PASSWORD` `.env` se hata dein.

## 6. Pehla deploy

```bash
sudo -iu tuggotaxi bash /var/www/tuggo-taxi/deploy/deploy.sh
sudo -iu tuggotaxi bash -c 'cd /var/www/tuggo-taxi/backend && npm run seed'
sudo -iu tuggotaxi pm2 install pm2-logrotate
```

Reboot ke baad `taxi-api` apne aap chale. `pm2 startup` ek command dikhata hai; wahi root se chalayein. Ye sirf naya `pm2-tuggotaxi` service banata hai:

```bash
sudo -iu tuggotaxi pm2 startup systemd -u tuggotaxi --hp /home/tuggotaxi
```

## 7. Nginx + HTTPS (root)

Sirf nayi files; `tuggo.conf` aur `default` ko haath nahi lagana.

```bash
cp /var/www/tuggo-taxi/deploy/nginx/taxi-tuggo-proxy.conf /etc/nginx/snippets/
cp /var/www/tuggo-taxi/deploy/nginx/zz-taxi.tuggo.in.conf /etc/nginx/sites-available/
ln -s /etc/nginx/sites-available/zz-taxi.tuggo.in.conf /etc/nginx/sites-enabled/
chmod o+x /var/www/tuggo-taxi /var/www/tuggo-taxi/admin
nginx -t && systemctl reload nginx
curl -sI -H "Host: tuggo.in" http://127.0.0.1/ | head -1   # purani site abhi bhi wahi jawab de
certbot --nginx -d taxi.tuggo.in --redirect -m <email> --agree-tos
```

`nginx -t` fail ho to `reload` mat karein; nayi symlink hata kar dekhein. Certbot sirf `taxi.tuggo.in` wale block ko badalta hai; renewal pehle se chal rahe `certbot.timer` se hota hai.

## 8. Razorpay webhook

URL `https://taxi.tuggo.in/api/v1/payments/webhook`, event `payment.captured`, secret = `.env` ka `RAZORPAY_WEBHOOK_SECRET`. Auto-capture on.

## 9. Backup (tuggotaxi)

```bash
sudo -iu tuggotaxi crontab -e
30 2 * * * bash /var/www/tuggo-taxi/deploy/backup.sh >> /var/tuggo-taxi/backups/backup.log 2>&1
```

Backups ko roz is server ke bahar bhi bhejein. Restore:

```bash
mongorestore --uri="$MONGO_URI" --gzip --archive=/var/tuggo-taxi/backups/db-<date>.archive.gz --drop
tar -xzf /var/tuggo-taxi/backups/uploads-<date>.tar.gz -C /var/tuggo-taxi
```

## 10. Deploy ke baad check

- [ ] `curl https://taxi.tuggo.in/api/v1/health` → `database: up`
- [ ] **tuggo.in waisa hi chal raha hai** (site, API, `sudo pm2 list` me sab online)
- [ ] `https://taxi.tuggo.in` par admin login, refresh par login bana rahe
- [ ] Admin me Brands/Models, Radius, Settings
- [ ] SMS provider ke baad: app se OTP, KYC, car upload
- [ ] Razorpay test key se top-up aur booking payment
- [ ] `/api/v1/docs` 404 (production me sahi)

## Roz ka kaam

| Kaam | Command |
|---|---|
| Naya code | `sudo -iu tuggotaxi bash /var/www/tuggo-taxi/deploy/deploy.sh` |
| Rollback | `sudo -iu tuggotaxi env REF=<commit-id> bash /var/www/tuggo-taxi/deploy/deploy.sh` |
| Logs / status | `sudo -iu tuggotaxi pm2 logs taxi-api` |
| `.env` ke baad | `... pm2 restart taxi-api --update-env` |

**Root ka `pm2` command Tuggo Taxi ke liye kabhi mat chalayein:** wo purane app ka PM2 hai.

## Seemayein

- Ek hi API process (uploads local disk par). Do server ke liye pehle S3 jaisi storage.
- Swap nahi hai: memory bhar gayi to koi process band ho sakta hai. Swap jodna system-wide badlav hai, alag se tay karein.
- Swagger docs production me band; app developers ke liye `backend/docs/` ka Postman collection.
