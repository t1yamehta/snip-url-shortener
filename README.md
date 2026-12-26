# Snip: URL shortener with click analytics

Create short links (with optional custom aliases) and see clicks by day, referrer and device.

**Stack:** Node.js, built-in SQLite, plain HTML/CSS/JS. No dependencies.

## Run
Needs Node 22.13 or newer.

    npm start      # http://localhost:3000
    npm test

## API
| Method | Path | Purpose |
|---|---|---|
| POST | /api/links | Create a link: `{ "url": "...", "alias": "..." }` |
| GET | /api/links | List links with click totals |
| GET | /api/links/:code | Click breakdown |
| GET | /:code | Redirect and record the click |

## Limitations
No accounts or rate limiting, so anyone who can reach the server can create and view links. Add both before deploying publicly.
