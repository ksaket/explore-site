/**
 * Browser client for our local Singapore Spatial MCP bridge (http://127.0.0.1:8080/v1/mcp/query).
 * Detects spatial/MCP queries typed into the Overture Explorer search bar, dispatches them
 * through MCPServer, and plots origin + result pins directly onto the MapLibre canvas.
 */

export const MCP_BRIDGE_BASE =
  process.env.NEXT_PUBLIC_SG_MCP_URL !== undefined
    ? process.env.NEXT_PUBLIC_SG_MCP_URL
    : "http://127.0.0.1:8080";

const API_KEY_STORAGE_KEY = "sg_spatial_api_key";
const COOKIE_CONSENT_KEY = "sg_cookie_consent";

export function getCookieConsent() {
  if (typeof window === "undefined") return "";
  try {
    const v = window.localStorage.getItem(COOKIE_CONSENT_KEY) || "";
    return v === "accepted" || v === "declined" ? v : "";
  } catch {
    return "";
  }
}

export function setCookieConsent(value) {
  if (typeof window === "undefined") return;
  try {
    if (value === "accepted" || value === "declined") {
      window.localStorage.setItem(COOKIE_CONSENT_KEY, value);
    } else {
      window.localStorage.removeItem(COOKIE_CONSENT_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getStoredApiKey() {
  if (typeof window === "undefined") return "";
  try {
    // Support one-click friend invite links (`https://<app>/?key=sgf_...`):
    // capture the key into localStorage and immediately strip `?key=` from the address bar.
    const params = new URLSearchParams(window.location.search);
    const urlKey = (params.get("key") || "").trim();
    if (urlKey) {
      window.localStorage.setItem(API_KEY_STORAGE_KEY, urlKey);
      params.delete("key");
      const nextSearch = params.toString();
      const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
      window.history.replaceState(null, "", cleanUrl);
      return urlKey;
    }
    return window.localStorage.getItem(API_KEY_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function setStoredApiKey(key) {
  if (typeof window === "undefined") return;
  try {
    const clean = (key || "").trim();
    if (clean) window.localStorage.setItem(API_KEY_STORAGE_KEY, clean);
    else window.localStorage.removeItem(API_KEY_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function buildAuthHeaders(extra = {}) {
  const key = getStoredApiKey();
  return key ? { ...extra, "X-API-Key": key } : { ...extra };
}

const MCP_SOURCE_ID = "sg-mcp-results";
const MCP_ORIGIN_LAYER_ID = "sg-mcp-origin-circle";
const MCP_RESULT_LAYER_ID = "sg-mcp-result-circle";

const TOOL_PREFIX_RE =
  /^(get_footfall_parking_histogram|generate_site_dossier|detect_urban_changes|analyze_commute_shelter|search_places_within_walk_time|estimate_business_footfall|analyze_site_context|search_places_nearby|resolve_sg_entity)\b/i;
const INTENT_PREFIX_RE = /^(histogram|parking|carpark|hourly|dossier|report|scorecard|changes|change|construction|redevelopment|clearing|shelter|sheltered|shade|shaded|commute|footfall|crowd|site|analyze|context)\s+/i;
const WALK_PHRASE_RE =
  /\b(\d+\s*(?:m|meters?|metres?|min|mins|minutes?))\b/i;
const POSTAL_6_RE = /^\d{6}$/;

/**
 * Return true when a query in default SearchBox mode looks like a Singapore MCP spatial query.
 */
export function isMcpSpatialQuery(raw) {
  const q = (raw || "").trim();
  if (q.length < 4) return false;
  if (TOOL_PREFIX_RE.test(q)) return true;
  if (INTENT_PREFIX_RE.test(q)) return true;
  if (POSTAL_6_RE.test(q)) return true;
  if (q.includes(",") && WALK_PHRASE_RE.test(q)) return true;
  if (/\b(within|walk)\b/i.test(q) && WALK_PHRASE_RE.test(q)) return true;
  return false;
}

/**
 * Call our local FastAPI -> MCPServer bridge and normalize results for SearchBox + MapLibre.
 */
export async function runSgMcpQuery(query, signal) {
  const res = await fetch(`${MCP_BRIDGE_BASE}/v1/mcp/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, limit: 10 }),
    signal,
  });

  if (!res.ok) {
    let detail = `MCP bridge error (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson?.detail) detail = errJson.detail;
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }

  const data = await res.json();
  const tool = data.mcp_tool;
  const payload = data.result;

  let origin = null;
  let items = [];
  let summaryBanner = `MCP: ${tool}`;

  if (tool === "search_places_within_walk_time" && payload && typeof payload === "object") {
    origin = {
      name: payload.origin_resolved,
      lat: payload.origin_lat,
      lon: payload.origin_lon,
    };
    summaryBanner = `MCP · ${tool} · ${payload.origin_resolved} (${payload.max_walk_meters}m / ${payload.max_walk_minutes} min)`;
    items = (payload.places || []).map((p) => ({
      isMcp: true,
      gers_id: p.gers_id,
      name: p.primary_name,
      lat: p.lat,
      lon: p.lon,
      type: p.basic_category || "place",
      subtitle: [
        p.walk_meters != null ? `${p.walk_meters}m (${p.walk_minutes} min walk)` : null,
        p.footfall_percentile_score != null ? `Footfall ${p.footfall_percentile_score}th pct` : null,
        p.postal_code ? `S${p.postal_code}` : null,
        p.ura_zoning || null,
      ]
        .filter(Boolean)
        .join(" · "),
      raw: p,
    }));
  } else if (tool === "get_footfall_parking_histogram" && payload && typeof payload === "object") {
    origin = { name: payload.location_resolved, lat: payload.lat, lon: payload.lon };
    const b24 = payload.baseline_24h_summary || {};
    const pm = payload.poll_history_summary || {};
    summaryBanner = `MCP · Footfall & Parking Histogram · ${pm.total_polls ?? 0} live polls · Peak WD ${b24.peak_weekday_hour_sgt ?? "-"}:00 / WE ${b24.peak_weekend_hour_sgt ?? "-"}:00 SGT`;
    const cpDiffs = payload.latest_parking_diffs || [];
    items = [
      {
        isMcp: true,
        name: `${payload.location_resolved} (24h Transit Peak)`,
        lat: payload.lat,
        lon: payload.lon,
        type: "Footfall Histogram",
        subtitle: `Weekday peak ${b24.peak_weekday_hour_sgt}:00 (${(b24.peak_weekday_volume || 0).toLocaleString()}/mo) · Weekend peak ${b24.peak_weekend_hour_sgt}:00 (${(b24.peak_weekend_volume || 0).toLocaleString()}/mo)`,
        raw: payload,
      },
      ...cpDiffs.slice(0, 6).map((c) => ({
        isMcp: true,
        name: `${c.development} (${c.lot_type})`,
        lat: payload.lat,
        lon: payload.lon,
        type: `Δ ${c.lots_delta_vs_prev >= 0 ? "+" : ""}${c.lots_delta_vs_prev} lots`,
        subtitle: `${c.available_lots} lots available (prev ${c.prev_available_lots ?? "-"}) · ${c.distance_m}m · ${c.agency}`,
        raw: c,
      })),
    ];
  } else if (tool === "generate_site_dossier" && payload && typeof payload === "object") {
    origin = { name: payload.location_resolved, lat: payload.lat, lon: payload.lon };
    const sc = payload.executive_scorecard || {};
    const zb = payload.zoning_and_built_form || {};
    const tf = payload.transit_and_event_footfall || {};
    const sh = payload.walk_shelter_and_canopy || {};
    const uc = payload.urban_change_momentum_2024_2026 || {};
    summaryBanner = `MCP · Site Dossier · Score ${sc.overall_site_score ?? "-"}/100 · ${zb.planning_area || ""}`;
    items = [
      {
        isMcp: true,
        name: `${payload.location_resolved} (Score ${sc.overall_site_score}/100)`,
        lat: payload.lat,
        lon: payload.lon,
        type: zb.dominant_ura_zoning || "Site Dossier",
        subtitle: `HDB ~${(zb.estimated_hdb_residents || 0).toLocaleString()} res · Footfall ${tf.avg_footfall_percentile}th pct · Rain Shelter ${sh.rain_sheltered_pct ?? 0}% (${sh.rain_shelter_grade || "-"}) · 24-26 Change ${uc.total_changed_ha_800m ?? 0} ha`,
        raw: payload,
      },
    ];
  } else if (tool === "detect_urban_changes" && payload && typeof payload === "object") {
    summaryBanner = `MCP · ${tool} · ${payload.matched_hotspots ?? 0} hotspots (${payload.total_changed_ha ?? 0} ha · ${payload.total_nearby_acra_25_26 ?? 0} new 25-26 ACRA)`;
    items = (payload.hotspots || []).map((h) => ({
      isMcp: true,
      name: `${h.planning_area} — ${h.subzone}`,
      lat: h.lat,
      lon: h.lon,
      type: `${h.change_type} (${h.confidence_score}%)`,
      subtitle: `${(h.changed_sqm / 10000).toFixed(2)} ha · ${h.ura_zoning || "URA"} · ΔNDBI ${h.delta_ndbi >= 0 ? "+" : ""}${h.delta_ndbi} · ${h.new_acra_companies_300m} new ACRA · ${h.meters_to_mrt}m to ${h.nearest_mrt_exit}`,
      raw: h,
    }));
  } else if (tool === "analyze_commute_shelter" && payload && typeof payload === "object") {
    origin = {
      name: payload.origin_resolved,
      lat: payload.origin_lat,
      lon: payload.origin_lon,
    };
    const rec = payload.recommended_route;
    summaryBanner = `MCP · ${tool} (${payload.weather_mode}) · ${payload.origin_resolved}`;
    const allRoutes = [rec, ...(payload.alternatives || [])].filter(Boolean);
    items = allRoutes.map((rt, idx) => ({
      isMcp: true,
      name: `${idx === 0 ? "★ " : ""}${rt.destination_name}`,
      lat: rt.destination_lat,
      lon: rt.destination_lon,
      type: `Rain ${rt.rain_shelter_grade} · Sun ${rt.sun_comfort_grade}`,
      subtitle: `${rt.total_walk_m}m (${rt.walk_minutes} min) · Rain shelter ${rt.rain_sheltered_pct}% · Tree shade ${rt.tree_shaded_pct}% · Comfort ${rt.combined_comfort_pct}%`,
      raw: rt,
    }));
  } else if (tool === "analyze_site_context" && payload && typeof payload === "object") {
    origin = {
      name: `${payload.planning_area || "Site"} (${payload.radius_meters}m)`,
      lat: payload.lat,
      lon: payload.lon,
    };
    summaryBanner = `MCP · ${tool} · ${payload.planning_area || "Singapore"} (${payload.radius_meters}m)`;
    items = [
      {
        isMcp: true,
        gers_id: `site-${payload.lat}-${payload.lon}`,
        name: `${payload.planning_area || "Site"} / ${payload.subzone || ""}`.trim(),
        lat: payload.lat,
        lon: payload.lon,
        type: "site_context",
        subtitle: [
          `${payload.total_places || 0} places (${payload.acra_verified_places || 0} ACRA)`,
          payload.avg_footfall_percentile != null
            ? `Avg Footfall ${payload.avg_footfall_percentile}th pct`
            : null,
          `${payload.building_count || 0} bldgs`,
          `${payload.bus_stops_within_radius || 0} bus stops`,
        ]
          .filter(Boolean)
          .join(" · "),
        raw: payload,
      },
    ];
  } else if (Array.isArray(payload)) {
    summaryBanner = `MCP · ${tool} (${payload.length} hits)`;
    items = payload.map((p) => ({
      isMcp: true,
      gers_id: p.gers_id,
      name: p.primary_name,
      lat: p.lat,
      lon: p.lon,
      type: p.basic_category || "place",
      subtitle: [
        p.acra_uen ? `UEN ${p.acra_uen}` : null,
        p.sfa_hygiene_grade ? `SFA ${String(p.sfa_hygiene_grade).toUpperCase()}` : null,
        p.footfall_percentile_score != null
          ? `Footfall ${p.footfall_percentile_score}th pct (${Number(
              p.combined_monthly_footfall_catchment || 0
            ).toLocaleString()}/mo)`
          : null,
        p.nearest_mrt_station ? `${p.nearest_mrt_station} (${p.meters_to_mrt}m)` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      raw: p,
    }));
  }

  return { tool, summaryBanner, origin, items };
}

/**
 * Plot MCP origin & result pins directly on MapLibre and smoothly frame them in view.
 */
export function renderMcpResultsOnMap(map, origin, items) {
  if (!map) return;

  const features = [];
  const coords = [];

  if (origin && origin.lat != null && origin.lon != null) {
    coords.push([origin.lon, origin.lat]);
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [origin.lon, origin.lat] },
      properties: { kind: "origin", name: origin.name || "Origin" },
    });
  }

  for (const item of items || []) {
    if (item.lat != null && item.lon != null) {
      coords.push([item.lon, item.lat]);
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [item.lon, item.lat] },
        properties: { kind: "result", name: item.name || "Result" },
      });
    }
  }

  const fc = { type: "FeatureCollection", features };

  if (map.getSource(MCP_SOURCE_ID)) {
    map.getSource(MCP_SOURCE_ID).setData(fc);
  } else {
    map.addSource(MCP_SOURCE_ID, { type: "geojson", data: fc });
  }

  if (!map.getLayer(MCP_ORIGIN_LAYER_ID)) {
    map.addLayer({
      id: MCP_ORIGIN_LAYER_ID,
      type: "circle",
      source: MCP_SOURCE_ID,
      filter: ["==", ["get", "kind"], "origin"],
      paint: {
        "circle-radius": 10,
        "circle-color": "#f43f5e",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 3,
      },
    });
  }

  if (!map.getLayer(MCP_RESULT_LAYER_ID)) {
    map.addLayer({
      id: MCP_RESULT_LAYER_ID,
      type: "circle",
      source: MCP_SOURCE_ID,
      filter: ["==", ["get", "kind"], "result"],
      paint: {
        "circle-radius": 9,
        "circle-color": "#facc15",
        "circle-stroke-color": "#0f172a",
        "circle-stroke-width": 2.5,
      },
    });
  }

  if (coords.length === 1) {
    map.flyTo({ center: coords[0], zoom: 16.2, duration: 700 });
  } else if (coords.length > 1) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of coords) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (maxX - minX < 0.001 && maxY - minY < 0.001) {
      map.flyTo({ center: coords[0], zoom: 16.2, duration: 700 });
    } else {
      map.fitBounds(
        [
          [minX, minY],
          [maxX, maxY],
        ],
        { padding: 110, maxZoom: 16.2, duration: 700 }
      );
    }
  }
}

export function clearMcpResultsFromMap(map) {
  if (!map) return;
  const empty = { type: "FeatureCollection", features: [] };
  if (map.getSource(MCP_SOURCE_ID)) map.getSource(MCP_SOURCE_ID).setData(empty);
  if (map.getSource("sg-chat-route")) map.getSource("sg-chat-route").setData(empty);
  if (map.getSource("sg-chat-circle")) map.getSource("sg-chat-circle").setData(empty);
  if (map.getSource("sg-chat-shelter-zones")) map.getSource("sg-chat-shelter-zones").setData(empty);
  if (map.getSource("sg-chat-analysis-zones")) map.getSource("sg-chat-analysis-zones").setData(empty);
  if (map.__sgLiveState) map.__sgLiveState.hasLive = false;
}

/**
 * Generate a 64-vertex geodesic GeoJSON Polygon circle around [lon, lat] with given radius in meters.
 */
function buildCircleFeatureCollection(circle) {
  if (!circle || circle.lat == null || circle.lon == null || !circle.radius_m) {
    return { type: "FeatureCollection", features: [] };
  }
  const lat = Number(circle.lat);
  const lon = Number(circle.lon);
  const radiusM = Number(circle.radius_m);
  const steps = 64;
  const earthR = 6378137;
  const latRad = (lat * Math.PI) / 180;
  const dLat = (radiusM / earthR) * (180 / Math.PI);
  const dLon = dLat / Math.cos(latRad);

  const ring = [];
  for (let i = 0; i <= steps; i += 1) {
    const theta = (i / steps) * Math.PI * 2;
    ring.push([lon + dLon * Math.cos(theta), lat + dLat * Math.sin(theta)]);
  }
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Polygon", coordinates: [ring] },
        properties: { radius_m: radiusM },
      },
    ],
  };
}

/**
 * Draw crisp Retina 2x Canvas badge icons for POIs, MRT, Bus, Parking, Construction, and Origin.
 */
function createBadgeImageData(kind) {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const cx = size / 2;
  const cy = size / 2;
  const r = 24;

  const BG = {
    origin: "#f43f5e",
    coffee: "#d97706",
    food: "#ea580c",
    mrt: "#0284c7",
    bus: "#0d9488",
    parking: "#4f46e5",
    opportunity: "#059669",
    construction: "#f59e0b",
    solar: "#d97706",
    heat: "#dc2626",
    cool: "#0ea5e9",
    ship: "#1d4ed8",
    place: "#2563eb",
  };
  const fill = BG[kind] || BG.place;

  // Soft outer shadow
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy + 2, r + 2, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0,0,0,0.34)";
  ctx.fill();
  ctx.restore();

  // Badge circle + crisp white border
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();

  // White foreground pictogram
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ffffff";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (kind === "coffee") {
    // Coffee cup + handle + saucer
    ctx.beginPath();
    ctx.roundRect(21, 25, 18, 15, [2, 2, 6, 6]);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(40, 31, 4.5, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(19, 43);
    ctx.lineTo(43, 43);
    ctx.stroke();
    // Steam wisps
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(26, 21);
    ctx.lineTo(26, 17);
    ctx.moveTo(33, 21);
    ctx.lineTo(33, 17);
    ctx.stroke();
  } else if (kind === "food") {
    // Fork (left) + Knife (right)
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(24, 19);
    ctx.lineTo(24, 28);
    ctx.moveTo(28, 19);
    ctx.lineTo(28, 28);
    ctx.moveTo(26, 19);
    ctx.lineTo(26, 44);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(38, 19);
    ctx.lineTo(38, 44);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(38, 19);
    ctx.quadraticCurveTo(43, 24, 38, 32);
    ctx.fill();
  } else if (kind === "mrt") {
    // Train front silhouette + windshield + headlights + rail bars
    ctx.beginPath();
    ctx.roundRect(22, 18, 20, 22, 5);
    ctx.fill();
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(25, 21, 14, 9, 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(26.5, 35, 2.2, 0, Math.PI * 2);
    ctx.arc(37.5, 35, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(24, 41);
    ctx.lineTo(20, 46);
    ctx.moveTo(40, 41);
    ctx.lineTo(44, 46);
    ctx.stroke();
  } else if (kind === "bus") {
    // Bus body + wide window + wheels
    ctx.beginPath();
    ctx.roundRect(20, 20, 24, 20, 4);
    ctx.fill();
    ctx.fillStyle = fill;
    ctx.fillRect(23, 23, 18, 8);
    ctx.beginPath();
    ctx.arc(25, 35.5, 2, 0, Math.PI * 2);
    ctx.arc(39, 35.5, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(22, 40, 4.5, 4);
    ctx.fillRect(37.5, 40, 4.5, 4);
  } else if (kind === "parking") {
    ctx.font = "bold 28px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("P", cx, cy + 2);
  } else if (kind === "opportunity") {
    // 5-point star
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const rad = i % 2 === 0 ? 12.5 : 5.5;
      const ang = (i * Math.PI) / 5 - Math.PI / 2;
      const x = cx + Math.cos(ang) * rad;
      const y = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  } else if (kind === "construction") {
    // Warning triangle + exclamation
    ctx.beginPath();
    ctx.moveTo(cx, 18);
    ctx.lineTo(44, 42);
    ctx.lineTo(20, 42);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = fill;
    ctx.fillRect(30.5, 26, 3, 8);
    ctx.fillRect(30.5, 36.5, 3, 3);
  } else if (kind === "origin") {
    // Target crosshair
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "solar") {
    // Sun core + 8 rays
    ctx.beginPath();
    ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10);
      ctx.lineTo(cx + Math.cos(a) * 14.5, cy + Math.sin(a) * 14.5);
      ctx.stroke();
    }
  } else if (kind === "heat") {
    // Thermometer bulb + stem
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, 19);
    ctx.lineTo(cx, 36);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, 39, 5.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "cool") {
    // Cool oasis leaf/droplet
    ctx.beginPath();
    ctx.moveTo(cx, 18);
    ctx.quadraticCurveTo(43, 30, cx, 44);
    ctx.quadraticCurveTo(21, 30, cx, 18);
    ctx.fill();
  } else if (kind === "ship") {
    // Cargo vessel hull + bridge
    ctx.beginPath();
    ctx.moveTo(20, 34);
    ctx.lineTo(44, 34);
    ctx.lineTo(40, 42);
    ctx.lineTo(24, 42);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(26, 25, 12, 8);
    ctx.fillRect(30, 20, 4, 5);
  } else {
    // Classic map pin teardrop
    ctx.beginPath();
    ctx.arc(cx, 27, 8, Math.PI, 0);
    ctx.lineTo(cx, 44);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(cx, 27, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  return ctx.getImageData(0, 0, size, size);
}

/**
 * Animated pulsing radar beacon for LIVE data points (LTA carparks, live MRT crowd).
 */
function createLivePulseImage(map, rgb) {
  const size = 110;
  return {
    width: size,
    height: size,
    data: new Uint8Array(size * size * 4),
    onAdd() {
      const canvas = document.createElement("canvas");
      canvas.width = this.width;
      canvas.height = this.height;
      this.context = canvas.getContext("2d");
    },
    render() {
      const duration = 1250;
      const t = (performance.now() % duration) / duration;
      const ctx = this.context;
      const cx = this.width / 2;
      const cy = this.height / 2;

      ctx.clearRect(0, 0, this.width, this.height);

      // Expanding outer pulse ring
      const outerR = 14 + (this.width / 2 - 16) * t;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${rgb}, ${(1 - t) * 0.42})`;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = `rgba(${rgb}, ${(1 - t) * 0.85})`;
      ctx.stroke();

      // Secondary staggered ring for crisp blinking cadence
      const t2 = ((performance.now() + duration * 0.5) % duration) / duration;
      const innerR = 14 + (this.width / 2 - 16) * t2;
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${rgb}, ${(1 - t2) * 0.55})`;
      ctx.lineWidth = 2;
      ctx.stroke();

      this.data = ctx.getImageData(0, 0, this.width, this.height).data;
      if (map.__sgLiveState?.hasLive) {
        map.triggerRepaint();
      }
      return true;
    },
  };
}

function ensureChatMapIcons(map) {
  if (typeof document === "undefined") return;
  const kinds = [
    "origin",
    "coffee",
    "food",
    "mrt",
    "bus",
    "parking",
    "opportunity",
    "construction",
    "solar",
    "heat",
    "cool",
    "ship",
    "place",
  ];
  for (const kind of kinds) {
    const imgId = `sg-icon-${kind}`;
    if (!map.hasImage(imgId)) {
      map.addImage(imgId, createBadgeImageData(kind), { pixelRatio: 2 });
    }
  }
  if (!map.hasImage("sg-live-pulse-good")) {
    map.addImage("sg-live-pulse-good", createLivePulseImage(map, "16, 185, 129"), { pixelRatio: 2 });
  }
  if (!map.hasImage("sg-live-pulse-warn")) {
    map.addImage("sg-live-pulse-warn", createLivePulseImage(map, "244, 63, 94"), { pixelRatio: 2 });
  }
}

export async function fetchChatPrompts() {
  const res = await fetch(`${MCP_BRIDGE_BASE}/v1/chat/prompts`, {
    headers: buildAuthHeaders(),
    credentials: "include",
  });
  if (res.status === 401) {
    const err = new Error("Private API key required");
    err.status = 401;
    throw err;
  }
  if (!res.ok) throw new Error(`Failed to load prompts (${res.status})`);
  const data = await res.json();
  return data.prompts || [];
}

export async function fetchChatStatus() {
  const res = await fetch(`${MCP_BRIDGE_BASE}/v1/chat/status`, {
    headers: buildAuthHeaders(),
    credentials: "include",
  });
  if (res.status === 401) return { llm_available: false, auth_required: true };
  if (!res.ok) return { llm_available: false };
  return res.json();
}

export async function fetchUserMemory() {
  const res = await fetch(`${MCP_BRIDGE_BASE}/v1/memory`, {
    headers: buildAuthHeaders(),
    credentials: "include",
  });
  if (!res.ok) return { has_memory: false, preferences: {} };
  return res.json();
}

export async function forgetUserMemory() {
  const res = await fetch(`${MCP_BRIDGE_BASE}/v1/memory`, {
    method: "DELETE",
    headers: buildAuthHeaders(),
    credentials: "include",
  });
  return res.ok;
}

export async function fetchPlaceSuggestions(query, signal) {
  const raw = query || "";
  const trimmed = raw.trim();
  const hasAtTag = /(^|\s)@[^@]*$/.test(raw);
  if (trimmed.length < 2 && !hasAtTag) {
    return { suggestions: [], replace_start: 0 };
  }
  const qs = new URLSearchParams({ q: raw, limit: "6" });
  const res = await fetch(`${MCP_BRIDGE_BASE}/v1/suggest?${qs.toString()}`, {
    headers: buildAuthHeaders(),
    signal,
  });
  if (!res.ok) return { suggestions: [], replace_start: 0 };
  return res.json();
}

export async function runSpatialChat(
  message,
  mode = "auto",
  sessionId = null,
  allowMemory = false,
  clientContext = null,
  weatherMode = null
) {
  const payload = {
    message,
    mode,
    session_id: sessionId,
    allow_memory: Boolean(allowMemory),
  };
  if (clientContext) payload.client_context = clientContext;
  if (weatherMode === "sunny" || weatherMode === "rain") {
    payload.weather_mode = weatherMode;
  }
  const res = await fetch(`${MCP_BRIDGE_BASE}/v1/chat`, {
    method: "POST",
    headers: buildAuthHeaders({ "Content-Type": "application/json" }),
    credentials: allowMemory ? "include" : "omit",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let detail = `Spatial chat error (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) detail = err.detail;
    } catch {
      // ignore
    }
    const thrown = new Error(detail);
    thrown.status = res.status;
    throw thrown;
  }
  return res.json();
}

/**
 * Render chat pins with semantic POI/transit iconography, blinking live beacons,
 * geodesic area circles, and color-coded shelter routes on the live MapLibre canvas.
 */
export function renderChatMapAction(
  map,
  mapAction,
  { rightPadding = 380, bottomPadding = 84, topPadding = 88, leftPadding = 84 } = {}
) {
  if (!map || !mapAction) return;

  ensureChatMapIcons(map);
  if (!map.__sgLiveState) map.__sgLiveState = { hasLive: false };

  const pointFeatures = [];
  const coords = [];
  let anyLive = false;

  if (mapAction.origin && mapAction.origin.lat != null && mapAction.origin.lon != null) {
    coords.push([mapAction.origin.lon, mapAction.origin.lat]);
    pointFeatures.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [mapAction.origin.lon, mapAction.origin.lat] },
      properties: {
        kind: "origin",
        icon: "sg-icon-origin",
        name: mapAction.origin.name || "Origin",
        live: false,
        live_pulse: "",
      },
    });
  }

  for (const pin of mapAction.pins || []) {
    if (pin.lat != null && pin.lon != null) {
      const rawIcon = pin.icon || pin.kind || "place";
      const iconMap = {
        origin: "sg-icon-origin",
        coffee: "sg-icon-coffee",
        food: "sg-icon-food",
        mrt: "sg-icon-mrt",
        destination: "sg-icon-mrt",
        bus: "sg-icon-bus",
        parking: "sg-icon-parking",
        opportunity: "sg-icon-opportunity",
        construction: "sg-icon-construction",
        solar: "sg-icon-solar",
        heat: "sg-icon-heat",
        cool: "sg-icon-cool",
        ship: "sg-icon-ship",
      };
      const isLive = Boolean(pin.live);
      if (isLive) anyLive = true;
      coords.push([pin.lon, pin.lat]);
      pointFeatures.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [pin.lon, pin.lat] },
        properties: {
          kind: pin.kind || "result",
          icon: iconMap[rawIcon] || "sg-icon-place",
          name: pin.name || "Result",
          live: isLive,
          live_pulse: isLive
            ? pin.live_status === "warn"
              ? "sg-live-pulse-warn"
              : "sg-live-pulse-good"
            : "",
        },
      });
    }
  }

  map.__sgLiveState.hasLive = anyLive;

  // 1. Geodesic Area Circle around queried POI / locality / catchment
  const circleFc = buildCircleFeatureCollection(mapAction.circle);
  if (map.getSource("sg-chat-circle")) {
    map.getSource("sg-chat-circle").setData(circleFc);
  } else {
    map.addSource("sg-chat-circle", { type: "geojson", data: circleFc });
  }
  if (!map.getLayer("sg-chat-circle-fill")) {
    map.addLayer({
      id: "sg-chat-circle-fill",
      type: "fill",
      source: "sg-chat-circle",
      paint: {
        "fill-color": "#33b5e5",
        "fill-opacity": 0.11,
      },
    });
  }
  if (!map.getLayer("sg-chat-circle-outline")) {
    map.addLayer({
      id: "sg-chat-circle-outline",
      type: "line",
      source: "sg-chat-circle",
      paint: {
        "line-color": "#33b5e5",
        "line-width": 2.4,
        "line-dasharray": [3, 2],
        "line-opacity": 0.9,
      },
    });
  }

  for (const feat of circleFc.features || []) {
    for (const pt of feat?.geometry?.coordinates?.[0] || []) {
      coords.push(pt);
    }
  }

  // 1b. Thematic Analysis Polygon Overlays (UHI 200m Thermal Grid, Solar Rooftops, Maritime Anchorages)
  const analysisFc = mapAction.analysis_polygons_geojson || {
    type: "FeatureCollection",
    features: [],
  };
  if (map.getSource("sg-chat-analysis-zones")) {
    map.getSource("sg-chat-analysis-zones").setData(analysisFc);
  } else {
    map.addSource("sg-chat-analysis-zones", { type: "geojson", data: analysisFc });
  }
  if (!map.getLayer("sg-chat-analysis-fill")) {
    map.addLayer({
      id: "sg-chat-analysis-fill",
      type: "fill",
      source: "sg-chat-analysis-zones",
      paint: {
        "fill-color": ["coalesce", ["get", "fill_color"], "#f59e0b"],
        "fill-opacity": ["coalesce", ["get", "fill_opacity"], 0.45],
      },
    });
  }
  if (!map.getLayer("sg-chat-analysis-outline")) {
    map.addLayer({
      id: "sg-chat-analysis-outline",
      type: "line",
      source: "sg-chat-analysis-zones",
      paint: {
        "line-color": ["coalesce", ["get", "outline_color"], "#ffffff"],
        "line-width": 1.35,
        "line-opacity": ["coalesce", ["get", "outline_opacity"], 0.9],
      },
    });
  }
  for (const feat of analysisFc.features || []) {
    const geom = feat?.geometry;
    if (!geom) continue;
    if (geom.type === "Polygon") {
      for (const pt of geom.coordinates?.[0] || []) coords.push(pt);
    } else if (geom.type === "MultiPolygon") {
      for (const poly of geom.coordinates || []) {
        for (const pt of poly?.[0] || []) coords.push(pt);
      }
    }
  }

  // 2. Covered Walkway Roof Polygons & Tree-Shaded Canopy Zone Polygons along the walk
  const zoneFc = mapAction.shelter_overlays_geojson || { type: "FeatureCollection", features: [] };
  if (map.getSource("sg-chat-shelter-zones")) {
    map.getSource("sg-chat-shelter-zones").setData(zoneFc);
  } else {
    map.addSource("sg-chat-shelter-zones", { type: "geojson", data: zoneFc });
  }
  if (!map.getLayer("sg-chat-shelter-zones-fill")) {
    map.addLayer({
      id: "sg-chat-shelter-zones-fill",
      type: "fill",
      source: "sg-chat-shelter-zones",
      paint: {
        "fill-color": [
          "match",
          ["get", "zone_type"],
          "covered_linkway", "#065f46",
          "covered_corridor", "#047857",
          "tree_shade_zone", "#bef264",
          "#065f46",
        ],
        "fill-opacity": [
          "match",
          ["get", "zone_type"],
          "covered_linkway", 0.56,
          "covered_corridor", 0.34,
          "tree_shade_zone", 0.42,
          0.35,
        ],
      },
    });
  }
  if (!map.getLayer("sg-chat-shelter-zones-outline")) {
    map.addLayer({
      id: "sg-chat-shelter-zones-outline",
      type: "line",
      source: "sg-chat-shelter-zones",
      paint: {
        "line-color": [
          "match",
          ["get", "zone_type"],
          "tree_shade_zone", "#84cc16",
          "#022c22",
        ],
        "line-width": [
          "match",
          ["get", "zone_type"],
          "covered_linkway", 2.0,
          1.2,
        ],
        "line-opacity": 0.9,
      },
    });
  }

  // 2b. Color-coded walk shelter / shade route polyline (Dark Forest Green vs Bright Light Leaf Green)
  const routeFc = mapAction.route_geojson || { type: "FeatureCollection", features: [] };
  if (map.getSource("sg-chat-route")) {
    map.getSource("sg-chat-route").setData(routeFc);
  } else {
    map.addSource("sg-chat-route", { type: "geojson", data: routeFc });
  }

  if (!map.getLayer("sg-chat-route-casing")) {
    map.addLayer({
      id: "sg-chat-route-casing",
      type: "line",
      source: "sg-chat-route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#ffffff", "line-width": 10, "line-opacity": 0.94 },
    });
  }

  if (!map.getLayer("sg-chat-route-line")) {
    map.addLayer({
      id: "sg-chat-route-line",
      type: "line",
      source: "sg-chat-route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-width": 6,
        "line-color": [
          "match",
          ["get", "segment_type"],
          "rain_sheltered", "#065f46",
          "tree_shaded", "#a3e635",
          "traffic_smooth", "#16a34a",
          "traffic_moderate", "#f59e0b",
          "traffic_heavy", "#dc2626",
          "#e11d48",
        ],
      },
    });
  }

  for (const feat of routeFc.features || []) {
    if (feat?.geometry?.type === "LineString") {
      for (const pt of feat.geometry.coordinates || []) {
        coords.push(pt);
      }
    }
  }

  // 3. Points source + Live Blinking Pulse layer + Semantic Icon Symbol layer
  const pointFc = { type: "FeatureCollection", features: pointFeatures };
  if (map.getSource(MCP_SOURCE_ID)) {
    map.getSource(MCP_SOURCE_ID).setData(pointFc);
  } else {
    map.addSource(MCP_SOURCE_ID, { type: "geojson", data: pointFc });
  }

  // Remove legacy plain circle layers if previously mounted
  if (map.getLayer(MCP_ORIGIN_LAYER_ID)) map.removeLayer(MCP_ORIGIN_LAYER_ID);
  if (map.getLayer(MCP_RESULT_LAYER_ID)) map.removeLayer(MCP_RESULT_LAYER_ID);

  if (!map.getLayer("sg-chat-live-pulse")) {
    map.addLayer({
      id: "sg-chat-live-pulse",
      type: "symbol",
      source: MCP_SOURCE_ID,
      filter: ["==", ["get", "live"], true],
      layout: {
        "icon-image": ["get", "live_pulse"],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-size": 1.0,
      },
    });
  }

  if (!map.getLayer("sg-chat-icons")) {
    map.addLayer({
      id: "sg-chat-icons",
      type: "symbol",
      source: MCP_SOURCE_ID,
      layout: {
        "icon-image": ["get", "icon"],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-size": [
          "case",
          ["==", ["get", "kind"], "origin"], 1.08,
          0.92,
        ],
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans SemiCondensed Bold"],
        "text-size": 11,
        "text-offset": [0, 1.55],
        "text-anchor": "top",
        "text-optional": true,
        "text-max-width": 12,
      },
      paint: {
        "text-color": "#f8fafc",
        "text-halo-color": "rgba(15, 23, 42, 0.92)",
        "text-halo-width": 1.6,
      },
    });
  }

  if (anyLive) map.triggerRepaint();

  const hasRoute = (routeFc.features || []).length > 0;
  const isNarrow = typeof window !== "undefined" && window.innerWidth < 768;
  const padding = isNarrow
    ? {
        top: Math.min(topPadding, 76),
        left: 28,
        bottom: Math.max(bottomPadding, 150),
        right: 28,
      }
    : {
        top: topPadding,
        left: leftPadding,
        bottom: bottomPadding,
        right: hasRoute ? rightPadding + 56 : rightPadding,
      };
  if (coords.length > 1) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of coords) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (maxX - minX < 0.0008 && maxY - minY < 0.0008) {
      map.flyTo({ center: coords[0], zoom: mapAction.zoom || 16.2, padding, duration: 750 });
    } else {
      map.fitBounds([[minX, minY], [maxX, maxY]], { padding, maxZoom: 16.5, duration: 750 });
    }
  } else if (mapAction.center) {
    map.flyTo({ center: mapAction.center, zoom: mapAction.zoom || 16.0, padding, duration: 750 });
  }
}

/**
 * Submit user feedback (and optional page screenshot data URL) to FastAPI `POST /v1/feedback`.
 */
export async function submitUserFeedback(payload) {
  const res = await fetch(`${MCP_BRIDGE_BASE}/v1/feedback`, {
    method: "POST",
    headers: buildAuthHeaders({ "Content-Type": "application/json" }),
    credentials: "include",
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    let detail = `Failed to save feedback (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson?.detail) detail = errJson.detail;
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }
  return res.json();
}
