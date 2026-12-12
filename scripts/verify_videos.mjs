#!/usr/bin/env node
/**
 * verify_videos.mjs — Four-Token YouTube URL & Topic Claim Verifier for Techne.
 *
 * Verifies every entry in data/practicals_catalog.json live across 3 YouTube endpoints:
 *   1. YouTube oEmbed API (confirms public embeddability + live title & channel)
 *   2. YouTube Innertube player JSON API (confirms non-ERROR status, lengthSeconds, shortDescription)
 *   3. i.ytimg.com thumbnail HEAD check (confirms active video media asset)
 *
 * Usage:
 *   node scripts/verify_videos.mjs --self-test
 *   node scripts/verify_videos.mjs --check <url> --title "<title>" --keywords "a,b"
 *   node scripts/verify_videos.mjs [--catalog data/practicals_catalog.json]
 *
 * Exit codes:
 *   0  PASS (all checks passed; in --self-test all planted bad cases hit KNOWN-BAD-RED)
 *   1  FAIL / error in catalog verification
 *   2  KNOWN-BAD-GREEN (self-test failed to catch a planted bad input!)
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const YT_WATCH_RE = /^https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})(?:&t=\d+s?)?$/;
const REQUIRED_COUNT = 34;

function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function verifyVideoEntry(entry, fetchImpl = fetch) {
  const errors = [];
  if (!entry || typeof entry !== 'object') {
    return { ok: false, errors: ['Entry is not an object'] };
  }

  const url = entry.videoUrl;
  const match = typeof url === 'string' ? url.match(YT_WATCH_RE) : null;
  if (!match) {
    return { ok: false, errors: [`Invalid canonical YouTube watch URL: ${url}`] };
  }
  const videoId = match[1];
  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;

  // 1. Live YouTube oEmbed check (returns 400/401/404 on dead/private/missing IDs)
  let oembed = null;
  try {
    const res = await fetchImpl(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
      { headers: { 'User-Agent': 'Techne-LinkVerifier/1.0' } },
    );
    if (!res.ok) {
      errors.push(`oEmbed returned HTTP ${res.status}`);
    } else {
      oembed = await res.json();
    }
  } catch (err) {
    errors.push(`oEmbed network failure: ${err.message}`);
  }

  // 2. Live Innertube player JSON check (avoids watch HTML 429 rate-limits while checking status & length)
  let details = null;
  try {
    const res = await fetchImpl('https://www.youtube.com/youtubei/v1/player', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      body: JSON.stringify({
        videoId,
        context: { client: { clientName: 'WEB', clientVersion: '2.20241201.00.00' } },
      }),
    });
    if (!res.ok) {
      errors.push(`Player JSON HTTP ${res.status}`);
    } else {
      const payload = await res.json();
      const status = payload?.playabilityStatus?.status ?? 'UNKNOWN';
      if (status === 'ERROR' || status === 'LOGIN_REQUIRED' || !payload?.videoDetails) {
        errors.push(`Player unavailable (status=${status})`);
      } else if (payload.videoDetails.videoId !== videoId) {
        errors.push(`Player returned mismatched videoId=${payload.videoDetails.videoId}`);
      } else {
        details = payload.videoDetails;
      }
    }
  } catch (err) {
    errors.push(`Player JSON fetch error: ${err.message}`);
  }

  // 3. Thumbnail asset check
  try {
    const thumbRes = await fetchImpl(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, {
      method: 'HEAD',
    });
    if (!thumbRes.ok) {
      errors.push(`Thumbnail HEAD HTTP ${thumbRes.status}`);
    }
  } catch (err) {
    errors.push(`Thumbnail check error: ${err.message}`);
  }

  const liveTitle = oembed?.title ?? details?.title ?? '';
  const liveChannel = oembed?.author_name ?? details?.author ?? '';
  const watchLengthSec = details?.lengthSeconds ? Number(details.lengthSeconds) : null;
  const watchDesc = details?.shortDescription ?? '';

  // 4. Exact title verification (stored title must match live YouTube title)
  if (!liveTitle) {
    errors.push('Missing live title');
  } else if (normalize(entry.videoTitle) !== normalize(liveTitle)) {
    errors.push(`Title mismatch: stored="${entry.videoTitle}" vs live="${liveTitle}"`);
  }

  // 5. Channel verification (if provided in catalog)
  if (entry.channel && liveChannel && normalize(entry.channel) !== normalize(liveChannel)) {
    errors.push(`Channel mismatch: stored="${entry.channel}" vs live="${liveChannel}"`);
  }

  // 6. Duration parity check (blocks stale/remembered durations)
  if (typeof entry.durationSec !== 'number' || entry.durationSec <= 0) {
    if (entry.id !== 'CHECK') errors.push('Missing numeric durationSec');
  } else if (watchLengthSec !== null && Math.abs(entry.durationSec - watchLengthSec) > 2) {
    errors.push(`Duration mismatch: stored=${entry.durationSec}s vs live=${watchLengthSec}s`);
  }

  // 7. Topic keyword check against live title + live shortDescription (blocks off-topic links)
  const keywords = Array.isArray(entry.topicKeywords) ? entry.topicKeywords : [];
  if (keywords.length === 0) {
    errors.push('Missing topicKeywords (cannot guard against off-topic links)');
  } else {
    const haystack = normalize(`${liveTitle} ${watchDesc}`);
    const hit = keywords.some((kw) => haystack.includes(normalize(kw)));
    if (!hit) {
      errors.push(`None of topicKeywords [${keywords.join(', ')}] found in live title/description`);
    }
  }

  return {
    ok: errors.length === 0,
    videoId,
    liveTitle,
    liveChannel,
    watchLengthSec,
    errors,
  };
}

export async function verifyCatalog(entries, { expectedCount = REQUIRED_COUNT } = {}) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { ok: false, errors: ['Catalog is empty (degenerate input blocked)'] };
  }
  if (expectedCount > 0 && entries.length !== expectedCount) {
    return {
      ok: false,
      errors: [`Expected ${expectedCount} practicals, got ${entries.length}`],
    };
  }

  const seenIds = new Set();
  const results = [];
  for (const entry of entries) {
    if (!entry.id || seenIds.has(entry.id)) {
      results.push({ id: entry.id ?? 'MISSING', ok: false, errors: ['Missing or duplicate id'] });
      continue;
    }
    seenIds.add(entry.id);
    const res = await verifyVideoEntry(entry);
    if (res.ok && entry.secondaryVideo) {
      const sec = await verifyVideoEntry({ id: `${entry.id}#2`, ...entry.secondaryVideo });
      if (!sec.ok) {
        res.ok = false;
        res.errors.push(`secondaryVideo: ${sec.errors.join('; ')}`);
      }
    }
    results.push({ id: entry.id, ...res });
    await sleep(120);
  }

  const failed = results.filter((r) => !r.ok);
  return {
    ok: failed.length === 0,
    total: results.length,
    passed: results.length - failed.length,
    failedCount: failed.length,
    results,
  };
}

async function runSelfTest() {
  console.log('=== verify_videos.mjs Four-Token Self-Test ===');
  let knownBadGreen = 0;
  let failedControls = 0;

  // 1. Positive control
  const pos = await verifyVideoEntry({
    id: 'TEST-POS',
    videoUrl: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
    videoTitle: 'Me at the zoo',
    channel: 'jawed',
    durationSec: 19,
    topicKeywords: ['zoo', 'elephants'],
  });
  if (pos.ok) {
    console.log(`[PASS] Positive control verified: "${pos.liveTitle}" (${pos.liveChannel}, ${pos.watchLengthSec}s)`);
  } else {
    console.log(`[FAIL] Positive control failed: ${pos.errors.join('; ')}`);
    failedControls++;
  }

  // 2. Planted dead/nonexistent video ID
  const dead = await verifyVideoEntry({
    id: 'TEST-DEAD',
    videoUrl: 'https://www.youtube.com/watch?v=ZZZZZZZZZZZ',
    videoTitle: 'Fake Physics Lab',
    durationSec: 120,
    topicKeywords: ['physics'],
  });
  if (!dead.ok) {
    console.log(`[KNOWN-BAD-RED] Dead video ID caught: ${dead.errors.join('; ')}`);
  } else {
    console.log('[KNOWN-BAD-GREEN] Dead video ID passed!');
    knownBadGreen++;
  }

  // 3. Planted real video with mismatched title / off-topic keywords
  const mismatch = await verifyVideoEntry({
    id: 'TEST-MISMATCH',
    videoUrl: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
    videoTitle: 'Superposition Theorem Breadboard Experiment',
    durationSec: 19,
    topicKeywords: ['superposition', 'breadboard'],
  });
  if (!mismatch.ok) {
    console.log(`[KNOWN-BAD-RED] Title/topic mismatch caught: ${mismatch.errors.join('; ')}`);
  } else {
    console.log('[KNOWN-BAD-GREEN] Title/topic mismatch slipped through!');
    knownBadGreen++;
  }

  // 4. Planted stale/fake duration on real video
  const badDur = await verifyVideoEntry({
    id: 'TEST-BAD-DURATION',
    videoUrl: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
    videoTitle: 'Me at the zoo',
    durationSec: 600,
    topicKeywords: ['zoo'],
  });
  if (!badDur.ok) {
    console.log(`[KNOWN-BAD-RED] Duration drift caught: ${badDur.errors.join('; ')}`);
  } else {
    console.log('[KNOWN-BAD-GREEN] Duration drift slipped through!');
    knownBadGreen++;
  }

  // 5. Planted degenerate empty catalog
  const empty = await verifyCatalog([]);
  if (!empty.ok) {
    console.log(`[KNOWN-BAD-RED] Empty catalog caught: ${empty.errors.join('; ')}`);
  } else {
    console.log('[KNOWN-BAD-GREEN] Empty catalog passed!');
    knownBadGreen++;
  }

  if (knownBadGreen > 0) {
    console.error(`SELF-TEST FAILED: ${knownBadGreen} KNOWN-BAD-GREEN violations`);
    process.exit(2);
  }
  if (failedControls > 0) {
    console.error(`SELF-TEST FAILED: ${failedControls} positive control failures`);
    process.exit(1);
  }
  console.log('SELF-TEST OK: 1 PASS, 4 KNOWN-BAD-RED, 0 KNOWN-BAD-GREEN');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    await runSelfTest();
    return;
  }

  if (args.includes('--check')) {
    const url = args[args.indexOf('--check') + 1];
    const titleIdx = args.indexOf('--title');
    const kwIdx = args.indexOf('--keywords');
    const videoTitle = titleIdx !== -1 ? args[titleIdx + 1] : '';
    const topicKeywords =
      kwIdx !== -1 ? args[kwIdx + 1].split(',').map((s) => s.trim()).filter(Boolean) : [];
    const res = await verifyVideoEntry({ id: 'CHECK', videoUrl: url, videoTitle, topicKeywords });
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.ok ? 0 : 1);
  }

  const catIdx = args.indexOf('--catalog');
  const catalogPath = resolve(
    catIdx !== -1 && args[catIdx + 1] ? args[catIdx + 1] : 'data/practicals_catalog.json',
  );
  const raw = readFileSync(catalogPath, 'utf8');
  const catalog = JSON.parse(raw);
  const entries = Array.isArray(catalog) ? catalog : catalog.practicals;
  const report = await verifyCatalog(entries);

  if (report.errors) {
    console.error(`FAIL: ${report.errors.join('; ')}`);
    process.exit(1);
  }

  for (const r of report.results) {
    if (r.ok) {
      console.log(`[PASS] ${r.id} -> "${r.liveTitle}" (${r.liveChannel}, ${r.watchLengthSec ?? '?'}s)`);
    } else {
      console.log(`[FAIL] ${r.id} -> ${r.errors.join('; ')}`);
    }
  }
  console.log(`Summary: ${report.passed}/${report.total} verified (${report.failedCount} failed)`);
  process.exit(report.ok ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
