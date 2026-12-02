// SpeedZine gallery API — Vercel Function backed by Vercel Blob.
// GET  /api/zines  → { zines: [...] }  (newest first)
// POST /api/zines  → { zine }          (publish one zine)
// Needs the BLOB_READ_WRITE_TOKEN env var (added automatically when you
// connect a Blob store to the project in Vercel → Storage). Without it the
// API answers 503 and the site falls back to its local "preview" gallery.
import { put, list } from '@vercel/blob';

const PREFIX = 'zines/';
const MAX_ZINES = 48;
const PAPERS = new Set(['letter', 'a4', 'a3']);
const IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

export async function GET() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return json({ error: 'Gallery storage not configured' }, 503);
  try {
    const { blobs } = await list({ prefix: PREFIX, limit: 1000 });
    const newest = blobs
      .sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt))
      .slice(0, MAX_ZINES);
    const zines = (
      await Promise.all(
        newest.map(async (b) => {
          try {
            const r = await fetch(b.url);
            return r.ok ? await r.json() : null;
          } catch {
            return null;
          }
        })
      )
    ).filter(Boolean);
    return json({ zines });
  } catch (err) {
    return json({ error: 'Could not load the gallery' }, 500);
  }
}

export async function POST(request) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return json({ error: 'Gallery storage not configured' }, 503);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  const title = clean(body.title, 60);
  const author = clean(body.author, 40);
  const desc = clean(body.desc, 120);
  const paper = PAPERS.has(body.paper) ? body.paper : 'a4';
  const pages = Array.isArray(body.pages) ? body.pages : [];
  const sheet = typeof body.sheet === 'string' ? body.sheet : '';

  if (!title || !author) return json({ error: 'Title and author are required' }, 400);
  if (pages.length !== 8 || !pages.every((p) => typeof p === 'string' && IMG.test(p)))
    return json({ error: 'A zine needs exactly 8 page images' }, 400);
  if (!IMG.test(sheet)) return json({ error: 'Missing print sheet image' }, 400);

  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const zine = { id, title, author, desc, paper, createdAt: new Date().toISOString(), pages, sheet };

  try {
    await put(`${PREFIX}${id}.json`, JSON.stringify(zine), {
      access: 'public',
      contentType: 'application/json',
      addRandomSuffix: false,
    });
    return json({ zine }, 201);
  } catch (err) {
    return json({ error: 'Upload failed' }, 500);
  }
}
