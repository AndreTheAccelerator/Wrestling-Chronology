'use strict';

/* ============================================================
   Wrestling Chronology — PC edition
   Vanilla single-page app. No build step, no dependencies.
   ============================================================ */

const S = {
  config: null,
  companies: [],
  company: 'wwe',
  lib: null,
  libs: new Map(),
  state: { settings: {}, history: {} },
  route: { name: 'home', parts: [], query: new URLSearchParams() },
  yearView: null,
  search: { open: false, index: 0, results: [] },
  settingsOpen: false,
  toastTimer: null,
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const esc = (value) =>
  String(value == null ? '' : value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]));

const escapeAttr = esc;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function dateObj(iso) {
  const date = new Date(`${iso}T12:00:00`);
  return Number.isNaN(date.getTime()) ? new Date(`${iso}T00:00:00Z`) : date;
}

function fmtDate(iso) {
  const date = dateObj(iso);
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

function fmtLongDate(iso) {
  const date = dateObj(iso);
  return `${WEEKDAYS_SHORT[date.getDay()]} ${date.getDate()} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

function fmtDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (!total) return '—';
  const hours = Math.floor(total / 3600);
  const minutes = Math.round((total % 3600) / 60);
  if (hours && minutes) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  if (hours) return `${hours}h`;
  return `${minutes}m`;
}

function fmtClock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

function fmtBytes(bytes) {
  const value = Number(bytes) || 0;
  if (!value) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let index = 0;
  let size = value;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size >= 10 || index === 0 ? Math.round(size) : size.toFixed(1)} ${units[index]}`;
}

function number(value) {
  return Number(value || 0).toLocaleString('en-GB');
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function companyConfig(id = S.company) {
  return S.companies.find((company) => company.id === id) || S.companies[0] || {
    id: 'wwe', name: 'WWF / WWE', short: 'WWE', accent: '#f17385', primary: '#a12d45', surface: '#1c2034', hero: 'wwe.jpg',
  };
}

function prettyShow(show, year = 0) {
  if (show === 'Saturday Night' && S.company === 'wwe') return "Saturday Night's Main Event";
  if (show === 'Saturday Night' && S.company === 'wcw') {
    if (year && year < 1992) return 'World Championship Wrestling';
    if (year === 1992) return 'WCW TV / Saturday Night';
  }
  if (show === 'Superstars' && S.company === 'wwe') return year && year >= 2009 ? 'WWE Superstars' : 'WWF Superstars';
  return show;
}

function displayTitle(ep) {
  if (!ep) return '';
  if (ep.title && ep.title !== ep.show) return ep.title;
  return prettyShow(ep.show, ep.year) || ep.title;
}

function historyEntry(id) {
  return S.state.history[id] || null;
}

function isWatched(ep) {
  const entry = historyEntry(ep.id);
  return Boolean(entry && entry.watched);
}

function isFavorite(id) {
  return Boolean(S.state.favorites && S.state.favorites[id]);
}

function heartIcon() {
  return '<svg class="heart-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5 4.2 12.7a4.8 4.8 0 0 1 6.8-6.8l1 1 1-1a4.8 4.8 0 0 1 6.8 6.8Z"/></svg>';
}

function favoriteButton(id, className = '') {
  const active = isFavorite(id);
  const label = active ? 'Remove from favorites' : 'Add to favorites';
  return `<button class="fav-btn ${className} ${active ? 'active' : ''}" type="button" data-favorite="${escapeAttr(id)}" aria-pressed="${active}" aria-label="${label}" title="${label}">${heartIcon()}</button>`;
}

function updateFavoriteCount() {
  const node = $('#favorites-count');
  if (!node) return;
  const count = S.lib
    ? Object.keys(S.state.favorites).filter((id) => S.lib.byId.has(id)).length
    : 0;
  node.textContent = count ? String(count) : '';
  node.classList.toggle('has', count > 0);
}

function updateFavoriteUI(id) {
  const active = isFavorite(id);
  const label = active ? 'Remove from favorites' : 'Add to favorites';
  $$('[data-favorite]').forEach((button) => {
    if (button.dataset.favorite !== id) return;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', label);
    button.title = label;
    if (button.id === 'favorite-btn') {
      button.innerHTML = `${heartIcon()}${active ? 'Favorited' : 'Favorite'}`;
      button.className = `btn ${active ? 'btn-primary' : 'btn-outline'} watch-fav`;
    } else {
      button.innerHTML = heartIcon();
    }
  });
  updateFavoriteCount();
}

function toggleFavorite(id) {
  const next = !isFavorite(id);
  const previous = S.state.favorites[id];
  if (next) S.state.favorites[id] = Date.now();
  else delete S.state.favorites[id];
  updateFavoriteUI(id);
  if (!next && S.route.name === 'favorites') renderFavorites(false);
  toast(next ? 'Added to favorites' : 'Removed from favorites');
  postJson('/api/favorite', { id, favorite: next }).then((response) => {
    if (!response.ok) throw new Error('Could not save favorite');
  }).catch(() => {
    if (next) delete S.state.favorites[id];
    else S.state.favorites[id] = previous || Date.now();
    updateFavoriteUI(id);
    if (!next && S.route.name === 'favorites') renderFavorites(false);
    toast('Could not update favorites', true);
  });
}

function progressPercent(ep) {
  const entry = historyEntry(ep.id);
  if (!entry) return 0;
  if (entry.watched) return 100;
  if (!entry.pos || !entry.duration) return 0;
  return clamp(Math.round((entry.pos / entry.duration) * 100), 1, 99);
}

/* ------------------------------------------------------------------ */
/* API                                                                */
/* ------------------------------------------------------------------ */

async function api(path, options = {}) {
  const response = await fetch(path, options);
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (body && body.error) message = body.error;
    } catch { /* ignore */ }
    throw new Error(message);
  }
  return response.json();
}

function postJson(path, body, keepalive = false) {
  return fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    keepalive,
  });
}

function toast(message, isError = false) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.toggle('err', Boolean(isError));
  element.hidden = false;
  clearTimeout(S.toastTimer);
  S.toastTimer = setTimeout(() => { element.hidden = true; }, 3600);
}

/* ------------------------------------------------------------------ */
/* Boot                                                               */
/* ------------------------------------------------------------------ */

async function boot() {
  bindChrome();
  try {
    const [config, state] = await Promise.all([api('/api/config'), api('/api/state')]);
    S.config = config;
    S.companies = config.companies || [];
    S.state = {
      settings: { ...config.settings, ...(state.settings || {}) },
      history: state.history || {},
      favorites: state.favorites || {},
    };
    S.company = S.companies.some((company) => company.id === S.state.settings.company && company.available)
      ? S.state.settings.company
      : (S.companies.find((company) => company.id === 'wwe' && company.available) || S.companies[0]).id;

    applyTheme();
    renderCompanyMenu();
    $('#boot-sub').textContent = `Opening ${companyConfig().name}…`;
    await loadLibrary(S.company);
    bindGlobal();
    render();
    setTimeout(() => $('#boot').classList.add('done'), 220);
  } catch (error) {
    console.error(error);
    $('#boot-sub').textContent = `Could not start: ${error.message}`;
    $('#boot').classList.add('done');
    fatal(error.message);
  }
}

function applyTheme() {
  const company = companyConfig();
  const root = document.documentElement;
  root.style.setProperty('--accent', company.accent);
  root.style.setProperty('--accent-soft', `color-mix(in srgb, ${company.accent} 14%, transparent)`);
  root.style.setProperty('--accent-ink', '#150609');
  $('#company-label').textContent = company.name;
  $('#company-dot').style.background = company.accent;
  document.title = `${company.name} · Wrestling Chronology`;
}

async function loadLibrary(id) {
  if (S.libs.has(id)) {
    S.lib = S.libs.get(id);
    return S.lib;
  }
  const library = await api(`/api/library/${id}`);
  prepareLibrary(library);
  S.libs.set(id, library);
  S.lib = library;
  return library;
}

function prepareLibrary(library) {
  library.byId = new Map();
  library.yearMeta = new Map();
  for (const episode of library.episodes) {
    library.byId.set(episode.id, episode);
    let meta = library.yearMeta.get(episode.year);
    if (!meta) {
      meta = { count: 0, shows: new Map() };
      library.yearMeta.set(episode.year, meta);
    }
    meta.count += 1;
    meta.shows.set(episode.show, (meta.shows.get(episode.show) || 0) + 1);
  }
  for (const meta of library.yearMeta.values()) {
    meta.topShows = [...meta.shows.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([name]) => name);
  }
}

function showLoading(text = 'Loading…') {
  $('#app').innerHTML = `<div class="empty-state" style="margin-top:14vh"><div class="player-loading" style="position:static;background:transparent"><div class="spin"></div></div><h3>${esc(text)}</h3><p>Reading the local catalogue.</p></div>`;
}

function fatal(message) {
  $('#app').innerHTML = `<div class="empty-state" style="margin-top:14vh">
    <h3>Something went wrong</h3>
    <p>${esc(message)}</p>
    <button class="btn btn-primary" id="retry-button">Try again</button>
  </div>`;
  const retry = $('#retry-button');
  if (retry) retry.addEventListener('click', () => location.reload());
}

/* ------------------------------------------------------------------ */
/* Chrome: top bar, company menu, routing                             */
/* ------------------------------------------------------------------ */

function bindChrome() {
  $('#company-button').addEventListener('click', (event) => {
    event.stopPropagation();
    const menu = $('#company-menu');
    menu.hidden = !menu.hidden;
    $('#company-button').setAttribute('aria-expanded', String(!menu.hidden));
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.company-picker')) {
      $('#company-menu').hidden = true;
      $('#company-button').setAttribute('aria-expanded', 'false');
    }
  });
  $('#company-menu').addEventListener('click', (event) => {
    const item = event.target.closest('[data-company]');
    if (!item || item.disabled) return;
    switchCompany(item.dataset.company);
  });
  window.addEventListener('hashchange', () => render());
}

function renderCompanyMenu() {
  const menu = $('#company-menu');
  menu.innerHTML = S.companies.map((company) => `
    <button class="dropdown-item ${company.id === S.company ? 'active' : ''}" data-company="${escapeAttr(company.id)}" ${company.available ? '' : 'disabled'}>
      <span class="dd-dot" style="background:${escapeAttr(company.accent)}"></span>
      <span class="dd-name">${esc(company.name)}</span>
      <span class="dd-period">${esc(company.period)}</span>
    </button>`).join('');
}

async function switchCompany(id) {
  if (id === S.company) {
    $('#company-menu').hidden = true;
    return;
  }
  const company = S.companies.find((entry) => entry.id === id);
  if (!company || !company.available) return;
  $('#company-menu').hidden = true;
  $('#company-button').setAttribute('aria-expanded', 'false');
  S.company = id;
  S.yearView = null;
  S.state.settings.company = id;
  postJson('/api/settings', { company: id }).catch(() => {});
  applyTheme();
  renderCompanyMenu();
  teardownPlayer();
  showLoading(`Opening ${company.name}…`);
  try {
    await loadLibrary(id);
    if (location.hash && location.hash !== '#/' && location.hash !== '') {
      location.hash = '#/';
    } else {
      render();
    }
  } catch (error) {
    fatal(error.message);
  }
}

function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [pathPart, queryPart = ''] = raw.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  const query = new URLSearchParams(queryPart);
  let name = 'home';
  if (parts[0] === 'years') name = 'years';
  else if (parts[0] === 'year') name = 'year';
  else if (parts[0] === 'watch') name = 'watch';
  else if (parts[0] === 'history') name = 'history';
  else if (parts[0] === 'favorites') name = 'favorites';
  else if (parts[0] === 'random') name = 'random';
  else if (parts[0] === 'search') name = 'search';
  return { name, parts, query };
}

function updateNav(route) {
  $$('#nav a').forEach((link) => {
    const nav = link.dataset.nav;
    const active = (nav === 'home' && route.name === 'home')
      || (nav === 'years' && (route.name === 'years' || route.name === 'year'))
      || (nav === 'favorites' && route.name === 'favorites')
      || (nav === 'history' && route.name === 'history')
      || (nav === 'random' && route.name === 'random');
    link.classList.toggle('active', active);
  });
}

let renderToken = 0;

function render() {
  const route = parseRoute();
  S.route = route;
  updateNav(route);
  updateFavoriteCount();
  closeSearch();
  teardownPlayer();
  const token = ++renderToken;

  if (route.name === 'years') return renderYears();
  if (route.name === 'year') return renderYear(Number(route.parts[1]), route.query);
  if (route.name === 'favorites') return renderFavorites();
  if (route.name === 'history') return renderHistory();
  if (route.name === 'watch') return renderWatch(decodeURIComponent(route.parts.slice(1).join('/')), token);
  if (route.name === 'random') return goRandom();
  if (route.name === 'search') {
    renderHome();
    openSearch(route.query.get('q') || '');
    return;
  }
  return renderHome();
}

function goRandom() {
  if (!S.lib || !S.lib.episodes.length) return renderHome();
  const years = S.lib.years;
  const year = years[Math.floor(Math.random() * years.length)];
  const pool = S.lib.episodes.filter((episode) => episode.year === year.year);
  const episode = pool[Math.floor(Math.random() * pool.length)];
  openEpisode(episode.id, yearQueue(episode.year, 'All', pool.map((item) => item.id)));
}

function yearQueue(year, show = 'All', ids = null) {
  const list = ids || S.lib.episodes
    .filter((episode) => episode.year === year && (show === 'All' || episode.show === show))
    .map((episode) => episode.id);
  return { company: S.company, year, show, ids: list };
}

function openEpisode(id, queue = null) {
  if (queue) {
    try { sessionStorage.setItem('wc.queue', JSON.stringify(queue)); } catch { /* ignore */ }
  } else {
    try { sessionStorage.removeItem('wc.queue'); } catch { /* ignore */ }
  }
  const target = `#/watch/${encodeURIComponent(id)}`;
  if (location.hash === target) render();
  else location.hash = target;
}

function scrollTop() {
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/* ------------------------------------------------------------------ */
/* Home                                                               */
/* ------------------------------------------------------------------ */

function resumeList(limit = 6) {
  return Object.entries(S.state.history)
    .filter(([id, entry]) => entry && entry.pos > 30 && !entry.watched && S.lib.byId.has(id))
    .sort((a, b) => (b[1].playedAt || 0) - (a[1].playedAt || 0))
    .slice(0, limit)
    .map(([id, entry]) => ({ episode: S.lib.byId.get(id), entry }));
}

function onThisDay() {
  const now = new Date();
  const suffix = `-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  let list = S.lib.episodes.filter((episode) => episode.date.slice(4) === suffix);
  let title = `On this day · ${now.getDate()} ${MONTHS[now.getMonth()]}`;
  if (list.length < 3) {
    list = [...S.lib.episodes]
      .sort((a, b) => (b.discoveredAt || 0) - (a.discoveredAt || 0))
      .slice(0, 10);
    title = 'Recently added to the archive';
  }
  return { title, list: list.slice(0, 10) };
}

function renderHome() {
  scrollTop();
  const company = companyConfig();
  const first = S.lib.years[0];
  const last = S.lib.years[S.lib.years.length - 1];
  const resume = resumeList(1)[0];
  const heroArt = company.hero
    ? `<img class="hero-art" src="/media/heroes/${escapeAttr(company.hero)}" alt="" aria-hidden="true" draggable="false">`
    : '';
  const sideEpisode = resume ? resume.episode : null;
  const sideYear = resume ? null : first.year;

  const sideCard = sideEpisode
    ? `<a class="side-card" href="#/watch/${encodeURIComponent(sideEpisode.id)}" data-episode="${escapeAttr(sideEpisode.id)}" data-year="${sideEpisode.year}">
        <div class="side-thumb">${thumbImage(sideEpisode, '')}</div>
        <div><div class="side-title">${esc(displayTitle(sideEpisode))}</div>
        <div class="side-meta">${esc(fmtDate(sideEpisode.date))} · ${fmtDuration(sideEpisode.duration)}</div></div>
      </a>
      <div class="side-progress"><span style="width:${progressPercent(sideEpisode)}%"></span></div>`
    : `<a class="side-card" href="#/year/${sideYear}">
        <div class="side-thumb side-year-thumb"><span>${sideYear}</span></div>
        <div><div class="side-title">Start at the beginning</div>
        <div class="side-meta">${number(first.count)} recordings from ${sideYear}</div></div>
      </a>`;

  const continueRail = resumeList(8);
  const day = onThisDay();
  const recentYears = [...S.lib.years].sort((a, b) => b.year - a.year).slice(0, 14);

  $('#app').innerHTML = `
    <section class="hero ${company.hero ? '' : 'no-art'}">
      ${heroArt}
      <div class="hero-scrim"></div>
      <div class="hero-content">
        <div class="hero-eyebrow"><span class="line"></span><span>${esc(company.period)} · The complete run</span></div>
        <h1>${esc(company.name)}</h1>
        <div class="hero-meta">
          <span><strong>${number(S.lib.count)}</strong> recordings</span>
          <span><strong>${S.lib.years.length}</strong> years</span>
          <span>${first.year} – ${last.year}</span>
          <span>Chronological, uncut</span>
        </div>
        <div class="hero-actions">
          ${resume
            ? `<button class="btn btn-primary" id="hero-resume">Continue watching${playIcon()}</button>`
            : `<a class="btn btn-primary" href="#/year/${first.year}">Start in ${first.year}${playIcon()}</a>`}
          <a class="btn btn-outline" href="#/years">Browse all years</a>
          <button class="btn btn-ghost" id="hero-random">Surprise me</button>
        </div>
      </div>
      <aside class="hero-side">
        <span class="eyebrow">${resume ? 'Pick up where you left off' : 'Where to start'}</span>
        ${sideCard}
      </aside>
    </section>

    ${continueRail.length ? `
      <section class="section">
        <div class="section-head"><h2>Continue watching</h2><span class="section-note">${continueRail.length} in progress</span></div>
        <div class="rail">${continueRail.map(({ episode }) => episodeCard(episode)).join('')}</div>
      </section>` : ''}

    <section class="section">
      <div class="section-head"><h2>${esc(day.title)}</h2><span class="section-note">${number(day.list.length)} picks</span></div>
      <div class="rail">${day.list.map((episode) => episodeCard(episode)).join('')}</div>
    </section>

    <section class="section">
      <div class="section-head"><h2>Years</h2><span class="section-note">${number(S.lib.count)} shows across ${S.lib.years.length} years</span><a href="#/years">All years →</a></div>
      <div class="year-grid">${recentYears.map(({ year, count }) => yearCard(year, count)).join('')}</div>
    </section>`;

  const heroResume = $('#hero-resume');
  if (heroResume) {
    heroResume.addEventListener('click', () => openEpisode(resume.episode.id, yearQueue(resume.episode.year)));
  }
  const heroRandom = $('#hero-random');
  if (heroRandom) heroRandom.addEventListener('click', goRandom);
  bindEpisodeLinks($('#app'));
}

function yearCard(year, count) {
  const meta = S.lib.yearMeta.get(year) || { topShows: [] };
  return `<a class="year-card" href="#/year/${year}">
    <span class="year-bar"></span>
    <span class="year-number">${year}</span>
    <span class="year-count">${number(count)} recordings</span>
    <span class="year-shows">${esc(meta.topShows.join(' · ') || '')}</span>
  </a>`;
}

function thumbImage(episode, className = '') {
  const source = episode.thumb ? `<img src="${escapeAttr(episode.thumb)}" loading="lazy" alt="">` : '';
  return `<span class="fallback ${className}">${esc(episode.show)}</span>${source}`;
}

function episodeCard(episode) {
  const watched = isWatched(episode);
  const percent = progressPercent(episode);
  return `<div class="ep-card-shell">
  <a class="ep-card ${watched ? 'watched' : ''}" href="#/watch/${encodeURIComponent(episode.id)}" data-episode="${escapeAttr(episode.id)}" data-year="${episode.year}">
    <div class="thumb">
      ${thumbImage(episode)}
      <span class="play-hover">${playIcon()}</span>
      ${percent ? `<div class="ep-progress" style="left:0;right:0;bottom:0"><span style="width:${percent}%"></span></div>` : ''}
    </div>
    <div class="card-title">${esc(displayTitle(episode))}</div>
    <div class="card-meta"><span>${esc(fmtDate(episode.date))}</span><span class="dotsep"></span><span>${esc(prettyShow(episode.show, episode.year))}</span></div>
  </a>
  ${favoriteButton(episode.id, 'card-fav')}
</div>`;
}

function playIcon() {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.14v13.72a.5.5 0 0 0 .76.43l11.24-6.86a.5.5 0 0 0 0-.86L8.76 4.71A.5.5 0 0 0 8 5.14z"/></svg>`;
}

function bindEpisodeLinks(root) {
  $$('[data-episode]', root).forEach((link) => {
    if (link.dataset.bound) return;
    link.dataset.bound = '1';
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      const year = Number(link.dataset.year);
      let queue = null;
      if (S.route.name === 'year' && S.yearView && S.yearView.year === year && S.yearView.list.length) {
        queue = yearQueue(year, S.yearView.show, S.yearView.list.map((episode) => episode.id));
      } else {
        queue = yearQueue(year);
      }
      openEpisode(link.dataset.episode, queue);
    });
  });
}

/* ------------------------------------------------------------------ */
/* Years                                                              */
/* ------------------------------------------------------------------ */

function renderYears() {
  scrollTop();
  const oldest = S.lib.years[0].year;
  const newest = S.lib.years[S.lib.years.length - 1].year;
  $('#app').innerHTML = `
    <header class="page-head">
      <div>
        <span class="eyebrow">${esc(companyConfig().name)}</span>
        <h1>Every year</h1>
        <p class="page-sub">${number(S.lib.count)} recordings from ${oldest} to ${newest}, arranged the way they aired. Pick a year, then let it roll.</p>
      </div>
      <div class="head-actions"><button class="btn btn-outline" id="years-random">Surprise me</button></div>
    </header>
    <div class="year-grid">${[...S.lib.years].sort((a, b) => b.year - a.year).map(({ year, count }) => yearCard(year, count)).join('')}</div>`;
  const random = $('#years-random');
  if (random) random.addEventListener('click', goRandom);
}

/* ------------------------------------------------------------------ */
/* Year view                                                          */
/* ------------------------------------------------------------------ */

function yearUrl(year, options = {}) {
  const query = new URLSearchParams();
  if (options.show && options.show !== 'All') query.set('show', options.show);
  if (options.extras) query.set('extras', '1');
  if (options.unwatched) query.set('unwatched', '1');
  const suffix = query.toString();
  return `#/year/${year}${suffix ? `?${suffix}` : ''}`;
}

function renderYear(year, query) {
  scrollTop();
  if (!Number.isFinite(year) || !S.lib.yearMeta.has(year)) {
    $('#app').innerHTML = `<div class="empty-state"><h3>Year not found</h3><p>This library has no recordings for that year.</p><a class="btn btn-primary" href="#/years">Browse years</a></div>`;
    return;
  }

  const all = S.lib.episodes.filter((episode) => episode.year === year);
  let show = query.get('show') || 'All';
  const extras = query.has('extras') ? query.get('extras') === '1' : Boolean(S.state.settings.extras);
  const unwatched = query.has('unwatched') ? query.get('unwatched') === '1' : Boolean(S.state.settings.hideWatched);
  const needsExtras = S.company === 'wcw' && year < 1997;
  const isMain = (episode) => !needsExtras || ['Nitro', 'Thunder', 'PPV'].includes(episode.show);

  const showCounts = new Map();
  for (const episode of all) showCounts.set(episode.show, (showCounts.get(episode.show) || 0) + 1);
  if (show !== 'All' && !showCounts.has(show)) show = 'All';
  const showList = [...showCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const extrasHidden = needsExtras && !extras ? all.filter((episode) => !isMain(episode)).length : 0;
  const extrasTotal = needsExtras ? all.filter((episode) => !isMain(episode)).length : 0;

  let base = all.filter((episode) => (show === 'All' ? (extras || isMain(episode)) : episode.show === show));
  const baseAll = base;
  if (unwatched) base = base.filter((episode) => !isWatched(episode));
  const unwatchedCount = baseAll.filter((episode) => !isWatched(episode)).length;
  const monthCounts = Array.from({ length: 12 }, () => 0);
  for (const episode of base) monthCounts[Number(episode.date.slice(5, 7)) - 1] += 1;

  S.yearView = { year, list: base, show, extras, unwatched, query: '' };

  const meta = S.lib.yearMeta.get(year);
  const first = base[0];

  $('#app').innerHTML = `
    <header class="page-head">
      <div>
        <span class="eyebrow">${esc(companyConfig().name)} · ${number(all.length)} recordings</span>
        <h1>${year}</h1>
        <p class="page-sub">${esc(meta.topShows.join(' · '))}${extrasHidden ? ` · ${extrasHidden} extra recordings hidden` : ''}</p>
      </div>
      <div class="head-actions">
        <button class="btn btn-primary" id="play-year" ${first ? '' : 'disabled'}>Play ${year}${playIcon()}</button>
        <button class="btn btn-outline btn-sm" id="random-year" title="Random episode from ${year}">Shuffle</button>
      </div>
    </header>

    <div class="filter-wrap">
      <div class="filter-bar">
        <span class="filter-label">Shows</span>
        <select class="select" id="show-filter" aria-label="Filter by show">
          <option value="All">All shows (${number(baseAll.length)}${extrasHidden ? ` of ${number(all.length)}` : ''})</option>
          ${showList.map(([name, count]) => `<option value="${escapeAttr(name)}" ${name === show ? 'selected' : ''}>${esc(prettyShow(name, year))} (${number(count)})</option>`).join('')}
        </select>
        <label class="chip-toggle ${unwatched ? 'active' : ''}"><input type="checkbox" id="unwatched-toggle" ${unwatched ? 'checked' : ''}>Unwatched only <span class="count">${number(unwatchedCount)}</span></label>
        ${needsExtras ? `<label class="chip-toggle ${extras ? 'active' : ''}" title="${extras ? 'Hide smaller programmes' : 'Show every programme in this year'}"><input type="checkbox" id="extras-toggle" ${extras ? 'checked' : ''}>${extras ? 'Extras included' : 'Include extras'} <span class="count">${extras ? 'shown' : `${number(extrasTotal)} hidden`}</span></label>` : ''}
        <input class="text-input" id="year-search" type="search" placeholder="Filter this year…" autocomplete="off">
      </div>
      <div class="month-strip" id="month-strip">
        ${monthCounts.map((count, index) => `<button class="month-chip" data-month="${index + 1}">${MONTHS_SHORT[index]}<span class="mcount">${count || ''}</span></button>`).join('')}
      </div>
    </div>

    <div class="result-line"><span id="result-count"><strong>${number(base.length)}</strong> shows</span><span class="rule"></span><span>${esc(show === 'All' ? 'All programmes' : prettyShow(show, year))}</span></div>
    <div class="ep-list" id="ep-list"></div>`;

  renderYearList(base, query);

  const playYear = $('#play-year');
  if (playYear) {
    playYear.addEventListener('click', () => {
      if (!S.yearView.list.length) return;
      openEpisode(S.yearView.list[0].id, yearQueue(year, show, S.yearView.list.map((episode) => episode.id)));
    });
  }
  const randomYear = $('#random-year');
  if (randomYear) {
    randomYear.addEventListener('click', () => {
      const list = S.yearView.list;
      if (!list.length) return;
      const episode = list[Math.floor(Math.random() * list.length)];
      openEpisode(episode.id, yearQueue(year, show, list.map((item) => item.id)));
    });
  }
  $('#show-filter').addEventListener('change', (event) => {
    location.hash = yearUrl(year, { show: event.target.value, extras, unwatched });
  });
  $('#unwatched-toggle').addEventListener('change', (event) => {
    location.hash = yearUrl(year, { show, extras, unwatched: event.target.checked });
  });
  const extrasToggle = $('#extras-toggle');
  if (extrasToggle) {
    extrasToggle.addEventListener('change', (event) => {
      location.hash = yearUrl(year, { show, extras: event.target.checked, unwatched });
    });
  }
  $('#year-search').addEventListener('input', () => filterYearList());
  $('#month-strip').addEventListener('click', (event) => {
    const chip = event.target.closest('[data-month]');
    if (!chip) return;
    const month = Number(chip.dataset.month);
    const target = $(`#month-${month}`);
    $$('.month-chip').forEach((item) => item.classList.toggle('active', item === chip));
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  bindEpisodeLinks($('#ep-list'));
}

function renderYearList(list, query = new URLSearchParams()) {
  const container = $('#ep-list');
  if (!container) return;
  S.yearView.list = list;
  S.yearView.query = query.get('q') || '';

  if (!list.length) {
    container.innerHTML = `<div class="empty-state"><h3>Nothing here</h3><p>Try another show, turn off a filter, or include extras.</p></div>`;
    const result = $('#result-count');
    if (result) result.innerHTML = '<strong>0</strong> shows';
    return;
  }

  let lastMonth = '';
  let html = '';
  const countsByMonth = new Map();
  for (const episode of list) {
    const month = Number(episode.date.slice(5, 7));
    countsByMonth.set(month, (countsByMonth.get(month) || 0) + 1);
  }
  for (const episode of list) {
    const date = dateObj(episode.date);
    const month = date.getMonth() + 1;
    if (month !== lastMonth) {
      lastMonth = month;
      html += `<div class="month-band" id="month-${month}">
        <h3>${MONTHS[date.getMonth()]}</h3>
        <span class="m-line"></span>
        <span class="m-count">${countsByMonth.get(month)} show${countsByMonth.get(month) === 1 ? '' : 's'}</span>
      </div>`;
    }
    html += episodeRow(episode);
  }
  container.innerHTML = html;

  const result = $('#result-count');
  if (result) {
    result.innerHTML = `<strong>${number(list.length)}</strong> shows`;
  }
  bindEpisodeLinks(container);
}

function filterYearList() {
  if (!S.yearView) return;
  const input = $('#year-search');
  const terms = (input.value || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  const year = S.yearView.year;
  const show = S.yearView.show;
  const extras = S.yearView.extras;
  const unwatched = S.yearView.unwatched;
  const needsExtras = S.company === 'wcw' && year < 1997;
  const isMain = (episode) => !needsExtras || ['Nitro', 'Thunder', 'PPV'].includes(episode.show);
  let list = S.lib.episodes.filter((episode) => episode.year === year)
    .filter((episode) => (show === 'All' ? (extras || isMain(episode)) : episode.show === show));
  if (unwatched) list = list.filter((episode) => !isWatched(episode));
  if (terms.length) {
    list = list.filter((episode) => {
      const haystack = `${episode.title} ${episode.show} ${episode.date} ${episode.description}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }
  renderYearList(list);
}

function episodeRow(episode) {
  const watched = isWatched(episode);
  const percent = progressPercent(episode);
  const date = dateObj(episode.date);
  const badges = episode.sourceTypes.slice(0, 3).map((type) => `<span class="badge ${escapeAttr(type)}">${esc(type === 'okru' ? 'OK.ru' : type === 'youtube' ? 'YouTube' : type === 'dailymotion' ? 'Dailymotion' : 'Archive')}</span>`).join('');
  return `<div class="ep-row-shell">
  <a class="ep-row ${watched ? 'watched' : ''}" href="#/watch/${encodeURIComponent(episode.id)}" data-episode="${escapeAttr(episode.id)}" data-year="${episode.year}">
    <div class="ep-date">
      <span class="d">${date.getDate()}</span>
      <span class="m">${MONTHS_SHORT[date.getMonth()]}</span>
      <span class="wd">${WEEKDAYS_SHORT[date.getDay()]}</span>
    </div>
    <div class="ep-thumb">
      <span class="fallback">${esc(episode.show)}</span>
      ${episode.thumb ? `<img src="${escapeAttr(episode.thumb)}" loading="lazy" alt="">` : ''}
      ${episode.show === 'PPV' ? '<span class="ppv-mark">PPV</span>' : ''}
      ${watched ? '<span class="watched-check">✓</span>' : ''}
    </div>
    <div class="ep-info">
      <div class="ep-kicker"><span class="show-tag">${esc(prettyShow(episode.show, episode.year))}</span><span class="ep-sub">${number(episode.sourceCount)} source${episode.sourceCount === 1 ? '' : 's'}</span></div>
      <div class="ep-title">${esc(displayTitle(episode))}</div>
      <div class="ep-desc">${esc((episode.description || '').split('\n')[0].slice(0, 200))}</div>
    </div>
    <div class="ep-side">
      <span class="ep-duration">${fmtDuration(episode.duration)}${episode.height ? ` · ${episode.height}p` : ''}</span>
      <div class="badges">${badges}</div>
      <span class="ep-watch-state">${watched ? 'Watched' : percent ? `${percent}% watched` : ''}</span>
    </div>
    <div class="ep-progress"><span style="width:${percent}%"></span></div>
  </a>
  ${favoriteButton(episode.id, 'row-fav')}
</div>`;
}

/* ------------------------------------------------------------------ */
/* History                                                            */
/* ------------------------------------------------------------------ */

function renderHistory() {
  scrollTop();
  const all = Object.entries(S.state.history)
    .filter(([id]) => S.lib.byId.has(id))
    .map(([id, entry]) => ({ episode: S.lib.byId.get(id), entry }))
    .sort((a, b) => (b.entry.playedAt || 0) - (a.entry.playedAt || 0));

  const inProgress = all.filter(({ entry }) => !entry.watched && entry.pos > 0);
  const watched = all.filter(({ entry }) => entry.watched);
  const seconds = all.reduce((total, { entry }) => total + (entry.watched ? (entry.duration || 0) : (entry.pos || 0)), 0);
  const hours = Math.round(seconds / 3600);

  const empty = !inProgress.length && !watched.length;

  $('#app').innerHTML = `
    <header class="page-head">
      <div>
        <span class="eyebrow">${esc(companyConfig().name)} · local watch history</span>
        <h1>History</h1>
        <p class="page-sub">Progress is stored on this PC. Nothing leaves the machine.</p>
      </div>
      ${empty ? '' : '<div class="head-actions"><button class="btn btn-outline btn-sm" id="clear-history">Clear history</button></div>'}
    </header>

    <div class="history-stats">
      <div class="stat"><div class="stat-value">${number(watched.length)}</div><div class="stat-label">Watched</div></div>
      <div class="stat"><div class="stat-value">${number(inProgress.length)}</div><div class="stat-label">In progress</div></div>
      <div class="stat"><div class="stat-value">${number(hours)}h</div><div class="stat-label">Recorded viewing</div></div>
    </div>

    ${empty ? `<div class="empty-state"><h3>No history yet</h3><p>Play something and it will show up here, ready to resume.</p><a class="btn btn-primary" href="#/">Find something to watch</a></div>` : ''}

    ${inProgress.length ? `<section class="section" style="margin-top:0">
      <div class="section-head"><h2>Continue watching</h2><span class="section-note">${inProgress.length} unfinished</span></div>
      <div class="ep-list">${inProgress.map(({ episode }) => episodeRow(episode)).join('')}</div>
    </section>` : ''}

    ${watched.length ? `<section class="section">
      <div class="section-head"><h2>Watched</h2><span class="section-note">${watched.length} completed</span></div>
      <div class="ep-list">${watched.map(({ episode }) => episodeRow(episode)).join('')}</div>
    </section>` : ''}`;

  bindEpisodeLinks($('#app'));
  const clear = $('#clear-history');
  if (clear) {
    clear.addEventListener('click', clearHistory);
  }
}

async function clearHistory() {
  if (!window.confirm(`Clear the ${companyConfig().name} watch history? This cannot be undone.`)) return;
  try {
    await fetch(`/api/history?company=${encodeURIComponent(S.company)}`, { method: 'DELETE' });
    for (const id of Object.keys(S.state.history)) {
      if (id.startsWith(`${S.company}:`)) delete S.state.history[id];
    }
    toast('Watch history cleared');
    renderHistory();
  } catch (error) {
    toast(error.message, true);
  }
}

/* ------------------------------------------------------------------ */
/* Favorites                                                          */
/* ------------------------------------------------------------------ */

function renderFavorites(scrollToTop = true) {
  if (scrollToTop) scrollTop();
  updateFavoriteCount();
  const items = Object.entries(S.state.favorites)
    .filter(([id]) => S.lib.byId.has(id))
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => S.lib.byId.get(id));
  const seconds = items.reduce((total, episode) => total + (Number(episode.duration) || 0), 0);
  const runtime = fmtDuration(seconds);
  const otherCount = Object.keys(S.state.favorites).filter((id) => !S.lib.byId.has(id)).length;

  $('#app').innerHTML = `
    <header class="page-head">
      <div>
        <span class="eyebrow">${esc(companyConfig().name)} · personal collection</span>
        <h1>Favorites</h1>
        <p class="page-sub">${items.length
          ? `${number(items.length)} recording${items.length === 1 ? '' : 's'} you've hearted, newest first.`
          : 'Heart any recording in the library and it will be waiting here.'}</p>
      </div>
    </header>

    ${items.length ? `
      <div class="history-stats">
        <div class="stat"><div class="stat-value">${number(items.length)}</div><div class="stat-label">Favorites</div></div>
        <div class="stat"><div class="stat-value">${runtime}</div><div class="stat-label">Total runtime</div></div>
      </div>
      <div class="section-head"><h2>Recently favorited</h2><span class="section-note">${number(items.length)} saved</span></div>
      <div class="ep-list">${items.map((episode) => episodeRow(episode)).join('')}</div>
    ` : `
      <div class="empty-state favorites-empty">
        ${heartIcon()}
        <h3>No favorites yet</h3>
        <p>Tap the heart on any episode card or row — or use the Favorite button on a watch page — to build your own collection.</p>
        ${otherCount ? `<p>You have ${number(otherCount)} favorite${otherCount === 1 ? '' : 's'} in other libraries — switch the company selector above to see them.</p>` : ''}
        <a class="btn btn-primary" href="#/years">Browse years</a>
      </div>
    `}`;

  bindEpisodeLinks($('#app'));
}

/* ------------------------------------------------------------------ */
/* Placeholder marker — search, settings and player follow below.     */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Search                                                             */
/* ------------------------------------------------------------------ */

function openSearch(prefill = '') {
  const modal = $('#search-modal');
  modal.hidden = false;
  S.search.open = true;
  const input = $('#search-input');
  input.value = prefill;
  S.search.index = 0;
  runSearch();
  setTimeout(() => input.focus(), 20);
}

function closeSearch() {
  const modal = $('#search-modal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  S.search.open = false;
}

function searchEpisodes(query) {
  const cleaned = query.trim().toLowerCase();
  if (!cleaned) return [];
  const terms = cleaned.split(/\s+/).filter(Boolean);
  const results = [];
  for (const episode of S.lib.episodes) {
    const title = `${episode.title} ${episode.show}`.toLowerCase();
    const haystack = `${episode.title} ${episode.show} ${episode.date} ${episode.description || ''}`.toLowerCase();
    if (!terms.every((term) => haystack.includes(term))) continue;
    let score = 0;
    if (episode.title.toLowerCase().includes(cleaned)) score -= 4;
    if (episode.show.toLowerCase().includes(cleaned)) score -= 2;
    if (episode.date.startsWith(cleaned)) score -= 3;
    if (title.startsWith(cleaned)) score -= 2;
    results.push({ episode, score });
  }
  results.sort((a, b) => a.score - b.score || b.episode.date.localeCompare(a.episode.date));
  return results.slice(0, 50).map((entry) => entry.episode);
}

function runSearch() {
  const query = $('#search-input').value;
  const container = $('#search-results');
  const count = $('#search-count');
  if (!query.trim()) {
    S.search.results = [];
    S.search.index = 0;
    container.innerHTML = `<div class="search-hint">
      Search ${number(S.lib.count)} ${esc(companyConfig().short)} recordings by show, date or event.
      <div style="margin-top:14px;display:flex;gap:7px;justify-content:center;flex-wrap:wrap">
        ${['Royal Rumble', 'WrestleMania', 'Raw 1999', 'Nitro'].map((term) => `<button class="chip-toggle" data-query="${escapeAttr(term)}">${esc(term)}</button>`).join('')}
      </div>
    </div>`;
    count.textContent = '';
    return;
  }
  const results = searchEpisodes(query);
  S.search.results = results;
  S.search.index = 0;
  count.textContent = `${results.length}${results.length === 50 ? '+' : ''} results`;
  if (!results.length) {
    container.innerHTML = `<div class="search-hint">No matches for “${esc(query)}” in ${esc(companyConfig().name)}.</div>`;
    return;
  }
  container.innerHTML = results.map((episode, index) => `
    <div class="search-result ${index === 0 ? 'selected' : ''}" data-id="${escapeAttr(episode.id)}" data-index="${index}">
      <div class="sr-thumb">${thumbImage(episode)}</div>
      <div class="sr-text">
        <div class="sr-title">${esc(displayTitle(episode))}</div>
        <div class="sr-meta">${esc(prettyShow(episode.show, episode.year))} · ${esc(fmtDate(episode.date))} · ${fmtDuration(episode.duration)}</div>
      </div>
      <span class="sr-year">${episode.year}</span>
      ${favoriteButton(episode.id, 'search-fav')}
    </div>`).join('');
}

function moveSearch(delta) {
  if (!S.search.results.length) return;
  S.search.index = (S.search.index + delta + S.search.results.length) % S.search.results.length;
  $$('#search-results .search-result').forEach((row, index) => {
    row.classList.toggle('selected', index === S.search.index);
    if (index === S.search.index) row.scrollIntoView({ block: 'nearest' });
  });
}

function chooseSearchResult(id) {
  closeSearch();
  const episode = S.lib.byId.get(id);
  if (!episode) return;
  openEpisode(id, yearQueue(episode.year));
}

function bindSearch() {
  $('#search-button').addEventListener('click', () => openSearch(''));
  $('#search-input').addEventListener('input', runSearch);
  $('#search-input').addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') { event.preventDefault(); moveSearch(1); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); moveSearch(-1); }
    else if (event.key === 'Enter') {
      event.preventDefault();
      const episode = S.search.results[S.search.index];
      if (episode) chooseSearchResult(episode.id);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeSearch();
    }
  });
  $('#search-modal').addEventListener('click', (event) => {
    if (event.target.id === 'search-modal') closeSearch();
    const suggestion = event.target.closest('[data-query]');
    if (suggestion) {
      $('#search-input').value = suggestion.dataset.query;
      runSearch();
      $('#search-input').focus();
      return;
    }
    const row = event.target.closest('.search-result');
    if (row) chooseSearchResult(row.dataset.id);
  });
}

/* ------------------------------------------------------------------ */
/* Settings                                                           */
/* ------------------------------------------------------------------ */

function bindSettings() {
  $('#settings-button').addEventListener('click', openSettings);
  $('#settings-close').addEventListener('click', closeSettings);
  $('#settings-modal').addEventListener('click', (event) => {
    if (event.target.id === 'settings-modal') closeSettings();
  });

  const toggles = {
    'setting-autoplay': 'autoplay',
    'setting-prefer-youtube': 'preferYoutube',
    'setting-extras': 'extras',
    'setting-hide-watched': 'hideWatched',
  };
  for (const [elementId, key] of Object.entries(toggles)) {
    $(`#${elementId}`).addEventListener('change', (event) => {
      const value = event.target.checked;
      S.state.settings[key] = value;
      postJson('/api/settings', { [key]: value }).catch(() => {});
    });
  }

  $('#setting-picture').addEventListener('change', (event) => {
    S.state.settings.pictureMode = event.target.value;
    S.state.settings.stretch = event.target.value === 'stretch';
    postJson('/api/settings', { pictureMode: event.target.value, stretch: event.target.value === 'stretch' }).catch(() => {});
    applyPictureMode();
    updatePictureButton();
  });
  $('#setting-skip').addEventListener('change', (event) => {
    const value = Number(event.target.value);
    S.state.settings.skipSeconds = value;
    postJson('/api/settings', { skipSeconds: value }).catch(() => {});
  });

  $('#refresh-button').addEventListener('click', refreshCatalogue);
  $('#open-data-button').addEventListener('click', async () => {
    try {
      await fetch('/api/open-data', { method: 'POST' });
      toast('Opened the data folder');
    } catch (error) {
      toast(error.message, true);
    }
  });
  $('#quit-app').addEventListener('click', async () => {
    if (!window.confirm('Quit Wrestling Chronology? Playback will stop and the local server will close.')) return;
    try { await fetch('/api/quit', { method: 'POST' }); } catch { /* ignore */ }
    document.body.innerHTML = '<div style="display:grid;place-items:center;height:100vh;color:#a2a0ad;font-family:Segoe UI,system-ui;text-align:center"><div><div style="font-family:Bahnschrift,sans-serif;font-size:28px;letter-spacing:.14em;color:#f4f1ec">WRESTLING CHRONOLOGY</div><p style="margin-top:12px">The local server has stopped. You can close this tab.</p></div></div>';
  });
}

function openSettings() {
  $('#setting-autoplay').checked = Boolean(S.state.settings.autoplay);
  $('#setting-prefer-youtube').checked = Boolean(S.state.settings.preferYoutube);
  $('#setting-extras').checked = Boolean(S.state.settings.extras);
  $('#setting-hide-watched').checked = Boolean(S.state.settings.hideWatched);
  $('#setting-picture').value = pictureMode();
  $('#setting-skip').value = String(skipSeconds());
  $('#settings-modal').hidden = false;
  S.settingsOpen = true;
}

function closeSettings() {
  $('#settings-modal').hidden = true;
  S.settingsOpen = false;
}

function skipSeconds() {
  const value = Number(S.state.settings.skipSeconds);
  return [5, 10, 15, 30].includes(value) ? value : 10;
}

function pictureMode() {
  const mode = S.state.settings.pictureMode;
  if (['fit', 'crop', 'stretch'].includes(mode)) return mode;
  return S.state.settings.stretch ? 'stretch' : 'fit';
}

function applyPictureMode() {
  const shell = $('#player-shell');
  if (!shell) return;
  shell.classList.remove('mode-fit', 'mode-crop', 'mode-stretch');
  shell.classList.add(`mode-${pictureMode()}`);
  updatePictureButton();
}

function updatePictureButton() {
  const button = $('#pc-picture');
  if (!button) return;
  const mode = pictureMode();
  button.title = `Picture mode: ${mode === 'fit' ? 'Fit' : mode === 'crop' ? 'Crop sides (4:3)' : 'Stretch'}`;
  button.classList.toggle('active', mode !== 'fit');
}

function cyclePictureMode() {
  const modes = ['fit', 'crop', 'stretch'];
  const current = modes.indexOf(pictureMode());
  const next = modes[(current + 1) % modes.length];
  S.state.settings.pictureMode = next;
  S.state.settings.stretch = next === 'stretch';
  applyPictureMode();
  postJson('/api/settings', { pictureMode: next, stretch: next === 'stretch' }).catch(() => {});
  toast(`Picture mode: ${next === 'fit' ? 'Fit' : next === 'crop' ? 'Crop sides (4:3)' : 'Stretch'}`);
}

function updateDownloadButton() {
  const button = $('#download-btn');
  if (!button || !P.ep || !P.source) return;
  const token = ++P.downloadToken;
  const origin = Number.isInteger(P.source._origin) ? P.source._origin : 0;
  button.disabled = true;
  button.textContent = 'Checking download…';
  button.title = 'Checking Archive.org availability…';
  P.downloadInfo = null;

  api(`/api/download-info/${encodeURIComponent(S.company)}/${encodeURIComponent(P.ep.id)}?source=${origin}`)
    .then((info) => {
      if (token !== P.downloadToken) return;
      P.downloadInfo = info;
      if (info.available) {
        button.disabled = false;
        button.textContent = info.kind === 'ytdlp'
          ? (String(info.format || '').includes('360p') ? 'Download (yt-dlp 360p)' : 'Download (yt-dlp)')
          : (info.size ? `Download · ${fmtBytes(info.size)}` : 'Download');
        button.title = info.kind === 'ytdlp'
          ? `Download this source with yt-dlp${String(info.format || '').includes('360p') ? ' (combined 360p MP4)' : ''}`
          : `Download ${info.filename}`;
      } else {
        button.disabled = false;
        button.textContent = 'Download unavailable';
        button.title = info.reason || 'Download unavailable';
      }
    })
    .catch((error) => {
      if (token !== P.downloadToken) return;
      P.downloadInfo = { available: false, reason: error.message };
      button.disabled = false;
      button.textContent = 'Download unavailable';
      button.title = error.message;
    });
}

async function refreshCatalogue() {
  const button = $('#refresh-button');
  const status = $('#refresh-status');
  button.disabled = true;
  status.hidden = false;
  status.className = 'refresh-status';
  status.textContent = 'Checking the upstream manifest…';
  try {
    const result = await api('/api/refresh', { method: 'POST' });
    const updated = result.updated || [];
    const errors = result.errors || [];
    status.className = `refresh-status ${errors.length ? 'err' : 'ok'}`;
    if (updated.length) {
      status.textContent = `Updated ${updated.map((entry) => entry.id.toUpperCase()).join(', ')}. Reloading the library…`;
      S.libs.clear();
      await loadLibrary(S.company);
      if (S.route.name !== 'watch') render();
      status.textContent = `Catalogue updated: ${updated.map((entry) => entry.id.toUpperCase()).join(', ')}.`;
      toast('Catalogue updated');
    } else if (errors.length) {
      status.textContent = `Update failed: ${errors.map((entry) => `${entry.id} (${entry.error})`).join('; ')}`;
    } else {
      status.textContent = 'Everything is already up to date.';
      toast('Catalogue is up to date');
    }
  } catch (error) {
    status.className = 'refresh-status err';
    status.textContent = `Could not refresh: ${error.message}`;
  } finally {
    button.disabled = false;
  }
}

/* ------------------------------------------------------------------ */
/* Player                                                             */
/* ------------------------------------------------------------------ */

const P = {
  token: 0,
  ep: null,
  sources: [],
  index: 0,
  source: null,
  key: '',
  shell: null,
  video: null,
  ytFrame: null,
  ytTime: 0,
  ytDuration: 0,
  ytPlaying: false,
  ytTimer: null,
  volumeTimer: null,
  parts: [],
  part: 0,
  lastSave: 0,
  ended: false,
  countdownTimer: null,
  candidate: null,
  queue: null,
  seeking: false,
  downloadToken: 0,
  downloadInfo: null,
  suppressAutoplay: false,
};

const ICONS = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.14v13.72a.5.5 0 0 0 .76.43l11.24-6.86a.5.5 0 0 0 0-.86L8.76 4.71A.5.5 0 0 0 8 5.14z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5.5v13a.5.5 0 0 0 .77.42l9.1-6.5a.5.5 0 0 0 0-.84l-9.1-6.5A.5.5 0 0 0 6 5.5zM17 5h2v14h-2z"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 5.5v13a.5.5 0 0 1-.77.42l-9.1-6.5a.5.5 0 0 1 0-.84l9.1-6.5A.5.5 0 0 1 18 5.5zM5 5h2v14H5z"/></svg>',
  volume: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zm-2.5-7v2.1a7 7 0 0 1 0 9.8V19a9 9 0 0 0 0-14z"/></svg>',
  mute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zm15.6 3 2.1-2.1-1.4-1.4-2.1 2.1-2.1-2.1-1.4 1.4 2.1 2.1-2.1 2.1 1.4 1.4 2.1-2.1 2.1 2.1 1.4-1.4z"/></svg>',
  fullscreen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v2.4H6.4V10H4V4Zm10 0h6v6h-2.4V6.4H14V4ZM4 14h2.4v3.6H10V20H4v-6Zm13.6 0H20v6h-6v-2.4h3.6V14Z"/></svg>',
  stretch: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v14H3z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7 9v6M17 9v6M7 12h10" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 6.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

function sourceKey(source) {
  if (!source) return '';
  return `${source.type}:${source.videoId || source.url || (source.urls && source.urls[0]) || source.title || ''}`;
}

function sourceTypeName(type) {
  return { archive: 'Internet Archive', youtube: 'YouTube', okru: 'OK.ru', dailymotion: 'Dailymotion' }[type] || type;
}

function sourceSub(source) {
  const parts = [sourceTypeName(source.type)];
  if (source.height) parts.push(`${source.height}p`);
  if (source.bytes) parts.push(fmtBytes(source.bytes));
  if (source.language) parts.push(String(source.language).toUpperCase());
  if (source.creator) parts.push(source.creator);
  return parts.filter(Boolean).join(' · ');
}

function originalUrl(source) {
  if (!source) return '#';
  if (source.type === 'youtube') return `https://www.youtube.com/watch?v=${source.videoId}`;
  if (source.type === 'okru') return `https://ok.ru/video/${source.videoId}`;
  if (source.type === 'dailymotion') return `https://www.dailymotion.com/video/${source.videoId}`;
  return source.url || (source.urls && source.urls[0]) || '#';
}

function rankSources(sources, episodeDuration = 0) {
  const preferYoutube = Boolean(S.state.settings.preferYoutube);
  const order = { archive: preferYoutube ? 1 : 0, youtube: preferYoutube ? 0 : 1, dailymotion: 2, okru: 3 };
  const isComplete = (source) => {
    const duration = Number(source.duration) || 0;
    return !duration || !episodeDuration || duration >= episodeDuration * 0.8;
  };
  return [...sources]
    .map((source, index) => ({ ...source, _origin: index }))
    .sort((a, b) => {
    const completeDiff = (isComplete(b) ? 1 : 0) - (isComplete(a) ? 1 : 0);
    if (completeDiff) return completeDiff;
    const typeDiff = (order[a.type] ?? 9) - (order[b.type] ?? 9);
    if (typeDiff) return typeDiff;
    const heightDiff = (Number(b.height) || 0) - (Number(a.height) || 0);
    if (heightDiff) return heightDiff;
    return (Number(b.bytes) || 0) - (Number(a.bytes) || 0);
  });
}

function getQueue(episode) {
  try {
    const saved = JSON.parse(sessionStorage.getItem('wc.queue') || 'null');
    if (saved && saved.company === S.company && Array.isArray(saved.ids) && saved.ids.includes(episode.id)) {
      return saved;
    }
  } catch { /* ignore */ }
  return yearQueue(episode.year);
}

async function renderWatch(id, token) {
  scrollTop();
  if (!id) return fatal('Missing episode id');

  $('#app').innerHTML = `<div class="watch-head"><a class="back-link" href="#/">← Back</a><span class="crumb">Loading…</span></div>
    <div class="player-shell"><div class="player-loading"><div><div class="spin"></div>Fetching episode…</div></div></div>`;

  let episode;
  try {
    episode = await api(`/api/episode/${encodeURIComponent(S.company)}/${encodeURIComponent(id)}`);
  } catch (error) {
    if (token !== renderToken) return;
    $('#app').innerHTML = `<div class="empty-state" style="margin-top:10vh"><h3>Episode unavailable</h3><p>${esc(error.message)}</p><a class="btn btn-outline" href="#/year/${S.lib.years[0].year}">Back to the library</a></div>`;
    return;
  }
  if (token !== renderToken) return;

  P.ep = episode;
  P.sources = rankSources(episode.sources || [], episode.duration);
  P.queue = getQueue(episode);
  P.index = 0;
  const entry = historyEntry(episode.id);
  const savedIndex = P.sources.findIndex((source) => sourceKey(source) === (entry && entry.source));
  if (savedIndex >= 0) P.index = savedIndex;
  const resume = entry && !entry.watched && entry.pos > 20
    ? { pos: entry.pos, part: entry.part || 0 }
    : null;
  P.resume = resume;
  P.ended = false;
  P.token += 1;

  const watched = Boolean(entry && entry.watched);
  const favorite = isFavorite(episode.id);
  const queueIndex = P.queue.ids.indexOf(episode.id);
  const queueNext = queueIndex >= 0 && queueIndex < P.queue.ids.length - 1 ? S.lib.byId.get(P.queue.ids[queueIndex + 1]) : null;

  $('#app').innerHTML = `
    <div class="watch-grid">
      <div class="watch-main">
        <div class="watch-head">
          <a class="back-link" href="#/year/${episode.year}">← Back to ${episode.year}</a>
          <span class="crumb">${esc(companyConfig().name)} / ${episode.year} / <strong>${esc(prettyShow(episode.show, episode.year))}</strong></span>
        </div>

        <div class="player-shell mode-${pictureMode()}" id="player-shell"></div>
        <div id="embed-note"></div>

        <div class="watch-title">
          <div class="kicker">
            <span class="show-tag">${esc(prettyShow(episode.show, episode.year))}</span>
            ${episode.show === 'PPV' ? '<span class="badge" style="color:var(--gold);border-color:rgba(216,181,106,.3)">Pay-per-view</span>' : ''}
            <span class="ep-sub">${esc(fmtDate(episode.date))}</span>
          </div>
          <h1>${esc(displayTitle(episode))}</h1>
          <div class="watch-meta">
            <span>${esc(fmtLongDate(episode.date))}</span>
            <span>${fmtDuration(episode.duration)}</span>
            <span>${number(episode.sources.length)} source${episode.sources.length === 1 ? '' : 's'}</span>
            <span>${esc(companyConfig().name)}</span>
          </div>
          ${episode.description ? `<div class="watch-desc">${esc(episode.description)}</div>` : ''}
        </div>

        <div class="watch-actions">
          <button class="btn ${favorite ? 'btn-primary' : 'btn-outline'} watch-fav" id="favorite-btn" data-favorite="${escapeAttr(episode.id)}">${heartIcon()}${favorite ? 'Favorited' : 'Favorite'}</button>
          <button class="btn ${watched ? 'btn-primary' : 'btn-outline'}" id="watched-btn">${watched ? `${ICONS.check} Watched` : 'Mark as watched'}</button>
          <button class="btn btn-ghost" id="prev-btn" ${queueIndex > 0 ? '' : 'disabled'}>Previous</button>
          <button class="btn btn-ghost" id="next-btn" ${queueNext ? '' : 'disabled'}>Next episode</button>
          <button class="btn btn-ghost" id="download-btn" disabled>Checking download…</button>
          <a class="btn btn-ghost" id="open-original" href="${escapeAttr(originalUrl(P.sources[P.index]))}" target="_blank" rel="noreferrer">Open original ↗</a>
          <button class="btn btn-ghost" id="surprise-btn">Surprise me</button>
        </div>

        <section class="source-section">
          <h3>Sources</h3>
          <div class="source-list" id="source-list">
            ${P.sources.map((source, index) => `<div class="source-card ${index === P.index ? 'active' : ''}" data-source="${index}">
              <span class="src-radio"></span>
              <div class="src-main">
                <div class="src-label">${esc(source.label || sourceTypeName(source.type))}</div>
                <div class="src-sub">${esc(sourceSub(source))}</div>
              </div>
              <a class="src-open" href="${escapeAttr(originalUrl(source))}" target="_blank" rel="noreferrer" data-open>Open ↗</a>
            </div>`).join('')}
          </div>
        </section>
      </div>

      <aside class="queue-panel">
        <div class="queue-head"><h3>Up next</h3><span>${P.queue.ids.length} in queue</span></div>
        <div class="queue-list" id="queue-list">${queueListHtml()}</div>
      </aside>
    </div>`;

  P.shell = $('#player-shell');
  bindWatchControls();
  mountSource(P.sources[P.index], resume);
  document.title = `${displayTitle(episode)} · ${companyConfig().short}`;
}

function queueListHtml() {
  if (!P.queue || !P.ep) return '<div class="queue-empty">Nothing queued.</div>';
  const index = P.queue.ids.indexOf(P.ep.id);
  const start = Math.max(0, index);
  const list = P.queue.ids.slice(start, start + 26).map((id) => S.lib.byId.get(id)).filter(Boolean);
  if (!list.length) return '<div class="queue-empty">Nothing else in this queue.</div>';
  return list.map((episode, offset) => {
    const current = offset === 0;
    return `<a class="queue-item ${current ? 'current' : ''}" href="#/watch/${encodeURIComponent(episode.id)}" data-queue-id="${escapeAttr(episode.id)}">
      <div class="queue-thumb">${thumbImage(episode)}<span class="qidx">${current ? 'NOW' : '▶'}</span></div>
      <div class="queue-text">
        <div class="q-show">${esc(prettyShow(episode.show, episode.year))}</div>
        <div class="q-title">${esc(displayTitle(episode))}</div>
        <div class="q-date">${esc(fmtDate(episode.date))}${current ? ' · Playing' : ''}</div>
      </div>
    </a>`;
  }).join('');
}

function bindWatchControls() {
  $('#source-list').addEventListener('click', (event) => {
    if (event.target.closest('[data-open]')) return;
    const card = event.target.closest('[data-source]');
    if (!card) return;
    const index = Number(card.dataset.source);
    if (index === P.index) return;
    const current = currentPosition();
    P.index = index;
    $$('#source-list .source-card').forEach((item, itemIndex) => item.classList.toggle('active', itemIndex === index));
    const open = $('#open-original');
    if (open) open.href = originalUrl(P.sources[index]);
    mountSource(P.sources[index], current);
  });

  $('#watched-btn').addEventListener('click', () => setWatched(!isWatched(P.ep)));
  $('#download-btn').addEventListener('click', () => {
    if (P.downloadInfo && P.downloadInfo.available) {
      toast(P.downloadInfo.kind === 'ytdlp' ? 'Starting yt-dlp…' : 'Starting download…');
      const anchor = document.createElement('a');
      anchor.href = P.downloadInfo.url;
      anchor.download = P.downloadInfo.filename || 'video.mp4';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } else if (P.downloadInfo && P.downloadInfo.reason) {
      toast(P.downloadInfo.reason, true);
    }
  });
  $('#next-btn').addEventListener('click', () => {
    const next = nextEpisode();
    if (next) advanceTo(next);
  });
  $('#prev-btn').addEventListener('click', () => {
    const previous = previousEpisode();
    if (previous) advanceTo(previous);
  });
  $('#surprise-btn').addEventListener('click', () => {
    const pool = S.lib.episodes.filter((episode) => episode.year === P.ep.year);
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    openEpisode(pick.id, yearQueue(pick.year, 'All'));
  });

  $('#queue-list').addEventListener('click', (event) => {
    const item = event.target.closest('[data-queue-id]');
    if (!item) return;
    event.preventDefault();
    openEpisode(item.dataset.queueId, P.queue);
  });
}

function currentPosition() {
  if (P.video) return { pos: P.video.currentTime || 0, part: P.part };
  if (P.ytFrame) return { pos: P.ytTime || 0, part: 0 };
  return null;
}

function destroyMedia() {
  if (P.ytTimer) { clearInterval(P.ytTimer); P.ytTimer = null; }
  if (P.volumeTimer) { clearTimeout(P.volumeTimer); P.volumeTimer = null; }
  if (P.video) {
    try { P.video.pause(); } catch { /* ignore */ }
    try { P.video.removeAttribute('src'); P.video.load(); } catch { /* ignore */ }
    P.video = null;
  }
  P.ytFrame = null;
  P.ytTime = 0;
  P.ytDuration = 0;
  P.ytPlaying = false;
  P.parts = [];
  P.part = 0;
}

function savedVolume() {
  const value = Number(S.state.settings.volume);
  return Number.isFinite(value) ? clamp(value, 0, 1) : 0.85;
}

function mountSource(source, resume) {
  destroyMedia();
  P.source = source;
  P.key = sourceKey(source);
  P.ended = false;
  P.candidate = null;
  removeOverlay();
  const shell = P.shell;
  if (!shell) return;
  if (!source) {
    showPlayerError('No playable source', 'This episode has no source attached in the catalogue.');
    return;
  }
  P.token += 1;
  shell.innerHTML = '';
  shell.classList.remove('mode-fit', 'mode-crop', 'mode-stretch');
  shell.classList.add(`mode-${pictureMode()}`);
  const note = $('#embed-note');
  if (note) note.innerHTML = '';
  const embed = $('#next-period');
  if (embed) embed.remove();

  if (source.type === 'archive') {
    mountArchive(shell, source, resume);
  } else if (source.type === 'youtube') {
    mountYoutube(shell, source, resume);
  } else if (source.type === 'okru' || source.type === 'dailymotion') {
    mountEmbed(shell, source);
  } else {
    showPlayerError('Unsupported source', `The catalogue lists an unknown source type (${source.type}).`);
  }
  updateWatchedButton();
  updatePictureButton();
  updateDownloadButton();
}

function showPlayerLoading(text = 'Loading stream…') {
  const shell = P.shell;
  if (!shell) return;
  const existing = $('#player-loading', shell);
  if (existing) return;
  const loading = document.createElement('div');
  loading.className = 'player-loading';
  loading.id = 'player-loading';
  loading.innerHTML = `<div><div class="spin"></div>${esc(text)}</div>`;
  shell.appendChild(loading);
}

function hidePlayerLoading() {
  const loading = $('#player-loading');
  if (loading) loading.remove();
}

function videoControlsHtml() {
  const volume = savedVolume();
  return `<div class="pc-controls" id="pc-controls">
    <div class="pc-seek">
      <div class="pc-buffer" id="pc-buffer"></div>
      <div class="pc-played" id="pc-played"></div>
      <input id="pc-seek" type="range" min="0" max="100" step="0.1" value="0" aria-label="Seek">
    </div>
    <div class="pc-row">
      <button class="pc-btn play" id="pc-play" title="Play / pause">${ICONS.play}</button>
      <div class="pc-time"><span id="pc-cur">0:00</span><span class="sep">/</span><span id="pc-dur">0:00</span></div>
      <span class="pc-label" id="pc-part"></span>
      <div class="pc-spacer"></div>
      <select class="pc-select" id="pc-speed" title="Playback speed">
        ${[0.5, 0.75, 1, 1.25, 1.5, 2].map((speed) => `<option value="${speed}" ${speed === 1 ? 'selected' : ''}>${speed}×</option>`).join('')}
      </select>
      <button class="pc-btn" id="pc-picture" title="Picture mode">${ICONS.stretch}</button>
      <button class="pc-btn" id="pc-mute" title="Mute">${ICONS.volume}</button>
      <input class="pc-volume" id="pc-volume" type="range" min="0" max="1" step="0.01" value="${volume}" aria-label="Volume">
      <button class="pc-btn" id="pc-next" title="Next episode">${ICONS.next}</button>
      <button class="pc-btn" id="pc-full" title="Fullscreen">${ICONS.fullscreen}</button>
    </div>
  </div>`;
}

function mountArchive(shell, source, resume) {
  const parts = Array.isArray(source.urls) && source.urls.length ? source.urls : [source.url];
  P.parts = parts.filter(Boolean);
  P.part = clamp((resume && resume.part) || 0, 0, Math.max(0, P.parts.length - 1));
  const startAt = resume && resume.pos ? resume.pos : 0;

  const video = document.createElement('video');
  video.id = 'wc-video';
  video.playsInline = true;
  video.preload = 'metadata';
  video.poster = P.ep && P.ep.thumb ? P.ep.thumb : '';
  video.volume = savedVolume();
  shell.appendChild(video);
  shell.insertAdjacentHTML('beforeend', videoControlsHtml());
  shell.insertAdjacentHTML('beforeend', `<button class="big-play" id="big-play" aria-label="Play">${ICONS.play}</button>`);
  showPlayerLoading(P.parts.length > 1 ? `Loading part ${P.part + 1} of ${P.parts.length}…` : 'Loading stream…');
  shell.classList.add('paused');
  P.video = video;
  P.lastSave = 0;
  P.suppressAutoplay = false;
  let autoplayPending = true;

  video.addEventListener('loadedmetadata', () => {
    const duration = $('#pc-dur');
    if (duration) duration.textContent = fmtClock(Number.isFinite(video.duration) ? video.duration : P.ep.duration);
    if (startAt > 0) {
      try { video.currentTime = clamp(startAt, 0, Math.max(0, (video.duration || 0) - 1)); } catch { /* ignore */ }
    }
    updatePartLabel();
  });

  video.addEventListener('canplay', () => {
    hidePlayerLoading();
    if (!autoplayPending || P.suppressAutoplay) return;
    autoplayPending = false;
    video.play().catch(() => {
      shell.classList.add('paused');
      shell.classList.add('show-controls');
    });
  });

  video.addEventListener('playing', () => {
    hidePlayerLoading();
    autoplayPending = false;
    if (P.ended) P.ended = false;
    shell.classList.remove('paused');
    shell.classList.remove('show-controls');
    updatePlayButton();
  });
  video.addEventListener('pause', () => {
    autoplayPending = false;
    shell.classList.add('paused');
    updatePlayButton();
    if (!P.ended && P.ep) saveProgress(false);
  });
  video.addEventListener('timeupdate', () => {
    updateTimeline();
    if (!P.seeking && Date.now() - P.lastSave > 5000) {
      P.lastSave = Date.now();
      saveProgress(false);
    }
  });
  video.addEventListener('progress', updateBuffer);
  video.addEventListener('ended', () => {
    if (P.part < P.parts.length - 1) {
      P.part += 1;
      video.src = P.parts[P.part];
      updatePartLabel();
      showPlayerLoading(`Loading part ${P.part + 1} of ${P.parts.length}…`);
      video.play().catch(() => {});
      return;
    }
    P.ended = true;
    saveProgress(true);
    updateWatchedButton();
    showNextOverlay();
  });
  video.addEventListener('error', () => {
    if (P.video !== video) return;
    hidePlayerLoading();
    showPlayerError('This stream could not be played', 'The file may have moved, be in a browser-unsupported format (such as some MKV files), or the archive node may be offline. Try another source below.');
  });

  bindVideoControls(video, shell);
  video.src = P.parts[P.part];
}

function bindVideoControls(video, shell) {
  const seek = $('#pc-seek');
  const playButton = $('#pc-play');
  const bigPlay = $('#big-play');
  const muteButton = $('#pc-mute');
  const volume = $('#pc-volume');
  const speed = $('#pc-speed');
  const picture = $('#pc-picture');
  const next = $('#pc-next');
  const full = $('#pc-full');

  playButton.addEventListener('click', () => {
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  });
  bigPlay.addEventListener('click', (event) => {
    event.stopPropagation();
    video.play().catch(() => {});
  });
  video.addEventListener('click', () => {
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  });
  video.addEventListener('dblclick', () => toggleFullscreen(shell));

  seek.addEventListener('pointerdown', () => { P.seeking = true; });
  seek.addEventListener('input', () => {
    const duration = Number(video.duration);
    if (Number.isFinite(duration) && duration > 0) {
      video.currentTime = (Number(seek.value) / 1000) * duration;
    }
  });
  const stopSeeking = () => { P.seeking = false; };
  seek.addEventListener('change', stopSeeking);
  seek.addEventListener('pointerup', stopSeeking);
  seek.addEventListener('blur', stopSeeking);

  muteButton.addEventListener('click', () => {
    video.muted = !video.muted;
    muteButton.innerHTML = video.muted ? ICONS.mute : ICONS.volume;
  });
  volume.addEventListener('input', () => {
    video.muted = false;
    video.volume = Number(volume.value);
    muteButton.innerHTML = ICONS.volume;
    clearTimeout(P.volumeTimer);
    P.volumeTimer = setTimeout(() => {
      S.state.settings.volume = Number(volume.value);
      postJson('/api/settings', { volume: Number(volume.value) }).catch(() => {});
    }, 500);
  });
  speed.addEventListener('change', () => { video.playbackRate = Number(speed.value); });
  picture.addEventListener('click', cyclePictureMode);
  next.addEventListener('click', () => {
    const candidate = nextEpisode();
    if (candidate) advanceTo(candidate);
  });
  full.addEventListener('click', () => toggleFullscreen(shell));

  // The seek slider always uses a 0..1000 range, scaled to the real duration.
  seek.min = 0;
  seek.max = 1000;
  seek.step = 1;
  seek.value = 0;
}

function updateTimeline() {
  const video = P.video;
  if (!video) return;
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  const seek = $('#pc-seek');
  if (seek && duration && !P.seeking) seek.value = (video.currentTime / duration) * 1000;
  const played = $('#pc-played');
  if (played && duration) played.style.width = `${(video.currentTime / duration) * 100}%`;
  const current = $('#pc-cur');
  if (current) current.textContent = fmtClock(video.currentTime);
  const total = $('#pc-dur');
  if (total && duration) total.textContent = fmtClock(duration);
}

function updatePlayButton() {
  const button = $('#pc-play');
  if (!button || !P.video) return;
  button.innerHTML = P.video.paused ? ICONS.play : ICONS.pause;
}

function updatePartLabel() {
  const label = $('#pc-part');
  if (!label) return;
  if (P.parts.length > 1) {
    label.textContent = `Part ${P.part + 1} / ${P.parts.length}`;
  } else {
    label.textContent = '';
  }
}

function updateBuffer() {
  if (!P.video) return;
  const duration = P.video.duration;
  if (!Number.isFinite(duration) || !duration) return;
  try {
    if (P.video.buffered.length) {
      const buffered = P.video.buffered.end(P.video.buffered.length - 1);
      const element = $('#pc-buffer');
      if (element) element.style.width = `${clamp((buffered / duration) * 100, 0, 100)}%`;
    }
  } catch { /* ignore */ }
}

function toggleFullscreen(shell) {
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else if (shell && shell.requestFullscreen) {
    shell.requestFullscreen().catch(() => {});
  }
}

function sendYoutubeCommand(func, args = []) {
  if (!P.ytFrame || !P.ytFrame.contentWindow) return;
  P.ytFrame.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
}

function handleYoutubeMessage(event) {
  if (!P.ytFrame || event.source !== P.ytFrame.contentWindow) return;
  let data = event.data;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { return; }
  }
  if (!data || typeof data !== 'object' || !data.event) return;

  if (data.event === 'onReady') {
    hidePlayerLoading();
    sendYoutubeCommand('setVolume', [Math.round(savedVolume() * 100)]);
    sendYoutubeCommand('playVideo');
    return;
  }

  if (data.event === 'onStateChange') {
    if (data.info === 1) {
      P.ytPlaying = true;
      P.ended = false;
      hidePlayerLoading();
    } else if (data.info === 2) {
      P.ytPlaying = false;
      if (!P.ended) saveProgress(false);
    } else if (data.info === 0) {
      P.ytPlaying = false;
      P.ended = true;
      saveProgress(true);
      updateWatchedButton();
      showNextOverlay();
    }
    return;
  }

  if (data.event === 'infoDelivery' && data.info) {
    if (typeof data.info.currentTime === 'number') P.ytTime = data.info.currentTime;
    if (typeof data.info.duration === 'number') P.ytDuration = data.info.duration;
    if (data.info.playerState === 1) {
      P.ytPlaying = true;
      hidePlayerLoading();
    }
    return;
  }

  if (data.event === 'onError') {
    hidePlayerLoading();
    showPlayerError('YouTube would not play this video', 'YouTube embeds are blocked on some networks — including parts of Russia and other regions. If you use a VPN, make sure this browser is routed through it. You can also open the video directly on YouTube.');
  }
}

function mountYoutube(shell, source, resume) {
  const start = resume && resume.pos ? Math.floor(resume.pos) : 0;
  P.part = 0;
  const iframe = document.createElement('iframe');
  iframe.id = 'yt-frame';
  iframe.title = 'YouTube player';
  // The referrer policy matters: YouTube rejects embeds without a referrer
  // with "Error 153". youtube.com (not nocookie) is the more compatible host.
  iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen';
  iframe.allowFullscreen = true;
  iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(source.videoId)}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1&start=${start}&origin=${encodeURIComponent(location.origin)}`;
  shell.appendChild(iframe);
  showPlayerLoading('Connecting to YouTube…');

  P.ytFrame = iframe;
  P.ytTime = start;
  P.ytDuration = source.duration || 0;
  P.ytPlaying = false;

  iframe.addEventListener('load', () => {
    // The player usually announces itself; hide the veil either way.
    setTimeout(() => {
      if (P.ytFrame === iframe) {
        hidePlayerLoading();
        sendYoutubeCommand('playVideo');
      }
    }, 1800);
  });
  setTimeout(() => {
    if (P.ytFrame === iframe) hidePlayerLoading();
  }, 5000);

  // Lightweight version of the iframe API handshake.
  setTimeout(() => {
    if (P.ytFrame === iframe && iframe.contentWindow) {
      iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 'wc-player' }), '*');
    }
  }, 700);

  if (P.ytTimer) clearInterval(P.ytTimer);
  P.ytTimer = setInterval(() => {
    if (P.ytFrame !== iframe || !P.ep || P.ended) return;
    if (P.ytPlaying && Date.now() - P.lastSave > 8000) {
      P.lastSave = Date.now();
      saveProgress(false);
    }
  }, 8000);
}

function mountEmbed(shell, source) {
  const isDailymotion = source.type === 'dailymotion';
  const ids = isDailymotion && Array.isArray(source.videoIds) && source.videoIds.length
    ? source.videoIds
    : [source.videoId];
  P.parts = ids;
  P.part = 0;
  const src = isDailymotion
    ? `https://geo.dailymotion.com/player.html?video=${encodeURIComponent(ids[0])}&autoplay=1`
    : `https://ok.ru/videoembed/${encodeURIComponent(ids[0])}?autoplay=1`;

  const iframe = document.createElement('iframe');
  iframe.src = src;
  iframe.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
  iframe.allowFullscreen = true;
  iframe.referrerPolicy = 'no-referrer-when-downgrade';
  iframe.addEventListener('load', hidePlayerLoading);
  shell.appendChild(iframe);
  showPlayerLoading('Loading embedded player…');
  setTimeout(() => {
    if (P.shell && P.shell.contains(iframe)) hidePlayerLoading();
  }, 5000);

  const note = $('#embed-note');
  if (note) {
    note.innerHTML = `<div class="embed-note">Embedded ${esc(sourceTypeName(source.type))} player. Playback controls live inside the frame, so this page cannot track exact progress.${ids.length > 1 ? ` This recording has ${ids.length} parts.` : ''}</div>`;
  }
}

function removeOverlay() {
  if (P.countdownTimer) { clearInterval(P.countdownTimer); P.countdownTimer = null; }
  const overlay = $('#next-overlay');
  if (overlay) overlay.remove();
}

function nextEpisode() {
  if (!P.queue || !P.ep) return null;
  const index = P.queue.ids.indexOf(P.ep.id);
  if (index >= 0 && index < P.queue.ids.length - 1) {
    const next = S.lib.byId.get(P.queue.ids[index + 1]);
    if (next) return next;
  }
  const futureYears = S.lib.years.filter((entry) => entry.year > P.ep.year);
  for (const year of futureYears) {
    const list = S.lib.episodes.filter((episode) => episode.year === year.year && (P.queue.show === 'All' || episode.show === P.queue.show));
    if (list.length) return list[0];
  }
  return null;
}

function previousEpisode() {
  if (!P.queue || !P.ep) return null;
  const index = P.queue.ids.indexOf(P.ep.id);
  if (index > 0) return S.lib.byId.get(P.queue.ids[index - 1]) || null;
  return null;
}

function advanceTo(episode) {
  const queue = P.queue && P.queue.ids.includes(episode.id) ? P.queue : yearQueue(episode.year, (P.queue && P.queue.show) || 'All');
  openEpisode(episode.id, queue);
}

function showNextOverlay() {
  removeOverlay();
  const shell = P.shell;
  if (!shell) return;
  const candidate = nextEpisode();
  P.candidate = candidate;
  const autoplay = Boolean(S.state.settings.autoplay);

  if (!candidate) {
    const overlay = document.createElement('div');
    overlay.className = 'next-overlay';
    overlay.id = 'next-overlay';
    overlay.innerHTML = `<div class="next-card">
      <span class="eyebrow">End of the queue</span>
      <h3>That's the last one.</h3>
      <div class="next-meta">You've reached the end of ${esc(String(P.ep.year))}${P.queue && P.queue.show !== 'All' ? ` for ${esc(prettyShow(P.queue.show, P.ep.year))}` : ''}.</div>
      <div class="next-actions">
        <a class="btn btn-primary" href="#/year/${P.ep.year}">Back to ${P.ep.year}</a>
        <a class="btn btn-outline" href="#/years">Browse years</a>
      </div>
    </div>`;
    shell.appendChild(overlay);
    return;
  }

  const overlay = document.createElement('div');
  overlay.className = 'next-overlay';
  overlay.id = 'next-overlay';
  overlay.innerHTML = `<div class="next-card">
    <span class="eyebrow">Up next${autoplay ? ' · autoplay' : ''}</span>
    <h3>${esc(displayTitle(candidate))}</h3>
    <div class="next-meta">${esc(prettyShow(candidate.show, candidate.year))} · ${esc(fmtLongDate(candidate.date))} · ${fmtDuration(candidate.duration)}</div>
    <div class="next-actions">
      <button class="btn btn-primary" id="next-play">Play now</button>
      <button class="btn btn-outline" id="next-cancel">${autoplay ? 'Cancel' : 'Stay here'}</button>
      ${autoplay ? '<span class="next-count">Starting in <strong id="next-seconds">7</strong>s</span>' : ''}
    </div>
  </div>`;
  shell.appendChild(overlay);

  $('#next-play').addEventListener('click', () => {
    removeOverlay();
    advanceTo(candidate);
  });
  $('#next-cancel').addEventListener('click', removeOverlay);

  if (autoplay) {
    let remaining = 7;
    const seconds = () => $('#next-seconds');
    P.countdownTimer = setInterval(() => {
      remaining -= 1;
      if (seconds()) seconds().textContent = String(Math.max(0, remaining));
      if (remaining <= 0) {
        removeOverlay();
        advanceTo(candidate);
      }
    }, 1000);
  }
}

function setWatched(watched) {
  if (!P.ep) return;
  const entry = S.state.history[P.ep.id] || {};
  entry.watched = Boolean(watched);
  entry.pos = 0;
  entry.duration = entry.duration || P.ep.duration;
  entry.playedAt = Date.now();
  entry.part = 0;
  entry.source = P.key;
  S.state.history[P.ep.id] = entry;
  postJson('/api/progress', {
    id: P.ep.id,
    pos: 0,
    duration: entry.duration,
    watched: Boolean(watched),
    part: 0,
    source: P.key,
  }).catch(() => {});
  updateWatchedButton();
  toast(watched ? 'Marked as watched' : 'Marked as unwatched');
}

function updateWatchedButton() {
  const button = $('#watched-btn');
  if (!button || !P.ep) return;
  const watched = isWatched(P.ep);
  button.innerHTML = watched ? `${ICONS.check} Watched` : 'Mark as watched';
  button.className = `btn ${watched ? 'btn-primary' : 'btn-outline'}`;
}

function saveProgress(watched, beacon = false) {
  if (!P.ep) return;
  let pos = 0;
  let duration = P.ep.duration || 0;
  let part = P.part;
  if (P.video) {
    pos = P.video.currentTime || 0;
    duration = Number.isFinite(P.video.duration) ? P.video.duration : duration;
  } else if (P.ytFrame) {
    pos = P.ytTime || 0;
    duration = P.ytDuration || duration;
    if (!watched && !pos) return;
  } else {
    if (!watched) return;
    pos = 0;
  }

  if (!watched && pos <= 0) return;

  const previous = S.state.history[P.ep.id] || {};
  const nextWatched = Boolean(watched || previous.watched);
  const entry = {
    ...previous,
    pos: nextWatched ? 0 : Math.max(0, pos),
    duration: duration || previous.duration || 0,
    watched: nextWatched,
    part,
    source: P.key || previous.source,
    playedAt: Date.now(),
  };
  S.state.history[P.ep.id] = entry;

  const body = JSON.stringify({
    id: P.ep.id,
    pos: entry.pos,
    duration: entry.duration,
    watched: entry.watched,
    part,
    source: entry.source,
  });
  if (beacon && navigator.sendBeacon) {
    navigator.sendBeacon('/api/progress', new Blob([body], { type: 'application/json' }));
  } else {
    fetch('/api/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: beacon,
    }).catch(() => {});
  }
}

function showPlayerError(title, message) {
  const shell = P.shell;
  if (!shell) return;
  const existing = $('#player-error');
  if (existing) existing.remove();
  const overlay = document.createElement('div');
  overlay.className = 'player-error';
  overlay.id = 'player-error';
  overlay.innerHTML = `<h3>${esc(title)}</h3><p>${esc(message)}</p>
    <div class="error-actions">
      <a class="btn btn-outline btn-sm" href="${escapeAttr(originalUrl(P.source))}" target="_blank" rel="noreferrer">Open original ↗</a>
      <button class="btn btn-primary btn-sm" id="error-next">${nextEpisode() ? 'Try next episode' : 'Next source'}</button>
    </div>`;
  shell.appendChild(overlay);
  const button = $('#error-next');
  button.addEventListener('click', () => {
    const next = nextEpisode();
    if (next) advanceTo(next);
    else {
      const index = P.sources.findIndex((source) => sourceKey(source) === P.key);
      const other = P.sources[index + 1];
      if (other) {
        P.index = P.sources.indexOf(other);
        mountSource(other, null);
        $$('#source-list .source-card').forEach((card, cardIndex) => card.classList.toggle('active', cardIndex === P.index));
      }
    }
  });
}

function teardownPlayer() {
  if (P.ep && !P.ended) {
    if (P.video || P.ytFrame) saveProgress(false);
    else if (P.source && (P.source.type === 'okru' || P.source.type === 'dailymotion')) {
      // Embedded players cannot report progress; keep the last known entry.
    }
  }
  removeOverlay();
  destroyMedia();
  P.ep = null;
  P.sources = [];
  P.source = null;
  P.key = '';
  P.queue = null;
  P.shell = null;
  P.ended = false;
  P.candidate = null;
  P.resume = null;
  P.seeking = false;
  P.ytFrame = null;
  P.ytTime = 0;
  P.ytDuration = 0;
  P.ytPlaying = false;
}

/* ------------------------------------------------------------------ */
/* Global bindings                                                    */
/* ------------------------------------------------------------------ */

function bindGlobal() {
  bindSearch();
  bindSettings();
  window.addEventListener('message', handleYoutubeMessage);

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-favorite]');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    toggleFavorite(button.dataset.favorite);
  }, true);

  window.addEventListener('beforeunload', () => {
    if (P.ep) saveProgress(false, true);
  });

  document.addEventListener('error', (event) => {
    const target = event.target;
    if (target && target.tagName === 'IMG') target.style.visibility = 'hidden';
  }, true);

  document.addEventListener('keydown', (event) => {
    const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes((event.target.tagName || '').toUpperCase());

    if (event.key === 'Escape') {
      if (S.search.open) { closeSearch(); return; }
      if (S.settingsOpen) { closeSettings(); return; }
      if ($('#next-overlay')) { removeOverlay(); return; }
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      openSearch('');
      return;
    }
    if (event.key === '/' && !typing && !S.search.open && !S.settingsOpen) {
      event.preventDefault();
      openSearch('');
      return;
    }
    if (typing || S.search.open || S.settingsOpen) return;

    if (S.route.name === 'watch' && P.video) {
      if (event.code === 'Space') {
        event.preventDefault();
        if (P.video.paused) P.video.play().catch(() => {});
        else P.video.pause();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        P.suppressAutoplay = true;
        P.video.currentTime = Math.max(0, P.video.currentTime - skipSeconds());
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        P.suppressAutoplay = true;
        P.video.currentTime = P.video.currentTime + skipSeconds();
      } else if (event.key.toLowerCase() === 'f') {
        event.preventDefault();
        toggleFullscreen(P.shell);
      } else if (event.key.toLowerCase() === 'm') {
        P.video.muted = !P.video.muted;
        const button = $('#pc-mute');
        if (button) button.innerHTML = P.video.muted ? ICONS.mute : ICONS.volume;
      } else if (event.key.toLowerCase() === 'n') {
        const next = nextEpisode();
        if (next) advanceTo(next);
      } else if (event.key.toLowerCase() === 'p') {
        const previous = previousEpisode();
        if (previous) advanceTo(previous);
      } else if (event.key.toLowerCase() === 's') {
        cyclePictureMode();
      }
    }
  });
}

document.addEventListener('DOMContentLoaded', boot);

