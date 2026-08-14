# Deploying book-me

Mirrors Staging-Totsuka: a VPS running the Next server under systemd, with
Caddy in front terminating TLS. Files in `deploy/`.

The one addition over a normal Next deploy is `/api/tls/ask` — Caddy calls it
before issuing a certificate for a hostname it has not seen, and it answers 200
only for hostnames we actually serve. Without it, on-demand TLS hands a valid
certificate to anyone who points DNS at the box.

## Once, per box

```bash
sudo useradd -r -m -d /srv/www/book-me bookme
sudo mkdir -p /etc/book-me
sudo install -m 600 -o root -g root /dev/null /etc/book-me/env
```

Put the environment in `/etc/book-me/env` — see `.env.example` for the full
annotated list. Outside the repo on purpose: `systemctl cat` prints unit files
but not `EnvironmentFile`, and a bad checkout cannot clobber it.

At minimum:

```
DATABASE_URL=postgresql://…
APP_URL=https://<the real domain>
BOOKING_EMAILS_ENABLED=1
RESEND_API_KEY=…
R2_ACCOUNT_ID=…            # without R2, uploads die on the next deploy
R2_ACCESS_KEY_ID=…
R2_SECRET_ACCESS_KEY=…
R2_BUCKET=…
R2_PUBLIC_URL=https://…
```

`APP_URL` is load-bearing beyond cosmetics: it is the origin the Twilio
signature is rebuilt from, the host the proxy treats as first-party, and the
base for every emailed manage link. Set it to the real domain before any real
user exists.

Then:

```bash
sudo cp deploy/bookme.service /etc/systemd/system/
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile
sudo systemctl daemon-reload
sudo systemctl enable --now bookme
sudo systemctl reload caddy
```

## Every deploy

```bash
cd /srv/www/book-me
git pull --ff-only
npm ci
npx prisma migrate deploy      # never `migrate dev` on a live database
npm run build
sudo systemctl restart bookme
```

`migrate deploy` applies pending migrations and nothing else. `migrate dev`
compares the schema against the database and will offer to reset it, which on
production is the last thing it ever does.

## TLS for customer domains — decide before going live

Domains bought through book-me are registered by us and land in our Cloudflare
account as **proxied** records. Cloudflare therefore terminates TLS for the
visitor, and an HTTP-01 challenge from Let's Encrypt is answered by Cloudflare
rather than reaching this box. On-demand issuance can fail for exactly the
domains we sell.

Pick one:

| Option | Cost | Notes |
|---|---|---|
| Cloudflare Origin CA cert, SSL mode "Full" | simplest | One long-lived cert here; only Cloudflare needs to trust it |
| Caddy + Cloudflare DNS plugin, DNS-01 | a custom Caddy build | We already hold a zone API token, so this works |
| Plain on-demand (as shipped) | none | Correct for domains pointed here directly, not for proxied ones |

The shipped Caddyfile is option 3, which is right for a future "connect a domain
you already own" flow and wrong for a domain we sold and proxied. This is the
one thing that will not work first try if it is skipped.

## Scheduled jobs

Not run by the app — add to cron:

```
0 * * * *  cd /srv/www/book-me && npm run sms:reminders        # hourly
0 */6 * * * cd /srv/www/book-me && npm run watch:domain -- booknow.me
```

## Webhooks to point at the box

| Provider | Path |
|---|---|
| Stripe (platform + connected accounts) | `/api/billing/webhook` |
| Twilio inbound SMS | `/api/sms/inbound` |

## Single process, deliberately

The rate limiter's counters and the host-resolution cache live in module
memory. That is correct for one instance and silently wrong for several — two
processes each get their own half of the rate limit. Read
`lib/security/rateLimit.ts` before scaling out.

## Backups

Postgres now holds bookings, client history and the deposit audit trail. There
is no backup configured. `pg_dump` on a cron and off-box storage, before the
first real user rather than after.
