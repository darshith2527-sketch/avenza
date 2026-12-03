# Deploying SeatSure (Vercel + Neon, free tiers)

About 10 minutes. You need a GitHub account and a Vercel account.

## 1. Put the code on GitHub

Create an **empty** repository called `seatsure` on GitHub (no README, no
.gitignore — the project already has them). Then, inside the unzipped folder:

```bash
git init
git add .
git commit -m "SeatSure: seat booking engine"
git branch -M main
git remote add origin https://github.com/<your-username>/seatsure.git
git push -u origin main
```

`.env.local` is in `.gitignore`, so no local passwords are pushed.

## 2. Import it into Vercel

Vercel dashboard → **Add New… → Project** → import `seatsure` → **Deploy**.

**The first build is expected to fail** with
`DATABASE_URL is not set`. That is deliberate: the build sets up the database,
and there isn't one yet. Failing loudly beats deploying a site that crashes on
its first visitor.

## 3. Add the database

In the project: **Storage → Create Database → Neon (Serverless Postgres)** →
create it (free plan) → **Connect** it to the `seatsure` project for all
environments. This sets `DATABASE_URL` for you.

## 4. Redeploy

**Deployments** → the failed deployment → **⋯ → Redeploy**.

This time the build log shows:

```
No schema found — creating tables…
Seeded: 200 seats, 4 shows.
```

Your link is the **Domains** entry on the project page, e.g.
`https://seatsure-<something>.vercel.app`.

## What happens on later deploys

Every deploy runs `lib/db/setup.ts`, which **never deletes anything**: it only
creates tables if they're missing, and tops up future shows. Bookings survive
redeploys. Shows roll forward automatically (every 3 hours, always 4 ahead), so
the demo never runs out of bookable shows.

## Optional: a reset button for demo rehearsals

`POST /api/dev/reset` wipes bookings. It answers 404 unless the environment
variable `ENABLE_DEV_ROUTES` is exactly `true`. Leave it unset on a public link —
anyone with the URL could wipe your demo mid-presentation. If you want it for
rehearsals, set it, rehearse, then remove it and redeploy before the real demo.

## Before demo day

Neon's free tier pauses an idle database. The first request after a pause
takes a few seconds. **Open the link once, about two minutes before you
present.**
