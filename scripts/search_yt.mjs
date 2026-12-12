#!/usr/bin/env node
/**
 * search_yt.mjs — Queries YouTube search results + fetches live watch/oEmbed
 * metadata for top N candidate videos (used during Brick 01 research lanes).
 *
 * Usage:
 *   node scripts/search_yt.mjs "superposition theorem breadboard experiment" [--limit 6]
 */
const query = process.argv[2];
if (!query) {
  console.error('Usage: node scripts/search_yt.mjs "<query>" [--limit N]');
  process.exit(1);
}
const limitIdx = process.argv.indexOf('--limit');
const limit = limitIdx !== -1 ? Number(process.argv[limitIdx + 1]) || 6 : 6;

const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
const res = await fetch(url, {
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
  },
});
const html = await res.text();
const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
if (!match) {
  console.error('Failed to parse ytInitialData');
  process.exit(2);
}

const data = JSON.parse(match[1]);
const found = [];

function walk(node) {
  if (!node || typeof node !== 'object') return;
  if (node.videoRenderer) {
    const vr = node.videoRenderer;
    const id = vr.videoId;
    const title = vr.title?.runs?.map((r) => r.text).join('') ?? '';
    const channel = vr.ownerText?.runs?.map((r) => r.text).join('') ?? '';
    const length = vr.lengthText?.simpleText ?? '';
    const views = vr.shortViewCountText?.simpleText ?? '';
    if (id && title && length && !found.some((f) => f.id === id)) {
      found.push({
        id,
        title,
        channel,
        length,
        views,
        url: `https://www.youtube.com/watch?v=${id}`,
      });
    }
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) walk(item);
  } else {
    for (const val of Object.values(node)) walk(val);
  }
}

walk(data);
console.log(JSON.stringify(found.slice(0, limit), null, 2));
