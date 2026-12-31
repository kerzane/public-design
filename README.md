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
