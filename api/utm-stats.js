import { timingSafeEqual } from 'node:crypto';
import { get, list } from '@vercel/blob';

function tokenOk(provided, secret) {
  const a = Buffer.from(String(provided));
  const b = Buffer.from(String(secret));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function extractToken(req) {
  const query = req.query?.token;
  if (typeof query === 'string' && query) return query;
  const auth = req.headers.authorization || req.headers.Authorization || '';
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return '';
}

function laDay(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function requestedDays(req) {
  const raw = Number.parseInt(String(req.query?.days ?? '7'), 10);
  if (!Number.isFinite(raw)) return 7;
  return Math.min(30, Math.max(1, raw));
}

function bump(map, key) {
  const k = key && String(key).trim() ? String(key) : '(none)';
  map[k] = (map[k] || 0) + 1;
}

function sortedCounts(map) {
  return Object.entries(map).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

async function listPrefix(prefix) {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

async function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function readHit(blob) {
  try {
    const result = await get(blob.pathname, { access: 'private', useCache: false });
    if (result && result.statusCode === 200 && result.stream) {
      return parseJson(await new Response(result.stream).text());
    }
  } catch {
    // Fall through to authenticated fetch for private blobs.
  }
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token || !blob.url) return null;
  const res = await fetch(blob.url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  return parseJson(await res.text());
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function table(title, rows) {
  const body = rows
    .map(
      ([key, count]) =>
        `<tr><td>${escapeHtml(key)}</td><td>${escapeHtml(String(count))}</td></tr>`,
    )
    .join('');
  return `<h2>${escapeHtml(title)}</h2><table><thead><tr><th>Value</th><th>Hits</th></tr></thead><tbody>${body || '<tr><td colspan="2">None</td></tr>'}</tbody></table>`;
}

function htmlPage(stats) {
  const recent = stats.recent
    .map((hit) => {
      return `<tr>
        <td>${escapeHtml(hit.ts || '')}</td>
        <td>${escapeHtml(hit.path || '')}</td>
        <td>${escapeHtml(hit.utm_source || '')}</td>
        <td>${escapeHtml(hit.utm_medium || '')}</td>
        <td>${escapeHtml(hit.utm_campaign || '')}</td>
        <td>${escapeHtml(hit.referrer || '')}</td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="robots" content="noindex" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>This Week South Bay UTM stats</title>
    <style>
      :root { --cream: #faf7f0; --ink: #121212; --muted: #464646; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 1.5rem;
        font-family: 'Public Sans', ui-sans-serif, system-ui, sans-serif;
        background: var(--cream);
        color: var(--ink);
        line-height: 1.4;
      }
      h1 { font-size: 1.35rem; margin: 0 0 0.4rem; }
      .muted { color: var(--muted); margin: 0 0 1.5rem; }
      h2 {
        margin: 1.75rem 0 0.5rem;
        font-size: 0.68rem;
        font-weight: 400;
        letter-spacing: 0.22em;
        text-transform: uppercase;
        color: var(--muted);
      }
      table { width: 100%; border-collapse: collapse; }
      th, td {
        text-align: left;
        padding: 0.45rem 0.35rem;
        border-bottom: 1px solid var(--ink);
        vertical-align: top;
        font-size: 0.9rem;
        word-break: break-word;
      }
      th { font-weight: 700; }
    </style>
  </head>
  <body>
    <h1>UTM stats</h1>
    <p class="muted">${escapeHtml(String(stats.days))} day window. ${escapeHtml(String(stats.total))} hits.</p>
    ${table('By source', stats.by_source)}
    ${table('By medium', stats.by_medium)}
    ${table('By campaign', stats.by_campaign)}
    ${table('By referrer', stats.by_referrer)}
    ${table('By path', stats.by_path)}
    ${table('By date', stats.by_date)}
    <h2>Recent hits</h2>
    <table>
      <thead>
        <tr>
          <th>Time</th>
          <th>Path</th>
          <th>Source</th>
          <th>Medium</th>
          <th>Campaign</th>
          <th>Referrer</th>
        </tr>
      </thead>
      <tbody>${recent || '<tr><td colspan="6">None</td></tr>'}</tbody>
    </table>
  </body>
</html>`;
}

function noStore(res, status, body, contentType) {
  res.statusCode = status;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (body) {
    res.setHeader('Content-Type', contentType);
    res.end(body);
    return;
  }
  res.end();
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    noStore(res, 405);
    return;
  }

  const secret = process.env.UTM_STATS_TOKEN;
  if (!secret) {
    noStore(res, 503);
    return;
  }
  if (!tokenOk(extractToken(req), secret)) {
    noStore(res, 401);
    return;
  }

  const days = requestedDays(req);
  const todayKey = laDay(new Date());
  const [year, month, dayNum] = todayKey.split('-').map(Number);
  const prefixes = [];
  for (let i = 0; i < days; i += 1) {
    const d = new Date(Date.UTC(year, month - 1, dayNum - i));
    prefixes.push(`hits/${d.toISOString().slice(0, 10)}/`);
  }

  const blobs = [];
  for (const prefix of prefixes) {
    blobs.push(...(await listPrefix(prefix)));
  }

  const by_source = {};
  const by_medium = {};
  const by_campaign = {};
  const by_referrer = {};
  const by_path = {};
  const by_date = {};
  const hits = [];

  for (const blob of blobs) {
    try {
      const hit = await readHit(blob);
      if (!hit || typeof hit !== 'object') continue;
      hits.push(hit);
      bump(by_source, hit.utm_source);
      bump(by_medium, hit.utm_medium);
      bump(by_campaign, hit.utm_campaign);
      bump(by_referrer, hit.referrer);
      bump(by_path, hit.path);
      const day = typeof hit.ts === 'string' ? hit.ts.slice(0, 10) : laDay(blob.uploadedAt);
      bump(by_date, day);
    } catch {
      // Skip unreadable blobs so one bad file cannot take down stats.
    }
  }

  hits.sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || '')));

  const stats = {
    days,
    total: hits.length,
    by_source: sortedCounts(by_source),
    by_medium: sortedCounts(by_medium),
    by_campaign: sortedCounts(by_campaign),
    by_referrer: sortedCounts(by_referrer),
    by_path: sortedCounts(by_path),
    by_date: sortedCounts(by_date),
    recent: hits.slice(0, 50),
  };

  const wantJson = String(req.query?.format || '') === 'json';
  if (wantJson) {
    noStore(res, 200, JSON.stringify(stats), 'application/json; charset=utf-8');
    return;
  }
  noStore(res, 200, htmlPage(stats), 'text/html; charset=utf-8');
}
