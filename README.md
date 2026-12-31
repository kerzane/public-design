# Public design platform (test site)

## Run locally
    docker compose up --build
Then open http://localhost

## Publish: static host
Connect this repo to a static host (e.g. Cloudflare). No build command; output directory: `web`.

## Publish: any server with Docker
    git clone <repo> && cd <repo>
    SITE_ADDRESS=yourdomain.ie docker compose up -d --build
The domain's A record must point to the server first.

## API and database (Cloudflare only for now)
`api/` serves `/api/baseline`, which builds site models and keeps them in Cloudflare D1.
The database tables are in `api/schema.sql`. Run it all locally with:

    npx wrangler d1 execute public-design --local --file api/schema.sql
    npx wrangler dev

The Docker setup serves the pages only, without models.
