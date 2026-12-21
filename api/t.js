import { randomBytes } from 'node:crypto';
import { put } from '@vercel/blob';

const MAX_BYTES = 2048;
const BOT_UA =
  /bot|crawler|spider|crawling|preview|monitor|headless|slurp|bingpreview|facebookexternalhit|embedly|quora link preview|whatsapp|telegram|discord|slackbot|linkedinbot|pinterest|vkshare/i;

function clean(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);
}

function payloadSize(body) {
  if (typeof body === 'string') return Buffer.byteLength(body, 'utf8');
  if (Buffer.isBuffer(body)) return body.length;
  try {
    return Buffer.byteLength(JSON.stringify(body ?? {}), 'utf8');
  } catch {
    return MAX_BYTES + 1;
  }
}

function readStream(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BYTES) {
        reject(Object.assign(new Error('too large'), { code: 'TOO_LARGE' }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readPayload(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    if (payloadSize(req.body) > MAX_BYTES) {
      throw Object.assign(new Error('too large'), { code: 'TOO_LARGE' });
    }
    return req.body;
  }
  const raw =
    Buffer.isBuffer(req.body)
      ? req.body.toString('utf8')
      : typeof req.body === 'string'
        ? req.body
        : await readStream(req);
  if (payloadSize(raw) > MAX_BYTES) {
    throw Object.assign(new Error('too large'), { code: 'TOO_LARGE' });
  }
  if (!raw) return {};
  return JSON.parse(raw);
}

function laDay(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function noStore(res, status) {
  res.statusCode = status;
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    noStore(res, 405);
    return;
  }

  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  if (ua && BOT_UA.test(ua)) {
    noStore(res, 204);
    return;
  }

  let payload;
  try {
    payload = await readPayload(req);
  } catch (err) {
    noStore(res, err && err.code === 'TOO_LARGE' ? 400 : 400);
    return;
  }

  const record = {
    ts: new Date().toISOString(),
    path: clean(payload.path, 200),
    utm_source: clean(payload.utm_source, 120),
    utm_medium: clean(payload.utm_medium, 120),
    utm_campaign: clean(payload.utm_campaign, 160),
    utm_content: clean(payload.utm_content, 160),
    utm_term: clean(payload.utm_term, 160),
    referrer: clean(payload.referrer, 300),
  };

  console.log(`[twsb-utm] ${JSON.stringify(record)}`);

  try {
    const day = laDay();
    const rand = randomBytes(4).toString('hex');
    const ts = Date.now();
    await put(`hits/${day}/${ts}-${rand}.json`, JSON.stringify(record), {
      access: 'private',
      addRandomSuffix: false,
      contentType: 'application/json',
    });
  } catch (err) {
    console.log(`[twsb-utm] blob-write-failed ${err instanceof Error ? err.message : 'error'}`);
  }

  noStore(res, 204);
}
