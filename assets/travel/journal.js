import {
  geoDistance,
  geoGraticule,
  geoMercator,
  geoOrthographic,
  geoPath,
} from './atlas-geo.mjs';
import { loadSurface } from './globe-surface.mjs';

/* ==========================================================================
   Geographic Metadata & Constants
   ========================================================================== */
const STOP_META = {
  denver: {
    code: 'DEN',
    coords: [-104.99, 39.74],
    country: 'United States',
    subtitle: 'CVPR 2026 · Colorado',
    shortName: 'Denver',
    isVietnam: false,
  },
  singapore: {
    code: 'SIN',
    coords: [103.82, 1.35],
    country: 'Singapore',
    subtitle: 'Chinatown & Sentosa',
    shortName: 'Singapore',
    isVietnam: false,
  },
  quynhon: {
    code: 'UIH',
    coords: [109.22, 13.77],
    country: 'Vietnam',
    subtitle: 'ICISE · VSSS 10',
    shortName: 'Quy Nhơn',
    isVietnam: true,
  },
  hanoi: {
    code: 'HAN',
    coords: [105.85, 21.03],
    country: 'Vietnam',
    subtitle: 'MaSSP Summer',
    shortName: 'Hà Nội',
    isVietnam: true,
  },
  saigon: {
    code: 'SGN',
    coords: [106.63, 10.82],
    country: 'Vietnam',
    subtitle: 'Vallet Ceremony',
    shortName: 'TP. HCM',
    isVietnam: true,
  },
};

const VIETNAM_CLUSTER = {
  id: 'vietnam',
  code: 'VNM',
  shortName: '3 cities',
  label: 'Vietnam (HAN · UIH · SGN) — Open regional map',
  coords: [107.5, 18.0],
  coverStopId: 'quynhon',
};

// Display order in itinerary card and chapters (newest to oldest)
const DISPLAY_ORDER = ['singapore', 'denver', 'saigon', 'quynhon', 'hanoi'];

// Chronological route sequence (oldest to newest) for ticker, flight arcs, and Auto-Tour
const ROUTE_ORDER = ['hanoi', 'quynhon', 'saigon', 'denver', 'singapore'];

// Domestic Vietnam corridors (chronological: HAN -> UIH -> SGN)
const VIETNAM_ARCS = [
  ['hanoi', 'quynhon'],
  ['quynhon', 'saigon'],
];

// Photos containing people/portraits for smart upper-center object-position framing
const PORTRAIT_FILES = new Set([
  'denver-poster',
  'denver-ramen',
  'denver-badge',
  'denver-sign',
  'denver-poster-side',
  'singapore-globe',
  'singapore-minions',
  'cathedral',
  'massp-close',
  'icise-steps',
  'science-stage',
  'vallet-stage',
]);

const travelRoot = document.querySelector('.travel-obs');
const ASSETS_ROOT = travelRoot?.dataset.assetsRoot || '/assets/travel/';
const PHOTOS_ROOT = travelRoot?.dataset.photosRoot || '/assets/travel/photos/';

const EARTH_RADIUS_KM = 6371;
const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ==========================================================================
   Application State
   ========================================================================== */
const state = {
  stopsById: new Map(),
  pinImages: new Map(),
  activeStopId: 'singapore',
  lastVietnamStopId: 'saigon',
  deckIndex: 0,
  deckBusy: false,

  // Chapters controls
  filterYear: 'all',
  galleryView: 'collage', // 'collage' | 'filmstrip'

  // Observatory / Globe state
  mapMode: 'globe', // 'globe' | 'vietnam'
  rotation: [-103.82, -1.35, 0], // [-lon, -lat, 0]
  globeZoom: 1,
  vietnamZoom: 1,
  vietnamPan: [0, 0],
  velocity: [0, 0],
  isDragging: false,
  hoveredPin: null,
  projectedPins: [],

  // Auto-Tour state
  autoTour: false,
  autoTourTimer: null,
  autoTourDeckTimer: null,
  tourFlight: null,
  traveler: null,
  arrivalRipple: null,

  // Animation & Rendering
  flyAnim: null,
  drawSurface: null,
  mapData: null,
  graticule: geoGraticule().step([20, 20])(),
  vnGraticule: geoGraticule().step([2, 2]).extent([[99, 6], [114, 25]])(),
  routeArcs: [],
  vietnamArcsGeo: [],
  rafId: null,

  // Lightbox state
  lightboxStopId: null,
  lightboxIndex: 0,
  lightboxTouchStartX: null,
};

/* ==========================================================================
   DOM References
   ========================================================================== */
const dom = {
  telemetryCities: document.getElementById('telemetry-cities'),
  telemetryCountries: document.getElementById('telemetry-countries'),
  telemetryFrames: document.getElementById('telemetry-frames'),
  telemetryKm: document.getElementById('telemetry-km'),
  routeTicker: document.getElementById('route-ticker'),

  itineraryList: document.getElementById('itinerary-list'),
  ticketCoords: document.getElementById('ticket-coords'),
  ticketDistance: document.getElementById('ticket-distance'),
  ticketJump: document.getElementById('ticket-jump'),

  observatoryStage: document.getElementById('observatory-stage'),
  globeViewport: document.getElementById('globe-viewport'),
  backdropCanvas: document.getElementById('globe-backdrop'),
  webglCanvas: document.getElementById('globe-webgl'),
  overlayCanvas: document.getElementById('globe-overlay'),
  pinTooltip: document.getElementById('pin-tooltip'),

  modeGlobeBtn: document.getElementById('mode-globe'),
  modeVietnamBtn: document.getElementById('mode-vietnam'),
  hudCode: document.getElementById('hud-code'),
  hudLiveCoords: document.getElementById('hud-live-coords'),
  btnHemisphere: document.getElementById('btn-hemisphere'),
  hemisphereLabel: document.getElementById('hemisphere-label'),
  btnAutoTour: document.getElementById('btn-autotour'),
  autoTourIcon: document.getElementById('autotour-icon'),
  autoTourLabel: document.getElementById('autotour-label'),
  btnZoomOut: document.getElementById('btn-zoom-out'),
  btnZoomReset: document.getElementById('btn-zoom-reset'),
  btnZoomIn: document.getElementById('btn-zoom-in'),
  obsHint: document.getElementById('obs-hint'),

  deckCode: document.getElementById('deck-code'),
  deckCity: document.getElementById('deck-city'),
  deckSubtitle: document.getElementById('deck-subtitle'),
  deckCounter: document.getElementById('deck-counter'),
  deckZoomBtn: document.getElementById('deck-zoom-btn'),
  deckStage: document.getElementById('deck-stage'),
  deckPrevBtn: document.getElementById('deck-prev-btn'),
  deckNextBtn: document.getElementById('deck-next-btn'),
  deckFilmstrip: document.getElementById('deck-filmstrip'),

  filterPills: Array.from(document.querySelectorAll('.filter-pill')),
  viewBtns: Array.from(document.querySelectorAll('.view-toggle__btn')),
  countAll: document.getElementById('count-all'),
  count2026: document.getElementById('count-2026'),
  count2023: document.getElementById('count-2023'),
  chaptersList: document.getElementById('chapters-list'),
  backToGlobe: document.getElementById('back-to-globe'),

  lightbox: document.getElementById('lightbox'),
  lbCode: document.getElementById('lb-code'),
  lbCity: document.getElementById('lb-city'),
  lbCounter: document.getElementById('lb-counter'),
  lbClose: document.getElementById('lb-close'),
  lbStage: document.getElementById('lb-stage'),
  lbImg: document.getElementById('lb-img'),
  lbPrev: document.getElementById('lb-prev'),
  lbNext: document.getElementById('lb-next'),
  lbCaption: document.getElementById('lb-caption'),
  lbDate: document.getElementById('lb-date'),
  lbStrip: document.getElementById('lb-strip'),
};

const backdropCtx = dom.backdropCanvas.getContext('2d');
const overlayCtx = dom.overlayCanvas.getContext('2d');

/* ==========================================================================
   Utilities & Geodesic Helpers
   ========================================================================== */
function pad2(n) {
  return String(n).padStart(2, '0');
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function normalizeLonDelta(fromLon, toLon) {
  return ((toLon - fromLon + 540) % 360) - 180;
}

function photoUrl(file, small = false) {
  return `${PHOTOS_ROOT}${file}${small ? '-sm' : ''}.webp`;
}

function isPortrait(file) {
  return PORTRAIT_FILES.has(file);
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatCoords([lon, lat]) {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}°${ns} · ${Math.abs(lon).toFixed(2)}°${ew}`;
}

function distanceKm(a, b) {
  return Math.round(geoDistance(a, b) * EARTH_RADIUS_KM);
}

function computeTotalRouteKm() {
  let total = 0;
  for (let i = 0; i < ROUTE_ORDER.length - 1; i++) {
    const a = STOP_META[ROUTE_ORDER[i]].coords;
    const b = STOP_META[ROUTE_ORDER[i + 1]].coords;
    total += geoDistance(a, b) * EARTH_RADIUS_KM;
  }
  return Math.round(total / 100) * 100;
}

/**
 * Exact spherical linear interpolation along the great-circle arc.
 */
function slerpGreatCircle(a, b, segments = 68) {
  const lon1 = a[0] * DEG;
  const lat1 = a[1] * DEG;
  const lon2 = b[0] * DEG;
  const lat2 = b[1] * DEG;

  const x1 = Math.cos(lat1) * Math.cos(lon1);
  const y1 = Math.cos(lat1) * Math.sin(lon1);
  const z1 = Math.sin(lat1);

  const x2 = Math.cos(lat2) * Math.cos(lon2);
  const y2 = Math.cos(lat2) * Math.sin(lon2);
  const z2 = Math.sin(lat2);

  const dot = clamp(x1 * x2 + y1 * y2 + z1 * z2, -1, 1);
  const omega = Math.acos(dot);
  if (omega < 1e-6) return [{ coords: a, t: 0, alt: 1 }, { coords: b, t: 1, alt: 1 }];

  // Perpendicular unit vector for subtle lateral airline bow so arcs curve cleanly even from directly overhead
  let nx = y1 * z2 - z1 * y2;
  let ny = z1 * x2 - x1 * z2;
  let nz = x1 * y2 - y1 * x2;
  const nLen = Math.hypot(nx, ny, nz) || 1;
  nx /= nLen;
  ny /= nLen;
  nz /= nLen;

  const sinO = Math.sin(omega);
  // Generous graceful lateral airline curve so paths sweep organically from every viewing angle
  const lateralBend = clamp(0.14 + omega * 0.14, 0.16, 0.34);
  const peakAlt = clamp(0.05 + omega * 0.045, 0.055, 0.13);

  const samples = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const s1 = Math.sin((1 - t) * omega) / sinO;
    const s2 = Math.sin(t * omega) / sinO;
    const bow = Math.sin(Math.PI * t) * lateralBend;
    let x = s1 * x1 + s2 * x2 + nx * bow;
    let y = s1 * y1 + s2 * y2 + ny * bow;
    let z = s1 * z1 + s2 * z2 + nz * bow;
    const len = Math.hypot(x, y, z) || 1;
    x /= len;
    y /= len;
    z /= len;

    const lat = Math.atan2(z, Math.hypot(x, y)) * RAD;
    const lon = Math.atan2(y, x) * RAD;
    const alt = 1 + peakAlt * Math.sin(Math.PI * t);
    samples.push({ coords: [lon, lat], t, alt });
  }
  return samples;
}

/**
 * Exact 3D orthographic projection matching d3.geoOrthographic().rotate(state.rotation)
 * with real radial altitude (alt = 1 on surface, alt > 1 soaring above Earth).
 */
function project3D([lon, lat], alt, cx, cy, r) {
  const l = lon * DEG;
  const p = lat * DEG;
  const l0 = state.rotation[0] * DEG;
  const p0 = state.rotation[1] * DEG;
  const dl = l + l0;
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  const x3 = cp * Math.sin(dl);
  const yPre = sp;
  const zPre = cp * Math.cos(dl);
  const y3 = yPre * Math.cos(p0) + zPre * Math.sin(p0);
  const z3 = -yPre * Math.sin(p0) + zPre * Math.cos(p0);
  const x = cx + r * alt * x3;
  const y = cy - r * alt * y3;
  // Cleanly clip at the visible front hemisphere so long trans-Pacific arcs disappear smoothly over the horizon
  const visible = z3 >= 0;
  return { x, y, z: z3, visible };
}

/**
 * Stroke a list of { coords, alt } samples in 3D space, cleanly splitting across occluded segments.
 */
function trace3DPath(ctx, samples, cx, cy, r, { useAltitude = true } = {}) {
  ctx.beginPath();
  let penDown = false;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const p = project3D(s.coords, useAltitude ? s.alt : 1, cx, cy, r);
    const vis = useAltitude ? p.visible : p.z >= 0;
    if (vis) {
      if (!penDown) {
        ctx.moveTo(p.x, p.y);
        penDown = true;
      } else {
        ctx.lineTo(p.x, p.y);
      }
    } else {
      penDown = false;
    }
  }
}

function buildArcs() {
  state.routeArcs = [];
  for (let i = 0; i < ROUTE_ORDER.length - 1; i++) {
    const fromId = ROUTE_ORDER[i];
    const toId = ROUTE_ORDER[i + 1];
    const samples = slerpGreatCircle(STOP_META[fromId].coords, STOP_META[toId].coords, 84);
    state.routeArcs.push({
      fromId,
      toId,
      samples,
    });
  }

  state.vietnamArcsGeo = VIETNAM_ARCS.map(([fromId, toId]) => ({
    fromId,
    toId,
  }));
}

function isPointVisible(coords) {
  const center = [-state.rotation[0], -state.rotation[1]];
  return geoDistance(coords, center) < Math.PI / 2 - 0.02;
}

function preloadPinThumbnails() {
  for (const [id, stop] of state.stopsById.entries()) {
    const coverPhoto = stop.photos[0];
    if (!coverPhoto) continue;
    const img = new Image();
    img.decoding = 'async';
    img.src = photoUrl(coverPhoto.file, true);
    state.pinImages.set(id, {
      img,
      portrait: isPortrait(coverPhoto.file),
    });
  }
}

/* ==========================================================================
   Initialization
   ========================================================================== */
async function init() {
  if (!travelRoot) return;
  try {
    const dataEl = document.getElementById('travel-journal-data');
    if (!dataEl) throw new Error('Embedded travel journal data missing');
    const journal = JSON.parse(dataEl.textContent);

    const mapRes = await fetch(`${ASSETS_ROOT}atlas-map.json`);
    if (!mapRes.ok) throw new Error(`Map fetch failed: ${mapRes.status}`);
    const mapData = await mapRes.json();
    state.mapData = mapData;

    for (const rawStop of journal) {
      const meta = STOP_META[rawStop.id];
      if (!meta) continue;

      // Keep designated cover photo first so hero bento slot, deck, and globe pin open on it
      const photos = [...rawStop.photos];
      if (rawStop.cover) {
        const idx = photos.findIndex((p) => p.file === rawStop.cover);
        if (idx > 0) {
          const [coverPhoto] = photos.splice(idx, 1);
          photos.unshift(coverPhoto);
        }
      }

      state.stopsById.set(rawStop.id, {
        ...rawStop,
        ...meta,
        photos,
      });
    }

    buildArcs();
    preloadPinThumbnails();
    renderMastheadAndItinerary();
    renderChapters();
    setupControls();
    setupGlobeInteractions();
    setupLightbox();

    // Load real WebGL NASA Blue Marble globe surface
    loadSurface(dom.webglCanvas, `${ASSETS_ROOT}blue-marble.webp`, () => {})
      .then((drawer) => {
        state.drawSurface = drawer;
      })
      .catch(() => {
        state.drawSurface = null;
      });

    // Activate initial stop (most recent: Singapore)
    selectStop('singapore', { animateGlobe: false, dealDeck: false });

    // Start smooth 60fps animation loop
    startRenderLoop();
  } catch (err) {
    console.error('Failed to initialize Daylight Observatory:', err);
  }
}

/* ==========================================================================
   Masthead Telemetry, Route Ticker, & Boarding-Pass Itinerary
   ========================================================================== */
function renderMastheadAndItinerary() {
  const stops = DISPLAY_ORDER.map((id) => state.stopsById.get(id)).filter(Boolean);
  const countries = new Set(stops.map((s) => s.country));
  const totalFrames = stops.reduce((sum, s) => sum + s.photos.length, 0);
  const totalKm = computeTotalRouteKm();

  dom.telemetryCities.textContent = `${pad2(stops.length)} CITIES`;
  dom.telemetryCountries.textContent = `${pad2(countries.size)} COUNTRIES`;
  dom.telemetryFrames.textContent = `${totalFrames} FRAMES`;
  dom.telemetryKm.textContent = `${totalKm.toLocaleString()} KM`;

  // Update chapter year filter counts
  const count2026 = stops.filter((s) => s.year === 2026).length;
  const count2023 = stops.filter((s) => s.year === 2023).length;
  dom.countAll.textContent = String(stops.length);
  dom.count2026.textContent = String(count2026);
  dom.count2023.textContent = String(count2023);

  // Chronological route ticker: SGN → UIH → HAN → SIN → DEN
  dom.routeTicker.innerHTML = ROUTE_ORDER.map((id, idx) => {
    const stop = state.stopsById.get(id);
    if (!stop) return '';
    const arrow =
      idx < ROUTE_ORDER.length - 1
        ? '<span class="route-ticker__arrow" aria-hidden="true">→</span>'
        : '';
    return `
      <span class="route-ticker__item" role="listitem">
        <button type="button" class="route-ticker__btn" data-stop-id="${stop.id}" title="Fly to ${escapeHtml(stop.place)}">
          ${stop.code}
        </button>
        ${arrow}
      </span>
    `;
  }).join('');

  dom.routeTicker.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-stop-id]');
    if (!btn) return;
    stopAutoTour();
    selectStop(btn.dataset.stopId, { animateGlobe: true, dealDeck: true });
  });

  // Left Boarding-Pass Flight Itinerary
  dom.itineraryList.innerHTML = DISPLAY_ORDER.map((id) => {
    const stop = state.stopsById.get(id);
    if (!stop) return '';
    return `
      <li class="itinerary-item" role="option" aria-selected="false" data-stop-option="${stop.id}">
        <button type="button" class="itinerary-btn" data-stop-id="${stop.id}">
          <span class="itinerary-node" aria-hidden="true">
            <span class="itinerary-node__dot"></span>
          </span>
          <span class="itinerary-body">
            <span class="itinerary-row">
              <span class="itinerary-code">${stop.code}</span>
              <span class="itinerary-year">${stop.year}</span>
            </span>
            <span class="itinerary-city">${escapeHtml(stop.place)}</span>
            <span class="itinerary-meta">
              <span>${escapeHtml(stop.dates)}</span>
              <span>${stop.photos.length} photos</span>
            </span>
          </span>
        </button>
      </li>
    `;
  }).join('');

  dom.itineraryList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-stop-id]');
    if (!btn) return;
    stopAutoTour();
    selectStop(btn.dataset.stopId, { animateGlobe: true, dealDeck: true });
  });
}

/* ==========================================================================
   Active Stop Synchronization
   ========================================================================== */
function selectStop(stopId, { animateGlobe = true, dealDeck = true, keepMode = false } = {}) {
  const stop = state.stopsById.get(stopId);
  if (!stop) return;

  const stopChanged = state.activeStopId !== stopId;
  state.activeStopId = stopId;
  if (stop.isVietnam) state.lastVietnamStopId = stopId;

  // Sync Route Ticker
  dom.routeTicker.querySelectorAll('.route-ticker__btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.stopId === stopId);
  });

  // Sync Boarding-Pass Flight Log
  dom.itineraryList.querySelectorAll('.itinerary-item').forEach((item) => {
    const isActive = item.dataset.stopOption === stopId;
    item.setAttribute('aria-selected', String(isActive));
    const btn = item.querySelector('.itinerary-btn');
    if (btn) btn.classList.toggle('is-active', isActive);
  });

  // Sync Ticket Telemetry Footer
  dom.ticketCoords.textContent = formatCoords(stop.coords);
  const km = stopId === 'saigon' ? 0 : distanceKm(STOP_META.saigon.coords, stop.coords);
  dom.ticketDistance.textContent = km === 0 ? 'Origin hub' : `${km.toLocaleString()} km`;
  dom.ticketJump.href = `#chapter-${stop.id}`;

  // Sync Center Observatory Badge
  dom.hudCode.textContent = stop.code;
  dom.hudLiveCoords.textContent = formatCoords(stop.coords);

  // Sync Active Chapter Card highlight
  dom.chaptersList.querySelectorAll('.chapter-card').forEach((ch) => {
    ch.classList.toggle('is-active', ch.dataset.chapterId === stopId);
  });

  // Auto-exit Vietnam view when selecting Denver or Singapore
  if (!keepMode && !stop.isVietnam && state.mapMode === 'vietnam') {
    setMapMode('globe', { skipFly: true });
  }

  // Fly globe smoothly to destination
  if (state.mapMode === 'globe') {
    if (animateGlobe) {
      const autoZoom = state.autoTour
        ? (stop.isVietnam ? 1.85 : stopId === 'singapore' ? 1.4 : 1.12)
        : (state.globeZoom < 1 ? 1 : state.globeZoom);
      flyToCoords(stop.coords, autoZoom, { forceAnimate: true });
    } else {
      state.rotation = [-stop.coords[0], -stop.coords[1], 0];
      updateHemisphereLabel();
    }
  }

  // Re-deal stacked photo deck + mini filmstrip
  if (stopChanged || !dom.deckStage.children.length) {
    state.deckIndex = 0;
    renderDeck({ dealAnimation: dealDeck });
  }
}

/* ==========================================================================
   Tactile Stacked Photo Deck + Mini Clickable Filmstrip
   ========================================================================== */
function renderDeck({ dealAnimation = false } = {}) {
  const stop = state.stopsById.get(state.activeStopId);
  if (!stop) return;

  dom.deckCode.textContent = stop.code;
  dom.deckCity.textContent = stop.place;
  dom.deckSubtitle.textContent = stop.subtitle;
  dom.deckCounter.textContent = `${pad2(state.deckIndex + 1)} / ${pad2(stop.photos.length)}`;

  const count = stop.photos.length;
  const visibleLayers = Math.min(4, count);

  if (dealAnimation && !prefersReducedMotion) {
    dom.deckStage.classList.add('is-dealing');
  }

  dom.deckStage.innerHTML = '';
  for (let depth = visibleLayers - 1; depth >= 0; depth--) {
    const photoIdx = (state.deckIndex + depth) % count;
    const photo = stop.photos[photoIdx];
    dom.deckStage.appendChild(createDeckPrint(stop, photo, photoIdx, depth));
  }

  // Render Mini Clickable Filmstrip Row
  dom.deckFilmstrip.innerHTML = stop.photos
    .map(
      (photo, idx) => `
      <button
        type="button"
        class="mini-thumb ${idx === state.deckIndex ? 'is-active' : ''}"
        role="tab"
        aria-selected="${idx === state.deckIndex}"
        aria-label="Jump to frame ${idx + 1}: ${escapeHtml(photo.caption)}"
        data-strip-index="${idx}"
      >
        <img
          src="${photoUrl(photo.file, true)}"
          alt=""
          class="${isPortrait(photo.file) ? 'is-portrait' : ''}"
          loading="lazy"
          decoding="async"
        >
      </button>
    `
    )
    .join('');

  if (dealAnimation && !prefersReducedMotion) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        dom.deckStage.classList.remove('is-dealing');
      });
    });
  }
}

function createDeckPrint(stop, photo, photoIdx, depth) {
  const card = document.createElement('article');
  card.className = 'deck-print';
  card.dataset.depth = String(depth);
  card.dataset.photoIndex = String(photoIdx);

  const imgSrc = photoUrl(photo.file, depth > 0);
  const imgSrcSet =
    depth === 0
      ? `${photoUrl(photo.file, true)} 420w, ${photoUrl(photo.file, false)} 1440w`
      : '';
  const portraitClass = isPortrait(photo.file) ? 'is-portrait' : '';

  card.innerHTML = `
    <div class="deck-print__media">
      <img
        src="${imgSrc}"
        ${imgSrcSet ? `srcset="${imgSrcSet}" sizes="(max-width: 720px) 88vw, 320px"` : ''}
        alt="${escapeHtml(photo.alt)}"
        class="${portraitClass}"
        loading="${depth === 0 ? 'eager' : 'lazy'}"
        decoding="async"
      >
      <span class="deck-print__stamp">#${pad2(photoIdx + 1)}</span>
      ${
        depth === 0
          ? `<button type="button" class="deck-print__expand" aria-label="View full-screen photograph" title="View full screen">↗</button>`
          : ''
      }
    </div>
    <div class="deck-print__body">
      <p class="deck-print__caption">${escapeHtml(photo.caption)}</p>
      <div class="deck-print__meta">
        <span class="deck-print__date">${escapeHtml(photo.date)}</span>
        ${depth === 0 ? '<span class="deck-print__hint">Tap or swipe ↻</span>' : ''}
      </div>
    </div>
  `;

  if (depth === 0) {
    attachTopPrintPhysics(card, stop.id, photoIdx);
  }

  return card;
}

function attachTopPrintPhysics(card, stopId, photoIdx) {
  const expandBtn = card.querySelector('.deck-print__expand');
  if (expandBtn) {
    expandBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    expandBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openLightbox(stopId, photoIdx);
    });
  }

  let startX = 0;
  let startY = 0;
  let dx = 0;
  let dy = 0;
  let pointerId = null;
  let moved = false;

  card.addEventListener('pointerdown', (e) => {
    if (state.deckBusy || e.button !== 0) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    dx = 0;
    dy = 0;
    moved = false;
    card.setPointerCapture(e.pointerId);
    card.classList.add('is-dragging');
  });

  card.addEventListener('pointermove', (e) => {
    if (pointerId !== e.pointerId) return;
    dx = e.clientX - startX;
    dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > 7) moved = true;
    if (!moved) return;

    const tilt = clamp(dx * 0.065, -17, 17);
    const liftY = clamp(dy * 0.18, -22, 22);
    card.style.transform = `translate3d(${dx}px, ${liftY}px, 0) rotate(${tilt}deg)`;
  });

  const release = (e) => {
    if (pointerId !== e.pointerId) return;
    pointerId = null;
    card.classList.remove('is-dragging');
    card.style.transform = '';

    if (!moved) {
      cycleDeck(1);
      return;
    }

    if (dx > 64) {
      cycleDeck(1);
    } else if (dx < -64) {
      cycleDeck(-1);
    }
  };

  card.addEventListener('pointerup', release);
  card.addEventListener('pointercancel', release);
}

function cycleDeck(direction = 1) {
  const stop = state.stopsById.get(state.activeStopId);
  if (!stop || stop.photos.length <= 1 || state.deckBusy) return;

  const topCard = dom.deckStage.querySelector('.deck-print[data-depth="0"]');
  const nextIdx = (state.deckIndex + direction + stop.photos.length) % stop.photos.length;

  if (!topCard || prefersReducedMotion) {
    state.deckIndex = nextIdx;
    renderDeck({ dealAnimation: false });
    return;
  }

  state.deckBusy = true;

  // Promote deeper prints smoothly while top print throws off
  dom.deckStage.querySelectorAll('.deck-print').forEach((el) => {
    const d = Number(el.dataset.depth);
    if (d > 0) el.dataset.depth = String(d - 1);
  });

  topCard.classList.add(direction >= 0 ? 'is-throwing-next' : 'is-throwing-prev');

  window.setTimeout(() => {
    state.deckIndex = nextIdx;
    state.deckBusy = false;
    renderDeck({ dealAnimation: false });
  }, 295);
}

/* ==========================================================================
   Editorial Chapters Below (Passport Banners + Bento Grid / Filmstrip Toggle)
   ========================================================================== */
function renderChapters() {
  dom.chaptersList.innerHTML = DISPLAY_ORDER.map((id) => {
    const stop = state.stopsById.get(id);
    if (!stop) return '';

    const tilesHtml = stop.photos
      .map((photo, idx) => {
        const tapeKind = idx % 3 === 0 ? 'tape-linen' : (idx % 3 === 1 ? 'tape-terra' : 'pin-dot');
        return `
          <figure class="photo-tile photo-tile--${tapeKind}" style="--tile-idx: ${idx};">
            <button
              type="button"
              class="photo-tile__btn"
              data-open-lightbox="${stop.id}"
              data-photo-index="${idx}"
              aria-label="Open photo ${idx + 1} of ${stop.photos.length}: ${escapeHtml(photo.caption)}"
            >
              <div class="photo-tile__frame">
                <img
                  class="photo-tile__img"
                  src="${photoUrl(photo.file, false)}"
                  srcset="${photoUrl(photo.file, true)} 480w, ${photoUrl(photo.file, false)} 1440w"
                  sizes="(max-width: 720px) 92vw, (max-width: 1180px) 52vw, 760px"
                  alt="${escapeHtml(photo.alt)}"
                  loading="lazy"
                  decoding="async"
                >
              </div>
              <figcaption class="photo-tile__overlay">
                <span class="photo-tile__index">#${pad2(idx + 1)}</span>
                <span class="photo-tile__caption">${escapeHtml(photo.caption)}</span>
                <span class="photo-tile__date">${escapeHtml(photo.date)}</span>
              </figcaption>
            </button>
          </figure>
        `;
      })
      .join('');

    return `
      <article class="chapter-card" id="chapter-${stop.id}" data-chapter-id="${stop.id}" data-year="${stop.year}">
        <header class="chapter-header">
          <div class="passport-stamp" aria-hidden="true">
            <span class="passport-stamp__code">${stop.code}</span>
            <span class="passport-stamp__year">${stop.year}</span>
          </div>

          <div class="chapter-info">
            <div class="chapter-meta">
              <span class="chapter-meta__place">${escapeHtml(stop.place)}</span>
              <span class="chapter-meta__sep" aria-hidden="true">·</span>
              <span>${escapeHtml(stop.dates)}, ${stop.year}</span>
              <span class="chapter-meta__sep" aria-hidden="true">·</span>
              <span>${formatCoords(stop.coords)}</span>
            </div>
            <h3 class="chapter-title">${escapeHtml(stop.title)}</h3>
            <p class="chapter-note">${escapeHtml(stop.note)}</p>
          </div>

          <div class="chapter-actions">
            <button type="button" class="locate-btn" data-locate-stop="${stop.id}">
              <span>Locate on globe</span>
              <span aria-hidden="true">↗</span>
            </button>
            <div class="chapter-strip-nav">
              <span class="chapter-frame-count">${pad2(stop.photos.length)} FRAMES</span>
              <button type="button" class="strip-arrow" data-strip-scroll="-1" data-strip-target="${stop.id}" aria-label="Scroll ${escapeHtml(stop.place)} filmstrip left">‹</button>
              <button type="button" class="strip-arrow" data-strip-scroll="1" data-strip-target="${stop.id}" aria-label="Scroll ${escapeHtml(stop.place)} filmstrip right">›</button>
            </div>
          </div>
        </header>

        <div class="chapter-gallery" id="gallery-${stop.id}" data-stop="${stop.id}" data-count="${stop.photos.length}">
          ${tilesHtml}
        </div>
      </article>
    `;
  }).join('');

  dom.chaptersList.addEventListener('click', (e) => {
    const lbBtn = e.target.closest('[data-open-lightbox]');
    if (lbBtn) {
      openLightbox(lbBtn.dataset.openLightbox, Number(lbBtn.dataset.photoIndex));
      return;
    }

    const locateBtn = e.target.closest('[data-locate-stop]');
    if (locateBtn) {
      const stopId = locateBtn.dataset.locateStop;
      stopAutoTour();
      selectStop(stopId, { animateGlobe: true, dealDeck: true });
      dom.observatoryStage.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
      return;
    }

    const scrollBtn = e.target.closest('[data-strip-scroll]');
    if (scrollBtn) {
      const dir = Number(scrollBtn.dataset.stripScroll);
      const gallery = document.getElementById(`gallery-${scrollBtn.dataset.stripTarget}`);
      if (!gallery) return;
      const step = Math.max(300, Math.round(gallery.clientWidth * 0.72));
      gallery.scrollBy({
        left: dir * step,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    }
  });
}

/* ==========================================================================
   Controls & Auto-Tour Wiring
   ========================================================================== */
function setupControls() {
  // Photo Deck Controls
  dom.deckNextBtn.addEventListener('click', () => cycleDeck(1));
  dom.deckPrevBtn.addEventListener('click', () => cycleDeck(-1));
  dom.deckZoomBtn.addEventListener('click', () => openLightbox(state.activeStopId, state.deckIndex));

  // Mini Clickable Filmstrip
  dom.deckFilmstrip.addEventListener('click', (e) => {
    const thumb = e.target.closest('[data-strip-index]');
    if (!thumb || state.deckBusy) return;
    const idx = Number(thumb.dataset.stripIndex);
    if (idx === state.deckIndex) return;
    state.deckIndex = idx;
    renderDeck({ dealAnimation: false });
  });

  // Projection Mode Toggle (Globe | Vietnam)
  dom.modeGlobeBtn.addEventListener('click', () => {
    stopAutoTour();
    setMapMode('globe');
  });
  dom.modeVietnamBtn.addEventListener('click', () => {
    stopAutoTour();
    setMapMode('vietnam');
  });

  // Asia ⇄ Americas Hemisphere Toggle
  dom.btnHemisphere.addEventListener('click', () => {
    stopAutoTour();
    if (state.mapMode === 'vietnam') {
      setMapMode('globe', { skipFly: true });
      flyToCoords(STOP_META.denver.coords, 1, { forceAnimate: true });
      return;
    }
    const currentLon = -state.rotation[0];
    const inAmericas = currentLon < -20 && currentLon > -165;
    if (inAmericas) {
      flyToCoords([106.2, 12.8], 1.04, { forceAnimate: true });
    } else {
      flyToCoords(STOP_META.denver.coords, 1, { forceAnimate: true });
    }
  });

  // Auto-Tour Toggle
  dom.btnAutoTour.addEventListener('click', () => {
    if (state.autoTour) {
      stopAutoTour();
    } else {
      startAutoTour();
    }
  });

  // Zoom Controls
  dom.btnZoomIn.addEventListener('click', () => adjustZoom(1.22));
  dom.btnZoomOut.addEventListener('click', () => adjustZoom(0.82));
  dom.btnZoomReset.addEventListener('click', () => resetMapView());

  // Chapter Year Filters
  dom.filterPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      const year = pill.dataset.year;
      state.filterYear = year;
      dom.filterPills.forEach((p) => {
        const active = p.dataset.year === year;
        p.classList.toggle('is-active', active);
        p.setAttribute('aria-pressed', String(active));
      });
      dom.chaptersList.querySelectorAll('.chapter-card').forEach((card) => {
        const visible = year === 'all' || card.dataset.year === year;
        card.hidden = !visible;
      });
    });
  });

  // Gallery View Toggle (Bento Grid default | Filmstrip)
  dom.viewBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const view = btn.dataset.view;
      state.galleryView = view;
      dom.chaptersList.classList.toggle('is-filmstrip', view === 'filmstrip');
      dom.viewBtns.forEach((b) => {
        const active = b.dataset.view === view;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    });
  });

  // Smooth Back to Globe
  dom.backToGlobe.addEventListener('click', (e) => {
    e.preventDefault();
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  });
}

function startAutoTour() {
  if (state.autoTour) return;
  state.autoTour = true;
  if (state.mapMode === 'vietnam') {
    setMapMode('globe', { skipFly: true });
  }
  dom.btnAutoTour.classList.add('is-playing');
  dom.btnAutoTour.setAttribute('aria-pressed', 'true');
  dom.autoTourIcon.textContent = '❚❚';
  dom.autoTourLabel.textContent = 'Touring';

  launchNextTourLeg();
}

function launchNextTourLeg() {
  if (!state.autoTour) return;
  if (state.autoTourTimer) {
    window.clearTimeout(state.autoTourTimer);
    state.autoTourTimer = null;
  }
  if (state.autoTourDeckTimer) {
    window.clearTimeout(state.autoTourDeckTimer);
    state.autoTourDeckTimer = null;
  }

  const fromId = state.activeStopId;
  const curIdx = ROUTE_ORDER.indexOf(fromId);
  const toId = ROUTE_ORDER[(curIdx + 1) % ROUTE_ORDER.length];
  const fromStop = state.stopsById.get(fromId);
  const toStop = state.stopsById.get(toId);
  if (!fromStop || !toStop) return;

  const arcSamples = slerpGreatCircle(fromStop.coords, toStop.coords, 96);
  const angularDist = geoDistance(fromStop.coords, toStop.coords) * RAD;
  const flightDuration = clamp(1250 + angularDist * 14, 1400, 2650);
  const dwellDuration = 2200;
  const targetZoom = toStop.isVietnam ? 1.8 : toId === 'singapore' ? 1.35 : 1.12;
  const lift = angularDist > 45 ? 0.36 : Math.max(0.18, angularDist / 90);

  // Sync the subtle progress bar on the Touring button to this exact leg
  dom.btnAutoTour.style.setProperty('--tour-dur', `${flightDuration + dwellDuration}ms`);
  dom.btnAutoTour.classList.remove('is-ticking');
  void dom.btnAutoTour.offsetWidth;
  dom.btnAutoTour.classList.add('is-ticking');

  // Show destination code/route live in the HUD badge while in flight
  dom.hudCode.textContent = `${fromStop.code} → ${toStop.code}`;

  state.flyAnim = null;
  state.velocity = [0, 0];
  state.tourFlight = {
    fromId,
    toId,
    arcSamples,
    startTime: performance.now(),
    duration: flightDuration,
    dwellDuration,
    startZoom: state.globeZoom,
    targetZoom,
    lift,
  };
}

function stopAutoTour() {
  if (!state.autoTour) return;
  state.autoTour = false;
  state.tourFlight = null;
  state.traveler = null;
  if (state.autoTourTimer) {
    window.clearTimeout(state.autoTourTimer);
    state.autoTourTimer = null;
  }
  if (state.autoTourDeckTimer) {
    window.clearTimeout(state.autoTourDeckTimer);
    state.autoTourDeckTimer = null;
  }
  dom.btnAutoTour.classList.remove('is-playing', 'is-ticking');
  dom.btnAutoTour.setAttribute('aria-pressed', 'false');
  dom.autoTourIcon.textContent = '▶';
  dom.autoTourLabel.textContent = 'Auto-Tour';
  const active = state.stopsById.get(state.activeStopId);
  if (active) dom.hudCode.textContent = active.code;
}

function setMapMode(mode, { skipFly = false } = {}) {
  if (state.mapMode === mode) return;
  state.mapMode = mode;
  state.velocity = [0, 0];
  state.flyAnim = null;
  state.hoveredPin = null;
  dom.pinTooltip.hidden = true;

  const isGlobe = mode === 'globe';
  dom.modeGlobeBtn.classList.toggle('is-active', isGlobe);
  dom.modeGlobeBtn.setAttribute('aria-selected', String(isGlobe));
  dom.modeVietnamBtn.classList.toggle('is-active', !isGlobe);
  dom.modeVietnamBtn.setAttribute('aria-selected', String(!isGlobe));

  dom.webglCanvas.style.opacity = isGlobe ? '1' : '0';
  dom.obsHint.textContent = isGlobe ? 'Drag to orbit' : 'Drag to pan';

  if (!isGlobe) {
    state.vietnamZoom = 1;
    state.vietnamPan = [0, 0];
    dom.btnZoomReset.textContent = '1×';
    const active = state.stopsById.get(state.activeStopId);
    if (!active || !active.isVietnam) {
      selectStop(state.lastVietnamStopId, {
        animateGlobe: false,
        dealDeck: true,
        keepMode: true,
      });
    }
  } else if (!skipFly) {
    dom.btnZoomReset.textContent = `${state.globeZoom.toFixed(1).replace(/\.0$/, '')}×`;
    const active = state.stopsById.get(state.activeStopId);
    if (active) flyToCoords(active.coords, 1);
  }

  updateHemisphereLabel();
}

function adjustZoom(factor) {
  if (state.mapMode === 'globe') {
    state.globeZoom = clamp(state.globeZoom * factor, 0.78, 2.35);
    dom.btnZoomReset.textContent = `${state.globeZoom.toFixed(1).replace(/\.0$/, '')}×`;
  } else {
    state.vietnamZoom = clamp(state.vietnamZoom * factor, 0.85, 2.5);
    dom.btnZoomReset.textContent = `${state.vietnamZoom.toFixed(1).replace(/\.0$/, '')}×`;
  }
}

function resetMapView() {
  const active = state.stopsById.get(state.activeStopId);
  if (state.mapMode === 'globe') {
    state.globeZoom = 1;
    dom.btnZoomReset.textContent = '1×';
    if (active) flyToCoords(active.coords, 1, { forceAnimate: true });
  } else {
    state.vietnamZoom = 1;
    state.vietnamPan = [0, 0];
    dom.btnZoomReset.textContent = '1×';
  }
}

function updateHemisphereLabel() {
  if (state.mapMode === 'vietnam') {
    dom.hemisphereLabel.textContent = 'Americas';
    return;
  }
  const currentLon = -state.rotation[0];
  const inAmericas = currentLon < -20 && currentLon > -165;
  dom.hemisphereLabel.textContent = inAmericas ? 'Asia' : 'Americas';
}

/* ==========================================================================
   Globe Fly-To, Drag Inertia & Keyboard Navigation
   ========================================================================== */
function flyToCoords(targetCoords, targetZoom = 1, { forceAnimate = false } = {}) {
  const targetRot = [-targetCoords[0], -targetCoords[1]];

  if (prefersReducedMotion && !forceAnimate) {
    state.rotation = [targetRot[0], targetRot[1], 0];
    state.globeZoom = targetZoom;
    dom.btnZoomReset.textContent = `${state.globeZoom.toFixed(1).replace(/\.0$/, '')}×`;
    updateHemisphereLabel();
    return;
  }

  state.velocity = [0, 0];
  const startRot = [state.rotation[0], state.rotation[1]];
  const dLon = normalizeLonDelta(startRot[0], targetRot[0]);
  const dLat = targetRot[1] - startRot[1];
  const startZoom = state.globeZoom;

  const span = Math.hypot(dLon, dLat);
  const duration = clamp(820 + span * 5.8, 920, 1750);
  // Cinematic mid-flight altitude pullback so long & regional hops swoop smoothly
  const lift = span > 55 ? 0.34 : Math.max(0.18, Math.min(0.28, span / 95));

  state.flyAnim = {
    startTime: performance.now(),
    duration,
    startRot,
    dLon,
    dLat,
    startZoom,
    targetZoom,
    lift,
  };
}

function setupGlobeInteractions() {
  const el = dom.globeViewport;
  let activePointer = null;
  let lastX = 0;
  let lastY = 0;
  let downX = 0;
  let downY = 0;
  let moved = false;

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    stopAutoTour();
    activePointer = e.pointerId;
    lastX = downX = e.clientX;
    lastY = downY = e.clientY;
    moved = false;
    state.isDragging = true;
    state.flyAnim = null;
    state.velocity = [0, 0];
    el.classList.add('is-dragging');
    el.setPointerCapture(e.pointerId);
  });

  el.addEventListener('pointermove', (e) => {
    const rect = el.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;

    if (activePointer === e.pointerId) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) {
        moved = true;
      }

      if (state.mapMode === 'globe') {
        const sens = 0.27 / Math.sqrt(state.globeZoom);
        const vLon = dx * sens;
        const vLat = -dy * sens;
        state.rotation[0] = ((state.rotation[0] + vLon + 540) % 360) - 180;
        state.rotation[1] = clamp(state.rotation[1] + vLat, -76, 76);
        state.velocity = [vLon, vLat];
        updateHemisphereLabel();
      } else {
        const maxPan = 180 * state.vietnamZoom;
        state.vietnamPan[0] = clamp(state.vietnamPan[0] + dx, -maxPan, maxPan);
        state.vietnamPan[1] = clamp(state.vietnamPan[1] + dy, -maxPan, maxPan);
      }

      dom.pinTooltip.hidden = true;
      return;
    }

    // Hover pin hit testing
    const hit = hitTestPin(localX, localY);
    state.hoveredPin = hit;
    el.classList.toggle('is-hovering-pin', Boolean(hit));
    if (hit) {
      dom.pinTooltip.innerHTML = `<strong>${escapeHtml(hit.code)}</strong>${escapeHtml(hit.tooltip)}`;
      dom.pinTooltip.style.left = `${hit.x}px`;
      dom.pinTooltip.style.top = `${hit.y}px`;
      dom.pinTooltip.hidden = false;
    } else {
      dom.pinTooltip.hidden = true;
    }
  });

  const endPointer = (e) => {
    if (activePointer !== e.pointerId) return;
    activePointer = null;
    state.isDragging = false;
    el.classList.remove('is-dragging');

    if (!moved) {
      const rect = el.getBoundingClientRect();
      const hit = hitTestPin(e.clientX - rect.left, e.clientY - rect.top);
      if (hit) {
        if (hit.id === 'vietnam') {
          setMapMode('vietnam');
        } else {
          selectStop(hit.id, {
            animateGlobe: true,
            dealDeck: true,
            keepMode: state.mapMode === 'vietnam',
          });
        }
      }
    }
  };

  el.addEventListener('pointerup', endPointer);
  el.addEventListener('pointercancel', endPointer);
  el.addEventListener('pointerleave', () => {
    if (!state.isDragging) {
      state.hoveredPin = null;
      dom.pinTooltip.hidden = true;
      el.classList.remove('is-hovering-pin');
    }
  });

  // Ctrl/Pinch wheel zoom only (preserves natural page scroll)
  el.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      adjustZoom(e.deltaY < 0 ? 1.12 : 0.89);
    },
    { passive: false }
  );

  el.addEventListener('dblclick', () => adjustZoom(1.22));

  // Keyboard navigation
  el.addEventListener('keydown', (e) => {
    const step = 12;
    if (state.mapMode === 'globe') {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stopAutoTour();
        state.flyAnim = null;
        state.rotation[0] += step;
        updateHemisphereLabel();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stopAutoTour();
        state.flyAnim = null;
        state.rotation[0] -= step;
        updateHemisphereLabel();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        stopAutoTour();
        state.flyAnim = null;
        state.rotation[1] = clamp(state.rotation[1] - step * 0.7, -76, 76);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        stopAutoTour();
        state.flyAnim = null;
        state.rotation[1] = clamp(state.rotation[1] + step * 0.7, -76, 76);
      }
    }

    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      adjustZoom(1.2);
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      adjustZoom(0.84);
    } else if (e.key === '0') {
      e.preventDefault();
      resetMapView();
    }
  });
}

function hitTestPin(x, y) {
  let closest = null;
  let minDist = 28;
  for (const pin of state.projectedPins) {
    const d = Math.hypot(x - pin.x, y - pin.y);
    if (d < minDist) {
      minDist = d;
      closest = pin;
    }
    // Also allow clicking the attached pill badge
    if (pin.pillBox) {
      const b = pin.pillBox;
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        return pin;
      }
    }
  }
  return closest;
}

/* ==========================================================================
   Rendering Loop: Sunlit Studio Backdrop + Real WebGL Globe + Vector Overlay
   ========================================================================== */
function startRenderLoop() {
  const tick = (now) => {
    stepPhysics(now);
    renderFrame(now);
    state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

function stepPhysics(now) {
  // Active Auto-Tour curved 3D airplane flight
  if (state.tourFlight) {
    const f = state.tourFlight;
    const rawT = clamp((now - f.startTime) / f.duration, 0, 1);
    const t = easeInOutCubic(rawT);

    const pts = f.arcSamples;
    const maxIdx = pts.length - 1;
    const exactIdx = t * maxIdx;
    const i0 = Math.floor(exactIdx);
    const i1 = Math.min(maxIdx, i0 + 1);
    const frac = exactIdx - i0;

    const lon = pts[i0].coords[0] + normalizeLonDelta(pts[i0].coords[0], pts[i1].coords[0]) * frac;
    const lat = pts[i0].coords[1] + (pts[i1].coords[1] - pts[i0].coords[1]) * frac;
    const alt = pts[i0].alt + (pts[i1].alt - pts[i0].alt) * frac;
    const curSample = { coords: [lon, lat], t, alt };

    // Smooth look-behind sample for exact 3D screen tangent heading
    const prevIdx = Math.max(0, exactIdx - 1.6);
    const p0 = Math.floor(prevIdx);
    const p1 = Math.min(maxIdx, p0 + 1);
    const pFrac = prevIdx - p0;
    const prevSample = {
      coords: [
        pts[p0].coords[0] + normalizeLonDelta(pts[p0].coords[0], pts[p1].coords[0]) * pFrac,
        pts[p0].coords[1] + (pts[p1].coords[1] - pts[p0].coords[1]) * pFrac,
      ],
      alt: pts[p0].alt + (pts[p1].alt - pts[p0].alt) * pFrac,
    };

    state.rotation[0] = ((-lon + 540) % 360) - 180;
    state.rotation[1] = clamp(-lat, -76, 76);

    const linearZoom = f.startZoom + (f.targetZoom - f.startZoom) * t;
    const swoop = Math.sin(Math.PI * rawT) * f.lift;
    state.globeZoom = Math.max(0.76, linearZoom - swoop);
    dom.btnZoomReset.textContent = `${state.globeZoom.toFixed(1).replace(/\.0$/, '')}×`;
    updateHemisphereLabel();

    const trailSamples = pts.slice(0, i0 + 1);
    trailSamples.push(curSample);
    state.traveler = {
      fromId: f.fromId,
      toId: f.toId,
      sample: curSample,
      prevSample,
      trailSamples,
      fullSamples: pts,
    };

    if (rawT >= 1) {
      const arrivedId = f.toId;
      const dwellMs = f.dwellDuration;
      const destCoords = pts[maxIdx].coords;
      state.tourFlight = null;
      state.traveler = null;
      state.arrivalRipple = { coords: destCoords, startTime: now };

      // Snap UI cleanly onto the arrived stop and hold steady during dwell
      selectStop(arrivedId, { animateGlobe: false, dealDeck: true });

      if (state.autoTour) {
        state.autoTourDeckTimer = window.setTimeout(() => {
          if (state.autoTour && !state.deckBusy && !state.tourFlight) {
            cycleDeck(1);
          }
        }, Math.round(dwellMs * 0.52));

        state.autoTourTimer = window.setTimeout(() => {
          launchNextTourLeg();
        }, dwellMs);
      }
    }
    return;
  }

  if (state.flyAnim) {
    const f = state.flyAnim;
    const rawT = clamp((now - f.startTime) / f.duration, 0, 1);
    const t = easeInOutCubic(rawT);

    state.rotation[0] = ((f.startRot[0] + f.dLon * t + 540) % 360) - 180;
    state.rotation[1] = clamp(f.startRot[1] + f.dLat * t, -76, 76);
    const linearZoom = f.startZoom + (f.targetZoom - f.startZoom) * t;
    const swoop = Math.sin(Math.PI * rawT) * (f.lift || 0);
    state.globeZoom = Math.max(0.76, linearZoom - swoop);
    dom.btnZoomReset.textContent = `${state.globeZoom.toFixed(1).replace(/\.0$/, '')}×`;
    updateHemisphereLabel();

    if (rawT >= 1) {
      state.flyAnim = null;
    }
    return;
  }

  if (!state.isDragging && state.mapMode === 'globe') {
    const speed = Math.hypot(state.velocity[0], state.velocity[1]);
    if (speed > 0.014) {
      state.rotation[0] = ((state.rotation[0] + state.velocity[0] + 540) % 360) - 180;
      state.rotation[1] = clamp(state.rotation[1] + state.velocity[1], -76, 76);
      state.velocity[0] *= 0.92;
      state.velocity[1] *= 0.92;
      updateHemisphereLabel();
    } else {
      state.velocity = [0, 0];
    }
  }
}

function ensureCanvasSize(canvas, w, h, dpr) {
  const pw = Math.round(w * dpr);
  const ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
}

function renderFrame(now) {
  const rect = dom.globeViewport.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  ensureCanvasSize(dom.backdropCanvas, w, h, dpr);
  ensureCanvasSize(dom.overlayCanvas, w, h, dpr);

  backdropCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  backdropCtx.clearRect(0, 0, w, h);

  overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  overlayCtx.clearRect(0, 0, w, h);

  if (state.mapMode === 'globe') {
    const centerLon = (((-state.rotation[0] + 540) % 360) - 180);
    const centerLat = -state.rotation[1];
    dom.hudLiveCoords.textContent = formatCoords([centerLon, centerLat]);
    renderLightGlobe(backdropCtx, overlayCtx, w, h, dpr, now);
  } else {
    renderLightVietnam(backdropCtx, overlayCtx, w, h, now);
  }
}

function renderLightGlobe(bCtx, ctx, w, h, dpr, now) {
  const cx = w * 0.5;
  const cy = h * 0.475;
  const baseR = Math.min(w * 0.41, h * 0.375);
  const r = Math.max(106, baseR * state.globeZoom);

  const projection = geoOrthographic()
    .translate([cx, cy])
    .scale(r)
    .rotate(state.rotation)
    .clipAngle(90);

  const path = geoPath(projection, ctx);

  // 1. Studio Backdrop: Delicate concentric orbital compass ticks + elliptical shadow beneath Earth
  const studioFade = clamp((1.55 - state.globeZoom) / 0.55, 0, 1);

  if (studioFade > 0.02) {
    bCtx.save();
    bCtx.globalAlpha = studioFade;

    // Soft sunlit halo behind sphere
    const sunHalo = bCtx.createRadialGradient(cx, cy, r * 0.85, cx, cy, r * 1.28);
    sunHalo.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    sunHalo.addColorStop(0.58, 'rgba(218, 236, 250, 0.28)');
    sunHalo.addColorStop(1, 'rgba(218, 236, 250, 0)');
    bCtx.fillStyle = sunHalo;
    bCtx.beginPath();
    bCtx.arc(cx, cy, r * 1.28, 0, Math.PI * 2);
    bCtx.fill();

    // Concentric fine architectural orbital rings & degree compass ticks
    const ringR = r * 1.135;
    bCtx.beginPath();
    bCtx.arc(cx, cy, ringR, 0, Math.PI * 2);
    bCtx.strokeStyle = 'rgba(20, 83, 122, 0.12)';
    bCtx.lineWidth = 1;
    bCtx.stroke();

    bCtx.beginPath();
    bCtx.arc(cx, cy, ringR + 12, 0, Math.PI * 2);
    bCtx.setLineDash([2, 6]);
    bCtx.strokeStyle = 'rgba(20, 83, 122, 0.1)';
    bCtx.lineWidth = 0.85;
    bCtx.stroke();
    bCtx.setLineDash([]);

    for (let deg = 0; deg < 360; deg += 5) {
      const rad = (deg - 90) * DEG;
      const isCardinal = deg % 90 === 0;
      const isMajor = deg % 30 === 0;
      const tickLen = isCardinal ? 9 : isMajor ? 6 : 3;
      const x1 = cx + Math.cos(rad) * (ringR - tickLen * 0.5);
      const y1 = cy + Math.sin(rad) * (ringR - tickLen * 0.5);
      const x2 = cx + Math.cos(rad) * (ringR + tickLen * 0.5);
      const y2 = cy + Math.sin(rad) * (ringR + tickLen * 0.5);

      bCtx.beginPath();
      bCtx.moveTo(x1, y1);
      bCtx.lineTo(x2, y2);
      bCtx.strokeStyle = isCardinal
        ? 'rgba(196, 77, 43, 0.42)'
        : isMajor
          ? 'rgba(20, 83, 122, 0.24)'
          : 'rgba(20, 83, 122, 0.11)';
      bCtx.lineWidth = isCardinal ? 1.3 : 0.8;
      bCtx.stroke();
    }

    // Subtle cardinal markers N / E / S / W
    bCtx.font = '500 9px "JetBrains Mono", monospace';
    bCtx.fillStyle = 'rgba(20, 83, 122, 0.38)';
    bCtx.textAlign = 'center';
    bCtx.textBaseline = 'middle';
    const labelDist = ringR + 21;
    bCtx.fillText('N', cx, cy - labelDist);
    bCtx.fillText('E', cx + labelDist, cy);
    bCtx.fillText('S', cx, cy + labelDist);
    bCtx.fillText('W', cx - labelDist, cy);

    // Realistic soft elliptical studio shadow directly under the floating Earth sphere
    const shadowY = cy + r * 1.075;
    const shadowRx = r * 0.72;
    const shadowRy = r * 0.115;
    bCtx.save();
    bCtx.translate(cx, shadowY);
    bCtx.scale(1, shadowRy / shadowRx);
    const shadowGrad = bCtx.createRadialGradient(0, 0, 0, 0, 0, shadowRx);
    shadowGrad.addColorStop(0, 'rgba(20, 48, 72, 0.22)');
    shadowGrad.addColorStop(0.45, 'rgba(20, 48, 72, 0.11)');
    shadowGrad.addColorStop(0.78, 'rgba(20, 48, 72, 0.03)');
    shadowGrad.addColorStop(1, 'rgba(20, 48, 72, 0)');
    bCtx.fillStyle = shadowGrad;
    bCtx.beginPath();
    bCtx.arc(0, 0, shadowRx, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();

    bCtx.restore();
  }

  // 2. Real WebGL NASA Blue Marble Globe (or light-mode 2D vector fallback)
  let webglOk = false;
  if (state.drawSurface) {
    try {
      webglOk = state.drawSurface(projection, cx, cy, r, w, h, dpr);
    } catch {
      webglOk = false;
    }
  }

  if (!webglOk) {
    // Daylight 2D Canvas Vector Fallback
    const oceanGrad = bCtx.createRadialGradient(
      cx - r * 0.3,
      cy - r * 0.3,
      r * 0.08,
      cx,
      cy,
      r
    );
    oceanGrad.addColorStop(0, '#5FA5CE');
    oceanGrad.addColorStop(0.62, '#2B6E9B');
    oceanGrad.addColorStop(1, '#1A4B70');

    bCtx.beginPath();
    bCtx.arc(cx, cy, r, 0, Math.PI * 2);
    bCtx.fillStyle = oceanGrad;
    bCtx.fill();

    if (state.mapData?.world) {
      const bPath = geoPath(projection, bCtx);
      bCtx.save();
      bCtx.beginPath();
      bCtx.arc(cx, cy, r, 0, Math.PI * 2);
      bCtx.clip();

      bCtx.beginPath();
      bPath(state.mapData.world);
      bCtx.fillStyle = '#DFE6D9';
      bCtx.fill();
      bCtx.strokeStyle = 'rgba(20, 83, 122, 0.38)';
      bCtx.lineWidth = 0.7;
      bCtx.stroke();
      bCtx.restore();
    }
  }

  // 3. Clipped Graticule + Ground Shadows of Elevated Flight Arcs on Earth Surface
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  // Delicate translucent spherical graticule
  ctx.beginPath();
  path(state.graticule);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 0.65;
  ctx.stroke();

  const activeIsVietnam = STOP_META[state.activeStopId]?.isVietnam;
  const isTouringFlight = Boolean(state.traveler);

  // Soft dark-navy ground shadow directly on the Earth's surface under each elevated flight arc
  ctx.lineCap = 'round';
  for (let i = 0; i < state.routeArcs.length; i++) {
    const arc = state.routeArcs[i];
    trace3DPath(ctx, arc.samples, cx, cy, r, { useAltitude: false });
    ctx.strokeStyle = 'rgba(10, 28, 46, 0.16)';
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }

  // Soft ground shadow directly under the active Auto-Tour flight trail + plane
  if (state.traveler) {
    trace3DPath(ctx, state.traveler.trailSamples, cx, cy, r, { useAltitude: false });
    ctx.strokeStyle = 'rgba(10, 28, 46, 0.24)';
    ctx.lineWidth = 4.0;
    ctx.stroke();

    const gShadow = project3D(state.traveler.sample.coords, 1, cx, cy, r);
    if (gShadow.z >= 0) {
      ctx.beginPath();
      ctx.arc(gShadow.x, gShadow.y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(10, 28, 46, 0.28)';
      ctx.fill();
    }
  }

  ctx.restore();

  // 4. Crisp Studio Glass Rim around Earth sphere
  ctx.beginPath();
  ctx.arc(cx, cy, r + 0.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, r + 1.8, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(20, 83, 122, 0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 4b. Elevated 3D Curved Airline Flight Arcs (clipped cleanly at Earth's horizon rim)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 1.5, 0, Math.PI * 2);
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < state.routeArcs.length; i++) {
    const arc = state.routeArcs[i];
    const isHighlighted =
      !isTouringFlight &&
      (arc.fromId === state.activeStopId ||
        arc.toId === state.activeStopId ||
        (activeIsVietnam &&
          (STOP_META[arc.fromId].isVietnam || STOP_META[arc.toId].isVietnam)));

    if (isHighlighted) {
      trace3DPath(ctx, arc.samples, cx, cy, r, { useAltitude: true });
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
      ctx.lineWidth = 4.6;
      ctx.stroke();

      trace3DPath(ctx, arc.samples, cx, cy, r, { useAltitude: true });
      ctx.setLineDash([7, 4]);
      ctx.strokeStyle = '#D9532F';
      ctx.lineWidth = 2.1;
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      trace3DPath(ctx, arc.samples, cx, cy, r, { useAltitude: true });
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(20, 52, 78, 0.22)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      trace3DPath(ctx, arc.samples, cx, cy, r, { useAltitude: true });
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Active Auto-Tour Leg: elevated curved guide + glowing growing 3D trail
  if (state.traveler) {
    const tr = state.traveler;

    trace3DPath(ctx, tr.fullSamples, cx, cy, r, { useAltitude: true });
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1.7;
    ctx.stroke();
    ctx.setLineDash([]);

    trace3DPath(ctx, tr.trailSamples, cx, cy, r, { useAltitude: true });
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 6.0;
    ctx.stroke();

    trace3DPath(ctx, tr.trailSamples, cx, cy, r, { useAltitude: true });
    ctx.strokeStyle = '#D9532F';
    ctx.lineWidth = 2.7;
    ctx.stroke();
  }

  ctx.restore();

  // 5. Crisp Light-Mode Photo Thumbnail Pins & Frosted Pill Badges
  const pins = [];

  for (const id of ['denver', 'singapore']) {
    const stop = state.stopsById.get(id);
    if (!stop || !isPointVisible(stop.coords)) continue;
    const xy = projection(stop.coords);
    if (!xy) continue;
    pins.push({
      id,
      code: stop.code,
      label: `${stop.code} · ${stop.shortName}`,
      tooltip: `${stop.place} · ${stop.subtitle}`,
      x: xy[0],
      y: xy[1],
      active: state.activeStopId === id,
      isCluster: false,
      thumbStopId: id,
      labelDir: id === 'denver' ? 'right' : 'bottom',
    });
  }

  // Vietnam handling on Globe:
  // Show VNM · 3 cluster pin by default (switches smoothly to Vietnam Regional Mercator Map),
  // or show all 3 Vietnam pins when zoomed in or when a Vietnam stop is active.
  const targetIsVietnam = Boolean(state.traveler && STOP_META[state.traveler.toId]?.isVietnam);
  if (activeIsVietnam || targetIsVietnam || state.globeZoom > 1.4) {
    const vnDirs = {
      hanoi: 'top-right',
      quynhon: 'right',
      saigon: 'bottom-left',
    };
    for (const id of ['hanoi', 'quynhon', 'saigon']) {
      const stop = state.stopsById.get(id);
      if (!stop || !isPointVisible(stop.coords)) continue;
      const xy = projection(stop.coords);
      if (!xy) continue;
      pins.push({
        id,
        code: stop.code,
        label: `${stop.code} · ${stop.shortName}`,
        tooltip: `${stop.place} · ${stop.subtitle}`,
        x: xy[0],
        y: xy[1],
        active: state.activeStopId === id,
        isCluster: false,
        thumbStopId: id,
        labelDir: vnDirs[id],
      });
    }
  } else if (isPointVisible(VIETNAM_CLUSTER.coords)) {
    const xy = projection(VIETNAM_CLUSTER.coords);
    if (xy) {
      pins.push({
        id: 'vietnam',
        code: 'VNM · 3',
        label: 'VNM · 3',
        tooltip: VIETNAM_CLUSTER.label,
        x: xy[0],
        y: xy[1],
        active: false,
        isCluster: true,
        thumbStopId: VIETNAM_CLUSTER.coverStopId,
        labelDir: 'right',
      });
    }
  }

  // Draw inactive pins first, active pin last so it sits cleanly on top
  pins.sort((a, b) => Number(a.active) - Number(b.active));
  state.projectedPins = pins;
  drawLightPins(ctx, pins, now, w);

  // 6. Arrival Touchdown Ripple (brief expanding ring when Auto-Tour lands on a city)
  if (state.arrivalRipple) {
    const elapsed = now - state.arrivalRipple.startTime;
    if (elapsed > 950) {
      state.arrivalRipple = null;
    } else if (isPointVisible(state.arrivalRipple.coords)) {
      const xy = projection(state.arrivalRipple.coords);
      if (xy) {
        const p = elapsed / 950;
        const eased = 1 - Math.pow(1 - p, 3);
        ctx.save();
        ctx.beginPath();
        ctx.arc(xy[0], xy[1], 18 + eased * 34, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(217, 83, 47, ${((1 - p) * 0.85).toFixed(3)})`;
        ctx.lineWidth = 2.6 * (1 - p * 0.5);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // 7. Single Elevated Airplane Marker soaring along the 3D curved flight arc (Auto-Tour)
  if (state.traveler) {
    const pNow = project3D(state.traveler.sample.coords, state.traveler.sample.alt, cx, cy, r);
    const pPrev = project3D(state.traveler.prevSample.coords, state.traveler.prevSample.alt, cx, cy, r);
    if (pNow.visible) {
      const angle = Math.atan2(pNow.y - pPrev.y, pNow.x - pPrev.x);
      ctx.save();
      ctx.translate(pNow.x, pNow.y);

      // Soft warm glow halo around aircraft
      const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
      halo.addColorStop(0, 'rgba(217, 83, 47, 0.48)');
      halo.addColorStop(0.55, 'rgba(217, 83, 47, 0.14)');
      halo.addColorStop(1, 'rgba(217, 83, 47, 0)');
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fillStyle = halo;
      ctx.fill();

      // Sleek minimalist airplane silhouette aligned with 3D arc heading
      ctx.rotate(angle);
      ctx.shadowColor = 'rgba(20, 33, 43, 0.36)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;

      ctx.beginPath();
      // Nose -> right wing -> fuselage tail -> tail fins -> left wing -> nose
      ctx.moveTo(12, 0);
      ctx.lineTo(4, -2);
      ctx.lineTo(-2.5, -10.5);
      ctx.lineTo(-5.2, -10.5);
      ctx.lineTo(-2.2, -2);
      ctx.lineTo(-8.2, -1.6);
      ctx.lineTo(-10.8, -5.2);
      ctx.lineTo(-12.4, -5.2);
      ctx.lineTo(-10.8, 0);
      ctx.lineTo(-12.4, 5.2);
      ctx.lineTo(-10.8, 5.2);
      ctx.lineTo(-8.2, 1.6);
      ctx.lineTo(-2.2, 2);
      ctx.lineTo(-5.2, 10.5);
      ctx.lineTo(-2.5, 10.5);
      ctx.lineTo(4, 2);
      ctx.closePath();

      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#C44D2B';
      ctx.stroke();
      ctx.restore();
    }
  }
}

/* ==========================================================================
   Light-Theme Vietnam Regional Mercator Map
   ========================================================================== */
function renderLightVietnam(bCtx, ctx, w, h, now) {
  if (!state.mapData?.countries?.VNM) return;

  // Pale sky-sea backdrop (#D6E7F2)
  const seaGrad = bCtx.createLinearGradient(0, 0, w, h);
  seaGrad.addColorStop(0, '#DFEEF7');
  seaGrad.addColorStop(0.55, '#D6E7F2');
  seaGrad.addColorStop(1, '#CEE1EE');
  bCtx.fillStyle = seaGrad;
  bCtx.fillRect(0, 0, w, h);

  const padX = Math.max(44, w * 0.14);
  const padY = Math.max(76, h * 0.14);

  const baseProj = geoMercator().fitExtent(
    [
      [padX, padY],
      [w - padX, h - padY],
    ],
    state.mapData.countries.VNM
  );

  const baseScale = baseProj.scale();
  const baseTranslate = baseProj.translate();
  const cx = w * 0.5;
  const cy = h * 0.5;

  const projection = geoMercator()
    .scale(baseScale * state.vietnamZoom)
    .translate([
      cx + (baseTranslate[0] - cx) * state.vietnamZoom + state.vietnamPan[0],
      cy + (baseTranslate[1] - cy) * state.vietnamZoom + state.vietnamPan[1],
    ]);

  const path = geoPath(projection, ctx);

  // Subtle nautical graticule
  ctx.beginPath();
  path(state.vnGraticule);
  ctx.strokeStyle = 'rgba(20, 83, 122, 0.085)';
  ctx.lineWidth = 0.75;
  ctx.stroke();

  // Neighboring landmasses in warm ivory-stone (#ECEAE2)
  for (const [iso, geom] of Object.entries(state.mapData.countries)) {
    if (iso === 'VNM') continue;
    ctx.beginPath();
    path(geom);
    ctx.fillStyle = '#ECEAE2';
    ctx.fill();
    ctx.strokeStyle = 'rgba(143, 167, 184, 0.45)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // Highlighted Vietnam landmass: soft cream-amber (#F7ECDC) + crisp slate coastline (#8FA7B8)
  ctx.save();
  ctx.shadowColor = 'rgba(20, 56, 86, 0.16)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  path(state.mapData.countries.VNM);
  ctx.fillStyle = '#F7ECDC';
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  path(state.mapData.countries.VNM);
  ctx.strokeStyle = '#8FA7B8';
  ctx.lineWidth = 1.45;
  ctx.stroke();

  // Soft blue rivers (#89B4CE)
  const rivers = Array.isArray(state.mapData.rivers)
    ? state.mapData.rivers
    : state.mapData.rivers
      ? Object.values(state.mapData.rivers)
      : [];
  if (rivers.length) {
    ctx.save();
    ctx.beginPath();
    for (const river of rivers) {
      path(river);
    }
    ctx.strokeStyle = '#89B4CE';
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Vermilion domestic route: SGN → UIH → HAN with gentle coastal arc
  const dashPhase = prefersReducedMotion ? 0 : -(now * 0.02);
  const animPhase = prefersReducedMotion ? 0.5 : (now * 0.00028) % 1;

  for (let i = 0; i < state.vietnamArcsGeo.length; i++) {
    const { fromId, toId } = state.vietnamArcsGeo[i];
    const p1 = projection(STOP_META[fromId].coords);
    const p2 = projection(STOP_META[toId].coords);
    if (!p1 || !p2) continue;

    // Gentle eastward coastal bow
    const mx = (p1[0] + p2[0]) / 2 + 28 * state.vietnamZoom;
    const my = (p1[1] + p2[1]) / 2;
    const isActiveLeg = fromId === state.activeStopId || toId === state.activeStopId;

    ctx.save();
    ctx.lineCap = 'round';

    // White halo under arc for sharp separation
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.quadraticCurveTo(mx, my, p2[0], p2[1]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = isActiveLeg ? 5.2 : 3.6;
    ctx.stroke();

    // Vermilion dashed flight path
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.quadraticCurveTo(mx, my, p2[0], p2[1]);
    ctx.setLineDash([7, 4]);
    ctx.lineDashOffset = dashPhase;
    ctx.strokeStyle = isActiveLeg ? '#D9532F' : 'rgba(196, 77, 43, 0.62)';
    ctx.lineWidth = isActiveLeg ? 2.1 : 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Traveling glowing comet dot along domestic arc
    if (!prefersReducedMotion) {
      const t = (animPhase + i * 0.48) % 1;
      const omt = 1 - t;
      const sx = omt * omt * p1[0] + 2 * omt * t * mx + t * t * p2[0];
      const sy = omt * omt * p1[1] + 2 * omt * t * my + t * t * p2[1];
      ctx.beginPath();
      ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#D9532F';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  // Regional city photo pins
  const dirs = {
    hanoi: 'right',
    quynhon: 'right',
    saigon: 'left',
  };
  const pins = [];
  for (const id of ['hanoi', 'quynhon', 'saigon']) {
    const stop = state.stopsById.get(id);
    if (!stop) continue;
    const xy = projection(stop.coords);
    if (!xy) continue;
    pins.push({
      id,
      code: stop.code,
      label: `${stop.code} · ${stop.shortName}`,
      tooltip: `${stop.place} · ${stop.subtitle}`,
      x: xy[0],
      y: xy[1],
      active: state.activeStopId === id,
      isCluster: false,
      thumbStopId: id,
      labelDir: dirs[id],
    });
  }

  pins.sort((a, b) => Number(a.active) - Number(b.active));
  state.projectedPins = pins;
  drawLightPins(ctx, pins, now, w);
}

/* ==========================================================================
   Crisp Light-Mode Photo Thumbnail Pins & Dark-Ink-on-White Frosted Pills
   ========================================================================== */
function drawLightPins(ctx, pins, now, stageW) {
  for (const pin of pins) {
    const isHovered = state.hoveredPin && state.hoveredPin.id === pin.id;
    const r = pin.active ? 14.5 : isHovered ? 13 : pin.isCluster ? 12.5 : 11.5;

    ctx.save();

    // 1. Pulsing Terracotta Halo for Active Pin
    if (pin.active && !prefersReducedMotion) {
      const p1 = (now * 0.00075) % 1;
      const r1 = r + 3 + p1 * 18;
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, r1, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(196, 77, 43, ${((1 - p1) * 0.56).toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      const p2 = (p1 + 0.5) % 1;
      const r2 = r + 3 + p2 * 18;
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, r2, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(217, 83, 47, ${((1 - p2) * 0.36).toFixed(3)})`;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    } else if (pin.isCluster) {
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, r + 4.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20, 83, 122, 0.15)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // 2. White-rimmed Circular Photo Thumbnail with Soft Drop Shadow
    ctx.save();
    ctx.shadowColor = 'rgba(20, 33, 43, 0.28)';
    ctx.shadowBlur = pin.active ? 14 : 10;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    ctx.arc(pin.x, pin.y, r + 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    // Clipped photographic medallion
    const thumbEntry = state.pinImages.get(pin.thumbStopId);
    if (thumbEntry && thumbEntry.img.complete && thumbEntry.img.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, r, 0, Math.PI * 2);
      ctx.clip();

      const img = thumbEntry.img;
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      const scale = Math.max((r * 2) / iw, (r * 2) / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      const dx = pin.x - dw / 2;
      const dy = thumbEntry.portrait ? pin.y - dh * 0.36 : pin.y - dh / 2;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, r, 0, Math.PI * 2);
      ctx.fillStyle = pin.active ? '#C44D2B' : '#14537A';
      ctx.fill();
    }

    // Crisp outer rim ring (terracotta for active, oceanic slate for cluster/hover)
    ctx.beginPath();
    ctx.arc(pin.x, pin.y, r + 2.2, 0, Math.PI * 2);
    ctx.strokeStyle = pin.active
      ? '#C44D2B'
      : pin.isCluster || isHovered
        ? '#14537A'
        : 'rgba(20, 33, 43, 0.22)';
    ctx.lineWidth = pin.active ? 1.8 : 1.1;
    ctx.stroke();

    // 3. Dark-Ink-on-White Frosted Pill City Badge (e.g., DEN · Denver)
    const parts = pin.label.split(' · ');
    const codePart = parts[0] || pin.code;
    const restPart = parts[1] ? ` · ${parts[1]}` : '';

    ctx.font = '600 10.5px "JetBrains Mono", monospace';
    const codeW = ctx.measureText(codePart).width;
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    const restW = restPart ? ctx.measureText(restPart).width : 0;

    const padX = 9;
    const pillW = codeW + restW + padX * 2;
    const pillH = 24;
    const gap = r + 7;

    let px = pin.x + gap;
    let py = pin.y - pillH / 2;

    if (pin.labelDir === 'left') {
      px = pin.x - gap - pillW;
    } else if (pin.labelDir === 'bottom') {
      px = pin.x - pillW / 2;
      py = pin.y + gap;
    } else if (pin.labelDir === 'top-right') {
      px = pin.x + gap - 2;
      py = pin.y - pillH - 2;
    } else if (pin.labelDir === 'bottom-left') {
      px = pin.x - gap - pillW + 4;
      py = pin.y + 2;
    }

    // Keep pill nicely inside canvas bounds
    px = clamp(px, 10, Math.max(10, stageW - pillW - 10));

    pin.pillBox = { x: px, y: py, w: pillW, h: pillH };

    ctx.save();
    ctx.shadowColor = 'rgba(20, 33, 43, 0.14)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    roundRectPath(ctx, px, py, pillW, pillH, 12);
    ctx.fillStyle = pin.active
      ? 'rgba(255, 253, 250, 0.97)'
      : isHovered
        ? 'rgba(255, 255, 255, 0.98)'
        : 'rgba(255, 255, 255, 0.9)';
    ctx.fill();
    ctx.restore();

    roundRectPath(ctx, px, py, pillW, pillH, 12);
    ctx.strokeStyle = pin.active
      ? 'rgba(196, 77, 43, 0.48)'
      : pin.isCluster || isHovered
        ? 'rgba(20, 83, 122, 0.34)'
        : 'rgba(20, 33, 43, 0.12)';
    ctx.lineWidth = pin.active ? 1.3 : 1;
    ctx.stroke();

    // Draw airport code in terracotta (or ocean for cluster) + city name in crisp dark ink
    ctx.textBaseline = 'middle';
    const textY = py + pillH / 2 + 0.5;
    ctx.font = '600 10.5px "JetBrains Mono", monospace';
    ctx.fillStyle = pin.isCluster ? '#14537A' : '#C44D2B';
    ctx.fillText(codePart, px + padX, textY);

    if (restPart) {
      ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = '#14212B';
      ctx.fillText(restPart, px + padX + codeW, textY);
    }

    ctx.restore();
  }
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ==========================================================================
   Cinema Lightbox Dialog
   ========================================================================== */
function setupLightbox() {
  dom.lbClose.addEventListener('click', closeLightbox);
  dom.lbPrev.addEventListener('click', () => stepLightbox(-1));
  dom.lbNext.addEventListener('click', () => stepLightbox(1));

  // Backdrop click closes dialog
  dom.lightbox.addEventListener('click', (e) => {
    if (e.target === dom.lightbox) closeLightbox();
  });

  // Keyboard navigation
  dom.lightbox.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepLightbox(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepLightbox(1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeLightbox();
    }
  });

  // Touch swipe support inside lightbox stage
  dom.lbStage.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 1) {
        state.lightboxTouchStartX = e.touches[0].clientX;
      }
    },
    { passive: true }
  );

  dom.lbStage.addEventListener(
    'touchend',
    (e) => {
      if (state.lightboxTouchStartX == null || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - state.lightboxTouchStartX;
      state.lightboxTouchStartX = null;
      if (dx > 48) stepLightbox(-1);
      else if (dx < -48) stepLightbox(1);
    },
    { passive: true }
  );

  // Thumbnail strip jump
  dom.lbStrip.addEventListener('click', (e) => {
    const thumb = e.target.closest('[data-lb-index]');
    if (!thumb) return;
    state.lightboxIndex = Number(thumb.dataset.lbIndex);
    renderLightboxContent();
  });
}

function openLightbox(stopId, index = 0) {
  const stop = state.stopsById.get(stopId);
  if (!stop || !stop.photos.length) return;

  stopAutoTour();
  state.lightboxStopId = stopId;
  state.lightboxIndex = clamp(index, 0, stop.photos.length - 1);

  renderLightboxStrip(stop);
  renderLightboxContent();

  if (!dom.lightbox.open) {
    dom.lightbox.showModal();
  }
}

function closeLightbox() {
  if (dom.lightbox.open) {
    dom.lightbox.close();
  }
}

function stepLightbox(delta) {
  const stop = state.stopsById.get(state.lightboxStopId);
  if (!stop || stop.photos.length <= 1) return;
  state.lightboxIndex = (state.lightboxIndex + delta + stop.photos.length) % stop.photos.length;
  renderLightboxContent();
}

function renderLightboxStrip(stop) {
  dom.lbStrip.innerHTML = stop.photos
    .map(
      (photo, idx) => `
      <button
        type="button"
        class="lb-thumb"
        data-lb-index="${idx}"
        aria-label="View photograph ${idx + 1}: ${escapeHtml(photo.caption)}"
      >
        <img
          src="${photoUrl(photo.file, true)}"
          alt=""
          class="${isPortrait(photo.file) ? 'is-portrait' : ''}"
          loading="lazy"
          decoding="async"
        >
      </button>
    `
    )
    .join('');
}

function renderLightboxContent() {
  const stop = state.stopsById.get(state.lightboxStopId);
  if (!stop) return;
  const photo = stop.photos[state.lightboxIndex];
  if (!photo) return;

  dom.lbCode.textContent = stop.code;
  dom.lbCity.textContent = stop.place;
  dom.lbCounter.textContent = `${pad2(state.lightboxIndex + 1)} / ${pad2(stop.photos.length)}`;

  dom.lbImg.src = photoUrl(photo.file, false);
  dom.lbImg.alt = photo.alt;
  dom.lbCaption.textContent = photo.caption;
  dom.lbDate.textContent = photo.date;

  dom.lbStrip.querySelectorAll('.lb-thumb').forEach((btn, idx) => {
    btn.classList.toggle('is-active', idx === state.lightboxIndex);
  });

  // Preload neighbor high-res frames
  const nextPhoto = stop.photos[(state.lightboxIndex + 1) % stop.photos.length];
  if (nextPhoto) {
    const pre = new Image();
    pre.src = photoUrl(nextPhoto.file, false);
  }
}

/* ==========================================================================
   Boot
   ========================================================================== */
init();
