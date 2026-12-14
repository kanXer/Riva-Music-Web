# Riva Music — Cloudflare Worker Proxy Setup Guide

Ye folder (`cloudflare-worker/`) me aapka complete Cloudflare Worker code aur fast setup files hain.
Isse deploy karne ke baad Next.js app ki saari Music API requests (YouTube Music, YouTube Player, Audio Stream, JioSaavn, Cover Art) Cloudflare Edge ke through jayengi.

---

## Fast Setup (2 Options — koi bhi ek choose karo)

### Option A: CLI se 1 minute me Deploy (Recommended)

```bash
cd cloudflare-worker
npm install
npx wrangler login
npx wrangler deploy
```

Deploy hone ke baad terminal me aisa URL milega:
`https://riva-music-proxy.<your-subdomain>.workers.dev`

*(Optional Security)* Agar aap chahte ho ki sirf aapki app hi ye worker use kare:
```bash
npx wrangler secret put PROXY_SECRET
```
Koi bhi random password/secret daal dein (e.g. `my-super-secret-123`).

---

### Option B: Cloudflare Dashboard se Copy-Paste (No CLI needed)

1. [dash.cloudflare.com](https://dash.cloudflare.com) par login karein.
2. Left sidebar me **Workers & Pages** -> **Create** -> **Create Worker** par click karein.
3. Naam dein (e.g. `riva-music-proxy`) aur **Deploy** click karein.
4. **Edit code** button par click karein, purana code hata kar `cloudflare-worker/worker.js` ka poora code paste karein, aur **Deploy** click karein.
5. Worker URL copy karein (e.g. `https://riva-music-proxy.yourname.workers.dev`).
6. *(Optional Security)* Worker ke **Settings -> Variables and Secrets** me `PROXY_SECRET` add karein.

---

## Next.js App me Connect Kaise Karein

Project root ke `.env` file (ya Vercel Environment Variables) me ye add karein:

```env
CF_WORKER_URL=https://riva-music-proxy.<your-subdomain>.workers.dev
# Optional (sirf tab lagayein agar worker me PROXY_SECRET set kiya hai):
# CF_WORKER_SECRET=my-super-secret-123
```

Phir Next.js dev server restart / redeploy karein:
```bash
npm run dev
```

---

## Test Kaise Karein

Browser ya curl se check karein:
```bash
curl "https://riva-music-proxy.<your-subdomain>.workers.dev/health"
```
Response aana chahiye:
```json
{"ok":true,"service":"riva-music-cf-worker"}
```
