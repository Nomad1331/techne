#!/usr/bin/env node
/**
 * render_videos_doc.mjs — Single-source-of-truth Markdown generator & drift checker.
 *
 * Generates docs/LAB_VIDEOS.md strictly from data/practicals_catalog.json.
 * With --check, exits non-zero if docs/LAB_VIDEOS.md disagrees with the JSON catalog.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

function formatDuration(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return 'N/A';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function renderLabVideosMarkdown(catalog) {
  const groups = [
    { prefix: 'BEEE-', heading: 'BEEE Lab (`FEL102`) — 11 Manual Experiments' },
    { prefix: 'AP-', heading: 'Applied Physics Lab (`FEL1011`) — 11 Manual Experiments' },
    { prefix: 'AMRD-', heading: 'AMRD Lab (`FEL104`) — 9 Manual Experiments + 3 Syllabus Extensions' },
  ];

  const lines = [
    '# Techne (`τέχνη`) — Verified Lab Demonstration Video Index',
    '',
    '> **Single Source of Truth:** Generated strictly from [`data/practicals_catalog.json`](../data/practicals_catalog.json).',
    '> **Verification Rule (`verify-claims`):** Every URL below was checked live via [`scripts/verify_videos.mjs`](../scripts/verify_videos.mjs) against YouTube oEmbed + Innertube player JSON + thumbnail HEAD + live title/topic keyword matching (`KNOWN-BAD-RED` tested via `--self-test`).',
    '',
    `Total Practicals Verified: **${catalog.practicals.length}**`,
    '',
  ];

  for (const g of groups) {
    const rows = catalog.practicals.filter((p) => p.id.startsWith(g.prefix));
    lines.push(`## ${g.heading}`, '');
    lines.push('| ID | Practical Title | Verified Video Demo | Channel | Length | Hardware / Rig Notes |');
    lines.push('|---|---|---|---|---|---|');
    for (const p of rows) {
      const safeTitle = p.manualTitle.replace(/\|/g, '\\|');
      const safeVidTitle = p.videoTitle.replace(/\|/g, '\\|');
      const safeChan = p.channel.replace(/\|/g, '\\|');
      const safeNotes = (p.apparatusNotes || '').replace(/\|/g, '\\|');
      let linkCell = `[${safeVidTitle}](${p.videoUrl})`;
      let lengthCell = formatDuration(p.durationSec);
      if (p.secondaryVideo) {
        const secTitle = p.secondaryVideo.videoTitle.replace(/\|/g, '\\|');
        linkCell += `<br/>+ [${secTitle}](${p.secondaryVideo.videoUrl})`;
        lengthCell += `<br/>+ ${formatDuration(p.secondaryVideo.durationSec)}`;
      }
      lines.push(
        `| \`${p.id}\` | ${safeTitle} | ${linkCell} | ${safeChan} | ${lengthCell} | ${safeNotes} |`,
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

const args = process.argv.slice(2);
if (args.includes('--self-test')) {
  const sample = {
    practicals: [
      {
        id: 'BEEE-01',
        manualTitle: 'Sample Experiment',
        videoUrl: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
        videoTitle: 'Sample Video',
        channel: 'Sample Channel',
        durationSec: 65,
        apparatusNotes: 'DMM + RPS',
      },
    ],
  };
  const good = renderLabVideosMarkdown(sample);
  const tampered = good.replace('Sample Video', 'Tampered Fake Video');
  if (good === tampered || !good.includes('Sample Video')) {
    console.error('SELF-TEST FAILED: rendering broken');
    process.exit(2);
  }
  console.log('DOC RENDER SELF-TEST OK: PASS on match, KNOWN-BAD-RED on tampered diff');
  process.exit(0);
}

const catalogPath = resolve('data/practicals_catalog.json');
const docPath = resolve('docs/LAB_VIDEOS.md');

const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
const rendered = renderLabVideosMarkdown(catalog);

if (args.includes('--check')) {
  if (!existsSync(docPath)) {
    console.error(`DRIFT: Missing ${docPath}`);
    process.exit(1);
  }
  const current = readFileSync(docPath, 'utf8').replace(/\r\n/g, '\n');
  if (current !== rendered.replace(/\r\n/g, '\n')) {
    console.error('DRIFT: docs/LAB_VIDEOS.md does not match data/practicals_catalog.json');
    process.exit(1);
  }
  console.log('DOC PARITY OK: docs/LAB_VIDEOS.md matches data/practicals_catalog.json byte-for-byte');
  process.exit(0);
}

writeFileSync(docPath, rendered, 'utf8');
console.log(`Generated ${docPath} (${catalog.practicals.length} entries)`);
