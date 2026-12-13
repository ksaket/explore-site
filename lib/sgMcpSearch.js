/**
 * Browser client for our local Singapore Spatial MCP bridge (http://127.0.0.1:8080/v1/mcp/query).
 * Detects spatial/MCP queries typed into the Overture Explorer search bar, dispatches them
 * through MCPServer, and plots origin + result pins directly onto the MapLibre canvas.
 */

const MCP_BRIDGE_BASE =
  process.env.NEXT_PUBLIC_SG_MCP_URL || "http://127.0.0.1:8080";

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
  if (map.getSource(MCP_SOURCE_ID)) {
    map.getSource(MCP_SOURCE_ID).setData({ type: "FeatureCollection", features: [] });
  }
  if (map.getSource("sg-chat-route")) {
    map.getSource("sg-chat-route").setData({ type: "FeatureCollection", features: [] });
  }
}

export async function fetchChatPrompts() {
  const res = await fetch(`${MCP_BRIDGE_BASE}/v1/chat/prompts`);
  if (!res.ok) throw new Error(`Failed to load prompts (${res.status})`);
  const data = await res.json();
  return data.prompts || [];
}

export async function fetchChatStatus() {
  const res = await fetch(`${MCP_BRIDGE_BASE}/v1/chat/status`);
  if (!res.ok) return { llm_available: false };
  return res.json();
}

export async function runSpatialChat(message, mode = "auto") {
  const res = await fetch(`${MCP_BRIDGE_BASE}/v1/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, mode }),
  });
  if (!res.ok) {
    let detail = `Spatial chat error (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) detail = err.detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return res.json();
}

/**
 * Render chat pins (origin, destination, opportunity, construction) & color-coded shelter routes
 * directly onto the live MapLibre canvas, framing inside the unobstructed left map area.
 */
export function renderChatMapAction(map, mapAction, { rightPadding = 400 } = {}) {
  if (!map || !mapAction) return;

  const pointFeatures = [];
  const coords = [];

  if (mapAction.origin && mapAction.origin.lat != null && mapAction.origin.lon != null) {
    coords.push([mapAction.origin.lon, mapAction.origin.lat]);
    pointFeatures.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [mapAction.origin.lon, mapAction.origin.lat] },
      properties: { kind: "origin", name: mapAction.origin.name || "Origin" },
    });
  }

  for (const pin of mapAction.pins || []) {
    if (pin.lat != null && pin.lon != null) {
      coords.push([pin.lon, pin.lat]);
      pointFeatures.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [pin.lon, pin.lat] },
        properties: { kind: pin.kind || "result", name: pin.name || "Result" },
      });
    }
  }

  const pointFc = { type: "FeatureCollection", features: pointFeatures };
  if (map.getSource(MCP_SOURCE_ID)) {
    map.getSource(MCP_SOURCE_ID).setData(pointFc);
  } else {
    map.addSource(MCP_SOURCE_ID, { type: "geojson", data: pointFc });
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
      filter: ["!=", ["get", "kind"], "origin"],
      paint: {
        "circle-radius": 10,
        "circle-color": [
          "match",
          ["get", "kind"],
          "opportunity", "#10b981",
          "construction", "#f97316",
          "destination", "#38bdf8",
          "#facc15",
        ],
        "circle-stroke-color": "#0f172a",
        "circle-stroke-width": 2.5,
      },
    });
  }

  // Color-coded walk shelter / shade route polyline (Emerald = Rain Sheltered, Lime = Tree Shaded, Coral = Exposed)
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
      paint: { "line-color": "#0f172a", "line-width": 9, "line-opacity": 0.75 },
    });
  }

  if (!map.getLayer("sg-chat-route-line")) {
    map.addLayer({
      id: "sg-chat-route-line",
      type: "line",
      source: "sg-chat-route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-width": 5.5,
        "line-color": [
          "match",
          ["get", "segment_type"],
          "rain_sheltered", "#10b981",
          "tree_shaded", "#84cc16",
          "#f43f5e",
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

  const padding = { top: 90, left: 90, bottom: 90, right: rightPadding };
  if (coords.length > 1) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of coords) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (maxX - minX < 0.001 && maxY - minY < 0.001) {
      map.flyTo({ center: coords[0], zoom: mapAction.zoom || 16.0, padding, duration: 750 });
    } else {
      map.fitBounds([[minX, minY], [maxX, maxY]], { padding, maxZoom: 16.2, duration: 750 });
    }
  } else if (mapAction.center) {
    map.flyTo({ center: mapAction.center, zoom: mapAction.zoom || 15.5, padding, duration: 750 });
  }
}
