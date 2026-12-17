#!/usr/bin/env node
'use strict';

/*
 * Wrestling Chronology — PC edition
 * A local, single-user web app that browses the Wrestling Chronology catalogue
 * and streams the linked public recordings (Internet Archive, YouTube,
 * Dailymotion, OK.ru).
 *
 * Zero npm dependencies. Node 18+ (developed on Node 26).
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const { Readable } = require('stream');

const VERSION = '1.0.0';
const PORT = Number(process.env.PORT || 8777);
const HOST = '127.0.0.1';
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const CATALOGUE_DIR = path.join(DATA_DIR, 'catalogue');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const MANIFEST_URL =
  'https://raw.githubusercontent.com/deklol/Wrestling-Chronology/main/catalogue/manifest.json';
const APP_REPO = 'https://github.com/deklol/Wrestling-Chronology';

const COMPANIES = {
  wwe: {
    id: 'wwe', name: 'WWF / WWE', short: 'WWE', period: '1984–2026', file: 'wwe.json',
    accent: '#f17385', primary: '#a12d45', surface: '#1c2034', hero: 'wwe.jpg',
  },
  wcw: {
    id: 'wcw', name: 'WCW', short: 'WCW', period: '1983–2001', file: 'wcw.json',
    accent: '#67aeef', primary: '#225b90', surface: '#142437', hero: 'wcw.png',
  },
  ecw: {
    id: 'ecw', name: 'ECW', short: 'ECW', period: '1992–2006', file: 'ecw.json',
    accent: '#e36c94', primary: '#98284a', surface: '#28162d', hero: 'ecw.jpg',
  },
  tna: {
    id: 'tna', name: 'TNA / Impact', short: 'TNA', period: '2002–2026', file: 'tna.json',
    accent: '#edbd64', primary: '#9d3030', surface: '#2b1c15', hero: 'tna.jpg',
  },
  aew: {
    id: 'aew', name: 'AEW', short: 'AEW', period: '2018–2026', file: 'aew.json',
    accent: '#d7b65d', primary: '#82662a', surface: '#202020', hero: null,
  },
  roh: {
    id: 'roh', name: 'Ring of Honor', short: 'ROH', period: '2002–2026', file: 'roh.json',
    accent: '#ff6470', primary: '#950c20', surface: '#231014', hero: null,
  },
  njpw: {
    id: 'njpw', name: 'New Japan', short: 'NJPW', period: '1990–2026', file: 'njpw.json',
    accent: '#eeeeee', primary: '#525252', surface: '#202020', hero: 'njpw.webp',
  },
  nxt: {
    id: 'nxt', name: 'NXT', short: 'NXT', period: '2010–2026', file: 'nxt.json',
    accent: '#efc354', primary: '#80611a', surface: '#292316', hero: 'nxt.webp',
  },
};

// Same ordering as Catalog.showOrder in the original app, with unknown shows
// placed after the weekly programmes and before PPVs.
const SHOW_ORDER = [
  'All Nighter', 'Saturday Night', 'Worldwide', 'Pro', 'Power Hour', 'Main Event',
  'Prime', 'Superstars', 'Raw', 'SmackDown', 'Heat', 'Hardcore TV', 'ECW on TNN', 'Impact',
  'Weekly PPV', 'Nitro', 'Thunder', 'Clash of the Champions', 'PPV',
];
const showRank = (show) => {
  const index = SHOW_ORDER.indexOf(show);
  return index === -1 ? 40 : index;
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.woff2': 'font/woff2',
};

const DEFAULT_STATE = {
  settings: {
    company: 'wwe',
    autoplay: true,
    stretch: false,
    pictureMode: 'fit',
    skipSeconds: 10,
    extras: false,
    volume: 0.85,
    preferYoutube: false,
    hideWatched: false,
  },
  history: {},
  favorites: {},
};

// yt-dlp is optional: used for download buttons on non-Archive sources.
const YTDLP_BIN = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
const HAS_YTDLP = (() => {
  try {
    const result = spawnSync(YTDLP_BIN, ['--version'], { encoding: 'utf8', timeout: 6000, windowsHide: true });
    return result.status === 0 && String(result.stdout || '').trim() ? String(result.stdout).trim() : null;
  } catch {
    return null;
  }
})();

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function ensureDirs() {
  fs.mkdirSync(CATALOGUE_DIR, { recursive: true });
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  try {
    fs.renameSync(tmp, file);
  } catch {
    fs.copyFileSync(tmp, file);
    fs.rmSync(tmp, { force: true });
  }
}

function gzip(buffer) {
  return zlib.gzipSync(buffer, { level: 6 });
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function mimeFor(file) {
  return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

function dateValue(iso) {
  const value = Date.parse(`${iso}T12:00:00Z`);
  return Number.isFinite(value) ? value : 0;
}

function archiveIdentifier(url) {
  const match = String(url || '').match(/archive\.org\/download\/([^/]+)/i);
  return match ? match[1] : '';
}

function deriveImage(episode, sources) {
  if (episode.thumbnail) return episode.thumbnail;
  if (episode.poster) return episode.poster;
  const youtube = sources.find((source) => source.type === 'youtube' && source.videoId);
  if (youtube) return `https://i.ytimg.com/vi/${youtube.videoId}/hqdefault.jpg`;
  const okru = sources.find((source) => source.type === 'okru' && source.thumbnail);
  if (okru) return okru.thumbnail;
  const archive = sources.find((source) => source.type === 'archive');
  if (archive) {
    const identifier = archiveIdentifier(archive.url || (archive.urls && archive.urls[0]));
    if (identifier) return `https://archive.org/services/img/${encodeURIComponent(identifier)}`;
  }
  return '';
}

function normalizeCompany(episode) {
  // The Android app folds Clash of the Champions into the PPV shelf.
  return episode.show === 'Clash of the Champions' ? 'PPV' : episode.show;
}

/* ------------------------------------------------------------------ */
/* Library loading                                                     */
/* ------------------------------------------------------------------ */

const libraryCache = new Map(); // id -> { payload, json, gzip }

function buildLibrary(id) {
  const config = COMPANIES[id];
  if (!config) throw new Error(`Unknown company "${id}"`);
  const file = path.join(CATALOGUE_DIR, config.file);
  if (!fs.existsSync(file)) throw new Error(`Catalogue file missing for "${id}"`);
  const pack = JSON.parse(fs.readFileSync(file, 'utf8'));
  const catalogue = pack.catalogue || {};
  const rawEpisodes = Array.isArray(catalogue.episodes) ? catalogue.episodes : [];

  const episodes = [];
  const full = new Map();
  const yearCounts = new Map();
  const showCounts = new Map();

  for (const raw of rawEpisodes) {
    if (!raw || !raw.id || !raw.date || !Array.isArray(raw.sources) || !raw.sources.length) continue;
    const sources = raw.sources.filter((source) => source && source.type);
    if (!sources.length) continue;

    const year = Number(raw.year) || Number(String(raw.date).slice(0, 4));
    const show = normalizeCompany(raw);
    const item = {
      id: raw.id,
      date: raw.date,
      year,
      show,
      title: raw.title || show,
      description: typeof raw.description === 'string' ? raw.description : '',
      duration: Math.max(0, Math.round(Number(raw.duration) || 0)),
      thumb: deriveImage(raw, sources),
      discoveredAt: Number(raw.discoveredAt) || 0,
      sourceTypes: [...new Set(sources.map((source) => source.type))],
      sourceCount: sources.length,
      height: Math.max(0, ...sources.map((source) => Number(source.height) || 0)),
      bytes: Math.max(0, ...sources.map((source) => Number(source.bytes) || 0)),
    };
    episodes.push(item);
    full.set(item.id, {
      ...item,
      sources: sources.map((source) => ({ ...source })),
    });
    yearCounts.set(year, (yearCounts.get(year) || 0) + 1);
    showCounts.set(show, (showCounts.get(show) || 0) + 1);
  }

  episodes.sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    if (byDate) return byDate;
    const rank = showRank(a.show) - showRank(b.show);
    if (rank) return rank;
    return a.title.localeCompare(b.title);
  });

  const years = [...yearCounts.entries()]
    .map(([year, count]) => ({ year, count }))
    .sort((a, b) => a.year - b.year);
  const shows = [...showCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => showRank(a.name) - showRank(b.name) || b.count - a.count || a.name.localeCompare(b.name));

  const payload = {
    company: id,
    name: config.name,
    short: config.short,
    period: config.period,
    revision: Number(pack.revision) || 0,
    count: episodes.length,
    years,
    shows,
    episodes,
    updatedAt: fs.statSync(file).mtimeMs,
  };
  const json = Buffer.from(JSON.stringify(payload), 'utf8');
  const record = { payload, full, json, gzip: gzip(json), etag: `"${sha256(json).slice(0, 20)}"` };
  libraryCache.set(id, record);
  return record;
}

function getLibrary(id) {
  return libraryCache.get(id) || buildLibrary(id);
}

function invalidateLibrary() {
  libraryCache.clear();
}

/* ------------------------------------------------------------------ */
/* User state                                                          */
/* ------------------------------------------------------------------ */

let state = loadState();
let stateTimer = null;

function loadState() {
  const saved = readJson(STATE_FILE, null);
  if (!saved || typeof saved !== 'object') return structuredClone(DEFAULT_STATE);
  return {
    settings: { ...DEFAULT_STATE.settings, ...(saved.settings || {}) },
    history: saved.history && typeof saved.history === 'object' ? saved.history : {},
    favorites: saved.favorites && typeof saved.favorites === 'object' ? saved.favorites : {},
  };
}

function saveStateNow() {
  if (stateTimer) {
    clearTimeout(stateTimer);
    stateTimer = null;
  }
  try {
    writeJsonAtomic(STATE_FILE, state);
  } catch (error) {
    console.error('Could not save state:', error.message);
  }
}

function saveStateSoon() {
  if (stateTimer) clearTimeout(stateTimer);
  stateTimer = setTimeout(saveStateNow, 350);
}

/* ------------------------------------------------------------------ */
/* HTTP helpers                                                        */
/* ------------------------------------------------------------------ */

function sendJson(req, res, value, status = 200, extra = {}) {
  const body = Buffer.from(JSON.stringify(value), 'utf8');
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extra,
  };
  if (body.length > 1024 && /gzip/.test(req.headers['accept-encoding'] || '')) {
    const compressed = gzip(body);
    headers['Content-Encoding'] = 'gzip';
    headers['Content-Length'] = compressed.length;
    res.writeHead(status, headers);
    res.end(compressed);
  } else {
    headers['Content-Length'] = body.length;
    res.writeHead(status, headers);
    res.end(body);
  }
}

function fail(res, status, message) {
  const body = JSON.stringify({ error: message });
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function contentTypeOk(req) {
  return /^application\/json\b/i.test(req.headers['content-type'] || '');
}

/* ------------------------------------------------------------------ */
/* Downloads                                                           */
/* ------------------------------------------------------------------ */

const archiveMetadataCache = new Map();

function archivePathInfo(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (!/(^|\.)archive\.org$/i.test(parsed.hostname)) return null;
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments[0] !== 'download' || segments.length < 3) return null;
    return {
      identifier: decodeURIComponent(segments[1]),
      filename: decodeURIComponent(segments.slice(2).join('/')),
    };
  } catch {
    return null;
  }
}

async function archiveFileMetadata(identifier, filename) {
  const key = `${identifier}/${filename}`;
  const cached = archiveMetadataCache.get(key);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.data;
  const encodedName = filename.split('/').map(encodeURIComponent).join('/');
  const response = await fetch(
    `https://archive.org/metadata/${encodeURIComponent(identifier)}/files/${encodedName}`,
    {
      headers: { 'User-Agent': `WrestlingChronologyPC/${VERSION}` },
      signal: AbortSignal.timeout(20000),
    },
  );
  if (!response.ok) throw new Error(`Archive metadata returned HTTP ${response.status}`);
  const body = await response.json();
  const data = body.result || null;
  if (archiveMetadataCache.size >= 50) {
    const oldest = [...archiveMetadataCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) archiveMetadataCache.delete(oldest[0]);
  }
  archiveMetadataCache.set(key, { at: Date.now(), data });
  return data;
}

function safeFilename(name, fallback = 'video.mp4') {
  const base = path.basename(String(name || ''))
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return (base || fallback).slice(0, 160);
}

function sourcePageUrl(source) {
  if (!source) return '';
  if (source.type === 'youtube') return `https://www.youtube.com/watch?v=${source.videoId}`;
  if (source.type === 'okru') return `https://ok.ru/video/${source.videoId}`;
  if (source.type === 'dailymotion') return `https://www.dailymotion.com/video/${source.videoId}`;
  return source.url || (source.urls && source.urls[0]) || '';
}

async function sourceDownloadInfo(company, id, sourceIndex) {
  const config = COMPANIES[company];
  if (!config) return { available: false, reason: 'Unknown company' };
  const record = getLibrary(company);
  const episode = record.full.get(id);
  const source = episode && episode.sources[sourceIndex];
  if (!source) return { available: false, reason: 'Source not found' };

  const url = `/api/download/${encodeURIComponent(company)}/${encodeURIComponent(id)}?source=${sourceIndex}`;

  if (source.type === 'archive') {
    const parts = Array.isArray(source.urls) && source.urls.length ? source.urls : [source.url];
    if (parts.length > 1) {
      return {
        available: false,
        kind: 'archive',
        reason: 'Multi-part recording — open the archive item to download each part.',
        pageUrl: parts[0],
      };
    }
    const pathInfo = archivePathInfo(parts[0]);
    if (!pathInfo) return { available: false, reason: 'Could not parse the Archive URL.' };
    let file;
    try {
      file = await archiveFileMetadata(pathInfo.identifier, pathInfo.filename);
    } catch (error) {
      return { available: false, reason: `Could not reach Archive.org: ${error.message}` };
    }
    if (!file) {
      return { available: false, reason: 'This file is not listed as downloadable in the Archive metadata.' };
    }
    if (String(file.private) === 'true' || String(file.is_dark) === 'true') {
      return { available: false, reason: 'This file is marked private on Archive.org.' };
    }
    const fallbackName = `${episode.show} ${episode.date}${path.extname(file.name) || '.mp4'}`;
    return {
      available: true,
      kind: 'archive',
      filename: safeFilename(file.name, safeFilename(fallbackName)),
      size: Number(file.size) || Number(source.bytes) || 0,
      format: file.format || '',
      url,
    };
  }

  if (!HAS_YTDLP) {
    return {
      available: false,
      reason: 'yt-dlp is not installed or not on PATH. Install it to download non-Archive sources.',
      pageUrl: sourcePageUrl(source),
    };
  }
  const fallbackName = `${episode.show} ${episode.date}.mp4`;
  return {
    available: true,
    kind: 'ytdlp',
    filename: safeFilename(fallbackName),
    size: 0,
    format: source.type === 'youtube' ? 'yt-dlp · 360p' : 'yt-dlp',
    url,
  };
}

function setAttachmentHeaders(res, filename, size, type) {
  const ascii = safeFilename(filename, 'video.mp4').replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
  );
  res.setHeader('Content-Type', type || 'application/octet-stream');
  if (size) res.setHeader('Content-Length', String(size));
  res.setHeader('Cache-Control', 'no-store');
}

async function streamArchiveDownload(req, res, company, id, index) {
  const record = getLibrary(company);
  const episode = record.full.get(id);
  const source = episode && episode.sources[index];
  if (!source || source.type !== 'archive') {
    fail(res, 400, 'Not an Archive source');
    return;
  }
  const info = await sourceDownloadInfo(company, id, index);
  if (!info.available) {
    fail(res, 409, info.reason || 'Download unavailable');
    return;
  }
  const rawUrl = source.url || (source.urls && source.urls[0]);
  const response = await fetch(rawUrl, {
    headers: { 'User-Agent': `WrestlingChronologyPC/${VERSION}` },
    redirect: 'follow',
  });
  if (!response.ok || !response.body) throw new Error(`Archive returned HTTP ${response.status}`);
  setAttachmentHeaders(res, info.filename, info.size, response.headers.get('content-type') || 'video/mp4');
  res.writeHead(200);
  const stream = Readable.fromWeb(response.body);
  stream.on('error', () => {
    try { res.destroy(); } catch { /* ignore */ }
  });
  res.on('close', () => {
    if (!res.writableEnded) stream.destroy();
  });
  stream.pipe(res);
}

function streamYtdlpDownload(req, res, company, id, index) {
  const record = getLibrary(company);
  const episode = record.full.get(id);
  const source = episode && episode.sources[index];
  if (!source) {
    fail(res, 400, 'Source not found');
    return;
  }
  if (!HAS_YTDLP) {
    fail(res, 503, 'yt-dlp is not installed or not on PATH');
    return;
  }
  const filename = safeFilename(`${episode.show} ${episode.date}.mp4`);
  const args = [
    '--no-playlist',
    '--no-warnings',
    '--no-progress',
    '--no-part',
  ];
  if (source.type === 'youtube') {
    // The default clients only expose separate tracks for this catalogue.
    // The Android client still provides format 18, a combined 360p MP4.
    args.push('--extractor-args', 'youtube:player_client=android');
  }
  args.push(
    '-f',
    source.type === 'youtube' ? '18/best[ext=mp4]/best' : 'best[ext=mp4]/best',
    '-o',
    '-',
    sourcePageUrl(source),
  );
  const child = spawn(YTDLP_BIN, args, { windowsHide: true });
  let started = false;
  let stderr = '';
  let ended = false;
  let finished = false;

  const finish = () => {
    if (finished) return;
    finished = true;
    if (!started) {
      fail(res, 502, `yt-dlp could not download this video. ${stderr.slice(-400)}`.trim());
    } else if (!ended) {
      ended = true;
      res.end();
    }
  };

  child.stdout.on('data', (chunk) => {
    if (!started) {
      started = true;
      setAttachmentHeaders(res, filename, 0, 'video/mp4');
      res.writeHead(200);
    }
    if (!res.write(chunk)) {
      child.stdout.pause();
      res.once('drain', () => child.stdout.resume());
    }
  });
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
    if (stderr.length > 4000) stderr = stderr.slice(-4000);
  });
  child.on('error', (error) => {
    stderr += ` ${error.message}`;
    finish();
  });
  child.on('close', finish);
  res.on('close', () => {
    if (!ended && child.exitCode === null) child.kill();
  });
}

/* ------------------------------------------------------------------ */
/* API actions                                                         */
/* ------------------------------------------------------------------ */

function mergeCataloguePack(remoteBuffer, localBuffer) {
  let remote;
  let local;
  try {
    remote = JSON.parse(remoteBuffer.toString('utf8'));
    local = JSON.parse(localBuffer.toString('utf8'));
  } catch {
    return null;
  }
  if (!remote || !local || !remote.catalogue || !local.catalogue) return null;
  if (!Array.isArray(remote.catalogue.episodes) || !Array.isArray(local.catalogue.episodes)) return null;

  const remoteEpisodes = remote.catalogue.episodes;
  const remoteIds = new Set(remoteEpisodes.map((episode) => episode && episode.id));
  const mergedEpisodes = [...remoteEpisodes];
  let kept = 0;
  for (const episode of local.catalogue.episodes) {
    if (!episode || !episode.id || remoteIds.has(episode.id)) continue;
    mergedEpisodes.push(episode);
    kept += 1;
  }

  // Upstream matches files from the 1999 collection by date, which attaches
  // WWF Superstars recordings to Heat episodes. Keep them on the Superstars shelf.
  const isMisplacedSuperstarsSource = (source) => {
    if (!source || source.type !== 'archive') return false;
    try {
      const decoded = decodeURIComponent(source.url || '');
      return decoded.includes('/wwf-1999-complete-collection/') && /WWF Superstars\.mp4$/i.test(decoded);
    } catch {
      return false;
    }
  };
  for (const episode of mergedEpisodes) {
    if (episode && episode.show === 'Heat' && Array.isArray(episode.sources)) {
      episode.sources = episode.sources.filter((source) => !isMisplacedSuperstarsSource(source));
    }
  }
  mergedEpisodes.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  if (!remote.sources) remote.sources = {};
  if (!remote.sources.archive) remote.sources.archive = {};
  if (!Array.isArray(remote.sources.archive.collections)) remote.sources.archive.collections = [];
  const remoteCols = remote.sources.archive.collections;
  const localCols = local.sources && local.sources.archive && Array.isArray(local.sources.archive.collections)
    ? local.sources.archive.collections
    : [];
  const colsById = new Map(remoteCols.map((collection) => [collection.id, collection]));
  for (const localCol of localCols) {
    if (!localCol || !localCol.id) continue;
    const remoteCol = colsById.get(localCol.id);
    if (!remoteCol) {
      remoteCols.push(localCol);
      colsById.set(localCol.id, localCol);
      continue;
    }
    if (localCol.overrides && typeof localCol.overrides === 'object') {
      remoteCol.overrides = remoteCol.overrides && typeof remoteCol.overrides === 'object' ? remoteCol.overrides : {};
      for (const [key, value] of Object.entries(localCol.overrides)) {
        if (!(key in remoteCol.overrides)) remoteCol.overrides[key] = value;
      }
    }
  }

  const remoteAssignments = remote.catalogue.sourceAssignments && typeof remote.catalogue.sourceAssignments === 'object'
    ? remote.catalogue.sourceAssignments
    : {};
  if (local.catalogue.sourceAssignments && typeof local.catalogue.sourceAssignments === 'object') {
    for (const [key, value] of Object.entries(local.catalogue.sourceAssignments)) {
      if (!(key in remoteAssignments)) remoteAssignments[key] = value;
    }
  }
  remote.catalogue.sourceAssignments = remoteAssignments;

  if (Array.isArray(local.retiredSources)) {
    const retired = new Set(Array.isArray(remote.retiredSources) ? remote.retiredSources : []);
    for (const item of local.retiredSources) retired.add(item);
    remote.retiredSources = [...retired];
  }
  const localExcluded = local.sources && Array.isArray(local.sources.excludedRecordings)
    ? local.sources.excludedRecordings
    : [];
  if (localExcluded.length && remote.sources) {
    const excluded = Array.isArray(remote.sources.excludedRecordings) ? remote.sources.excludedRecordings : [];
    const seen = new Set(excluded.map((item) => item && item.source));
    for (const item of localExcluded) {
      if (item && !seen.has(item.source)) {
        excluded.push(item);
        seen.add(item.source);
      }
    }
    remote.sources.excludedRecordings = excluded;
  }

  remote.catalogue.episodes = mergedEpisodes;
  const text = (JSON.stringify(remote, null, 2) + '\n').replace(
    /[\u007f-\uffff]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
  return { buffer: Buffer.from(text, 'utf8'), kept };
}

async function refreshCatalogue() {
  const response = await fetch(MANIFEST_URL, {
    headers: { 'User-Agent': `WrestlingChronologyPC/${VERSION}`, 'Cache-Control': 'no-cache' },
    redirect: 'follow',
  });
  if (!response.ok) throw new Error(`Catalogue manifest returned HTTP ${response.status}`);
  const manifest = await response.json();
  const companies = manifest.companies || {};

  const updated = [];
  const skipped = [];
  const errors = [];

  for (const [id, entry] of Object.entries(companies)) {
    const config = COMPANIES[id];
    if (!config) continue;
    const remote = entry.expanded && entry.expanded.url ? entry.expanded : null;
    const url = remote ? remote.url : entry.url;
    const expected = remote ? remote.sha256 : entry.sha256;
    const expectedBytes = remote ? remote.bytes : entry.bytes;
    if (!url) continue;

    try {
      const target = path.join(CATALOGUE_DIR, config.file);
      const local = fs.existsSync(target) ? fs.readFileSync(target) : null;
      if (local && expected && sha256(local) === expected) {
        skipped.push(id);
        continue;
      }
      const download = await fetch(url, {
        headers: { 'User-Agent': `WrestlingChronologyPC/${VERSION}`, 'Cache-Control': 'no-cache' },
        redirect: 'follow',
      });
      if (!download.ok) throw new Error(`HTTP ${download.status}`);
      const buffer = Buffer.from(await download.arrayBuffer());
      const hash = sha256(buffer);
      if (expected && hash !== expected) {
        throw new Error('checksum mismatch');
      }
      if (expectedBytes && Math.abs(buffer.length - expectedBytes) > 2) {
        throw new Error(`size mismatch (${buffer.length} vs ${expectedBytes})`);
      }
      const merged = local ? mergeCataloguePack(buffer, local) : null;
      const output = merged ? merged.buffer : buffer;
      const tmp = `${target}.download`;
      fs.writeFileSync(tmp, output);
      fs.rmSync(target, { force: true });
      fs.renameSync(tmp, target);
      updated.push({ id, bytes: output.length, keptLocal: merged ? merged.kept : 0 });
    } catch (error) {
      errors.push({ id, error: error.message });
    }
  }

  const localManifest = {
    schemaVersion: manifest.schemaVersion || 1,
    fetchedAt: new Date().toISOString(),
    companies: Object.fromEntries(
      Object.entries(companies).map(([id, entry]) => [id, { revision: entry.revision, sha256: entry.sha256 }]),
    ),
  };
  writeJsonAtomic(path.join(CATALOGUE_DIR, 'manifest.json'), localManifest);
  invalidateLibrary();

  return { updated, skipped, errors };
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  res.on('finish', () => {
    if (Date.now() - started > 1500) {
      console.log(`SLOW ${req.method} ${req.url} ${Date.now() - started}ms`);
    }
  });

  let url;
  try {
    url = new URL(req.url, `http://${HOST}:${PORT}`);
  } catch {
    return fail(res, 400, 'Bad request');
  }
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return fail(res, 400, 'Bad request');
  }

  try {
    /* --- API ----------------------------------------------------- */
    if (pathname === '/api/ping') {
      return sendJson(req, res, { app: 'wrestling-chronology-pc', version: VERSION });
    }

    if (pathname === '/api/config') {
      const companies = Object.values(COMPANIES).map((company) => ({
        id: company.id,
        name: company.name,
        short: company.short,
        period: company.period,
        accent: company.accent,
        primary: company.primary,
        surface: company.surface,
        hero: company.hero,
        available: fs.existsSync(path.join(CATALOGUE_DIR, company.file)),
      }));
      return sendJson(req, res, {
        app: 'wrestling-chronology-pc',
        version: VERSION,
        upstream: APP_REPO,
        ytdlp: HAS_YTDLP,
        companies,
      });
    }

    if (pathname === '/api/state') {
      return sendJson(req, res, state);
    }

    if (pathname.startsWith('/api/library/')) {
      const id = pathname.slice('/api/library/'.length);
      const record = getLibrary(id);
      const etag = record.etag;
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, { ETag: etag });
        return res.end();
      }
      const headers = {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache',
        ETag: etag,
      };
      if (/gzip/.test(req.headers['accept-encoding'] || '')) {
        headers['Content-Encoding'] = 'gzip';
        headers['Content-Length'] = record.gzip.length;
        res.writeHead(200, headers);
        return res.end(record.gzip);
      }
      headers['Content-Length'] = record.json.length;
      res.writeHead(200, headers);
      return res.end(record.json);
    }

    if (pathname.startsWith('/api/episode/')) {
      const rest = pathname.slice('/api/episode/'.length);
      const slash = rest.indexOf('/');
      if (slash < 0) return fail(res, 400, 'Missing episode id');
      const company = rest.slice(0, slash);
      const id = rest.slice(slash + 1);
      if (!COMPANIES[company]) return fail(res, 404, 'Episode not found');
      const record = getLibrary(company);
      const item = record.full.get(id);
      if (!item) return fail(res, 404, 'Episode not found');
      return sendJson(req, res, item);
    }

    if (pathname === '/api/progress' && req.method === 'POST') {
      if (!contentTypeOk(req)) return fail(res, 415, 'Expected application/json');
      const body = JSON.parse(await readBody(req));
      if (!body || typeof body.id !== 'string') return fail(res, 400, 'Missing episode id');
      const id = body.id;
      const previous = state.history[id] || {};
      const pos = Number(body.pos);
      const duration = Number(body.duration);
      const entry = {
        ...previous,
        pos: Number.isFinite(pos) ? Math.max(0, pos) : 0,
        duration: Number.isFinite(duration) ? Math.max(0, duration) : previous.duration || 0,
        watched: Boolean(body.watched),
        part: Number.isInteger(body.part) ? Math.max(0, body.part) : previous.part || 0,
        source: typeof body.source === 'string' ? body.source : previous.source,
        playedAt: Date.now(),
      };
      if (entry.watched) entry.pos = 0;
      state.history[id] = entry;
      saveStateSoon();
      return sendJson(req, res, { ok: true });
    }

    if (pathname === '/api/favorite' && req.method === 'POST') {
      if (!contentTypeOk(req)) return fail(res, 415, 'Expected application/json');
      const body = JSON.parse(await readBody(req));
      if (!body || typeof body.id !== 'string' || !body.id) return fail(res, 400, 'Missing episode id');
      if (body.favorite) state.favorites[body.id] = Date.now();
      else delete state.favorites[body.id];
      saveStateSoon();
      return sendJson(req, res, {
        ok: true,
        favorite: Boolean(body.favorite),
        count: Object.keys(state.favorites).length,
      });
    }

    if (pathname === '/api/settings' && req.method === 'POST') {
      if (!contentTypeOk(req)) return fail(res, 415, 'Expected application/json');
      const body = JSON.parse(await readBody(req));
      const patch = body && typeof body === 'object' ? body : {};
      const allowed = new Set(Object.keys(DEFAULT_STATE.settings));
      for (const [key, value] of Object.entries(patch)) {
        if (allowed.has(key)) state.settings[key] = value;
      }
      saveStateSoon();
      return sendJson(req, res, { ok: true, settings: state.settings });
    }

    if (pathname === '/api/history' && req.method === 'DELETE') {
      const company = url.searchParams.get('company');
      if (company) {
        for (const id of Object.keys(state.history)) {
          if (id.startsWith(`${company}:`)) delete state.history[id];
        }
      } else {
        state.history = {};
      }
      saveStateSoon();
      return sendJson(req, res, { ok: true });
    }

    if (pathname === '/api/refresh' && req.method === 'POST') {
      const result = await refreshCatalogue();
      return sendJson(req, res, { ok: true, ...result });
    }

    if (pathname === '/api/open-data' && req.method === 'POST') {
      openFolder(DATA_DIR);
      return sendJson(req, res, { ok: true });
    }

    if (pathname === '/api/quit' && req.method === 'POST') {
      sendJson(req, res, { ok: true });
      saveStateNow();
      setTimeout(() => process.exit(0), 250);
      return;
    }

    if (pathname.startsWith('/api/download-info/')) {
      const rest = pathname.slice('/api/download-info/'.length);
      const slash = rest.indexOf('/');
      if (slash < 0) return fail(res, 400, 'Missing episode id');
      const company = rest.slice(0, slash);
      const id = rest.slice(slash + 1);
      const index = Number(url.searchParams.get('source'));
      if (!COMPANIES[company]) return fail(res, 404, 'Episode not found');
      if (!Number.isInteger(index) || index < 0) return fail(res, 400, 'Invalid source index');
      return sendJson(req, res, await sourceDownloadInfo(company, id, index));
    }

    if (pathname.startsWith('/api/download/')) {
      const rest = pathname.slice('/api/download/'.length);
      const slash = rest.indexOf('/');
      if (slash < 0) return fail(res, 400, 'Missing episode id');
      const company = rest.slice(0, slash);
      const id = rest.slice(slash + 1);
      const index = Number(url.searchParams.get('source'));
      if (!COMPANIES[company]) return fail(res, 404, 'Episode not found');
      if (!Number.isInteger(index) || index < 0) return fail(res, 400, 'Invalid source index');
      const info = await sourceDownloadInfo(company, id, index);
      if (!info.available) return fail(res, 409, info.reason || 'Download unavailable');
      if (info.kind === 'archive') {
        await streamArchiveDownload(req, res, company, id, index);
        return;
      }
      streamYtdlpDownload(req, res, company, id, index);
      return;
    }

    if (pathname.startsWith('/api/')) {
      return fail(res, 404, 'Unknown API route');
    }

    /* --- Static files -------------------------------------------- */
    let filePath = pathname === '/' ? path.join(PUBLIC_DIR, 'index.html') : path.join(PUBLIC_DIR, pathname);
    const relative = path.relative(PUBLIC_DIR, filePath);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      return fail(res, 403, 'Forbidden');
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      // SPA fallback for unknown non-asset routes.
      if (!path.extname(pathname)) filePath = path.join(PUBLIC_DIR, 'index.html');
      else return fail(res, 404, 'Not found');
    }
    const stat = fs.statSync(filePath);
    const headers = {
      'Content-Type': mimeFor(filePath),
      'Content-Length': stat.size,
      'Cache-Control': pathname.startsWith('/media/') ? 'public, max-age=86400' : 'no-cache',
    };
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    console.error(`${req.method} ${pathname} failed:`, error);
    if (!res.headersSent) fail(res, 500, error.message || 'Internal error');
    else res.end();
  }
});

/* ------------------------------------------------------------------ */
/* Launch                                                              */
/* ------------------------------------------------------------------ */

function openBrowser(target) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', target], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [target], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [target], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    console.log(`Open ${target} in your browser.`);
  }
}

function openFolder(target) {
  try {
    if (process.platform === 'win32') {
      spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [target], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [target], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    /* ignore */
  }
}

function pingExisting() {
  return new Promise((resolve) => {
    const request = http.get(
      { host: HOST, port: PORT, path: '/api/ping', timeout: 1200 },
      (response) => {
        let body = '';
        response.on('data', (chunk) => (body += chunk));
        response.on('end', () => {
          try {
            resolve(JSON.parse(body).app === 'wrestling-chronology-pc');
          } catch {
            resolve(false);
          }
        });
      },
    );
    request.on('error', () => resolve(false));
    request.on('timeout', () => {
      request.destroy();
      resolve(false);
    });
  });
}

async function start() {
  ensureDirs();
  if (!fs.existsSync(STATE_FILE)) saveStateNow();

  const existing = await pingExisting();
  if (existing) {
    const target = `http://${HOST}:${PORT}`;
    console.log(`Wrestling Chronology is already running at ${target}`);
    if (!process.argv.includes('--no-open')) openBrowser(target);
    process.exit(0);
  }

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Set PORT=<number> to use another port.`);
      process.exit(1);
    }
    throw error;
  });

  server.listen(PORT, HOST, () => {
    const target = `http://${HOST}:${PORT}`;
    console.log('');
    console.log('  WRESTLING CHRONOLOGY — PC EDITION');
    console.log(`  ${target}`);
    console.log('  Press Ctrl+C to stop. (The app can be closed from Settings.)');
    console.log('');
    if (!process.argv.includes('--no-open')) openBrowser(target);
  });
}

process.on('SIGINT', () => {
  saveStateNow();
  process.exit(0);
});
process.on('SIGTERM', () => {
  saveStateNow();
  process.exit(0);
});
process.on('exit', saveStateNow);

start();
