/**
 * 60 FPS Animated Transit Tap-In / Tap-Out Flow Arcs for MapLibre GL JS.
 *
 * Visualizes real LTA DataMall PV/Train + PV/Bus hourly volumes around any Singapore location:
 *   - Emerald (#10B981) curved arcs + beads flowing NODE -> PLACE  = Tap-Out (Arrivals / Inflow)
 *   - Amber-Coral (#F97316) curved arcs + beads flowing PLACE -> NODE = Tap-In (Departures / Outflow)
 *   - Proportional breathing transit station & bus stop circles colored by net surge direction.
 */

import { MCP_BRIDGE_BASE, buildAuthHeaders } from "@/lib/sgMcpSearch";

export const FLOW_ARCS_SOURCE_ID = "sg-transit-flow-arcs";
export const FLOW_NODES_SOURCE_ID = "sg-transit-flow-nodes";
export const FLOW_PARTICLES_SOURCE_ID = "sg-transit-flow-particles";

export const FLOW_ARCS_GLOW_LAYER_ID = "sg-transit-flow-arcs-glow";
export const FLOW_ARCS_LINE_LAYER_ID = "sg-transit-flow-arcs-line";
export const FLOW_PARTICLES_GLOW_LAYER_ID = "sg-transit-flow-particles-glow";
export const FLOW_PARTICLES_CORE_LAYER_ID = "sg-transit-flow-particles-core";
export const FLOW_NODES_HALO_LAYER_ID = "sg-transit-flow-nodes-halo";
export const FLOW_NODES_CIRCLE_LAYER_ID = "sg-transit-flow-nodes-circle";
export const FLOW_NODES_LABEL_LAYER_ID = "sg-transit-flow-nodes-label";

const ALL_FLOW_LAYER_IDS = [
  FLOW_ARCS_GLOW_LAYER_ID,
  FLOW_ARCS_LINE_LAYER_ID,
  FLOW_PARTICLES_GLOW_LAYER_ID,
  FLOW_PARTICLES_CORE_LAYER_ID,
  FLOW_NODES_HALO_LAYER_ID,
  FLOW_NODES_CIRCLE_LAYER_ID,
  FLOW_NODES_LABEL_LAYER_ID,
];

const EMPTY_FC = { type: "FeatureCollection", features: [] };

export function isWeekendDay(dayOfWeek) {
  return dayOfWeek === "Sat" || dayOfWeek === "Sun";
}

const VALID_SGT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * Return the real current Singapore (Asia/Singapore, UTC+8) hour (0..23) and 3-letter weekday.
 */
export function getCurrentSgtTime(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Singapore",
      weekday: "short",
      hour: "numeric",
      hour12: false,
    }).formatToParts(now);
    const wk = parts.find((p) => p.type === "weekday")?.value || "Wed";
    const hrRaw = parseInt(parts.find((p) => p.type === "hour")?.value ?? "12", 10);
    // Intl hour12:false can emit 24 at midnight in some engines -> normalize to 0..23
    const hour = Number.isFinite(hrRaw) ? hrRaw % 24 : 12;
    const dayOfWeek = VALID_SGT_DAYS.includes(wk) ? wk : "Wed";
    return { hour, dayOfWeek };
  } catch {
    // Fallback UTC+8 arithmetic
    const sgtMs = now.getTime() + 8 * 3600 * 1000;
    const d = new Date(sgtMs);
    const jsDay = d.getUTCDay(); // 0=Sun..6=Sat
    return {
      hour: d.getUTCHours(),
      dayOfWeek: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][jsDay],
    };
  }
}

export function getDayBucket(dayOfWeek) {
  return isWeekendDay(dayOfWeek) ? "weekend" : "weekday";
}

/**
 * Convert monthly LTA baseline volume to an intuitive average single-day hourly flow
 * (~21 weekdays/mo, ~9 weekend+PH days/mo) for crisp map labels while preserving exact ratios.
 */
export function monthlyToAvgDaily(vol, dayOfWeek) {
  const divisor = isWeekendDay(dayOfWeek) ? 9 : 21;
  return Math.round((Number(vol) || 0) / divisor);
}

export function formatCompactCount(n) {
  const v = Number(n) || 0;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 10_000) return `${Math.round(v / 1000)}k`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return String(Math.round(v));
}

export async function fetchTransitFlows({
  lat,
  lon,
  location = null,
  radiusMeters = 900,
  signal,
} = {}) {
  const qs = new URLSearchParams({ radius_meters: String(radiusMeters) });
  if (lat != null && lon != null) {
    qs.set("lat", String(Number(lat).toFixed(6)));
    qs.set("lon", String(Number(lon).toFixed(6)));
  } else if (location) {
    qs.set("location", location);
  }
  const res = await fetch(`${MCP_BRIDGE_BASE}/v1/flows/transit?${qs.toString()}`, {
    headers: buildAuthHeaders(),
    signal,
  });
  if (!res.ok) {
    let detail = `Transit flow request failed (${res.status})`;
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
 * Sample a smooth quadratic Bezier arc between [lon1, lat1] and [lon2, lat2].
 * `curveSign` (+1 or -1) bends arrival and departure ribbons symmetrically apart.
 */
function buildBezierArc(start, end, curveSign = 1, curvature = 0.22, steps = 24) {
  const [x1, y1] = start;
  const [x2, y2] = end;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.00018) return null; // skip degenerate <20m self-loop

  // Perpendicular normal scaled by curvature
  const nx = (-dy / dist) * dist * curvature * curveSign;
  const ny = (dx / dist) * dist * curvature * curveSign;
  const cx = (x1 + x2) / 2 + nx;
  const cy = (y1 + y2) / 2 + ny;

  const coords = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const px = inv * inv * x1 + 2 * inv * t * cx + t * t * x2;
    const py = inv * inv * y1 + 2 * inv * t * cy + t * t * y2;
    coords.push([px, py]);
  }
  return { coords, p0: start, p1: [cx, cy], p2: end };
}

function evalBezier(arc, t) {
  const inv = 1 - t;
  return [
    inv * inv * arc.p0[0] + 2 * inv * t * arc.p1[0] + t * t * arc.p2[0],
    inv * inv * arc.p0[1] + 2 * inv * t * arc.p1[1] + t * t * arc.p2[1],
  ];
}

function ensureFlowLayers(map) {
  if (!map.getSource(FLOW_ARCS_SOURCE_ID)) {
    map.addSource(FLOW_ARCS_SOURCE_ID, { type: "geojson", data: EMPTY_FC });
  }
  if (!map.getSource(FLOW_PARTICLES_SOURCE_ID)) {
    map.addSource(FLOW_PARTICLES_SOURCE_ID, { type: "geojson", data: EMPTY_FC });
  }
  if (!map.getSource(FLOW_NODES_SOURCE_ID)) {
    map.addSource(FLOW_NODES_SOURCE_ID, { type: "geojson", data: EMPTY_FC });
  }

  // Insert below chat icons if present so origin pin stays crisp on top
  const beforeIcons = map.getLayer("sg-chat-icons") ? "sg-chat-icons" : undefined;

  if (!map.getLayer(FLOW_ARCS_GLOW_LAYER_ID)) {
    map.addLayer(
      {
        id: FLOW_ARCS_GLOW_LAYER_ID,
        type: "line",
        source: FLOW_ARCS_SOURCE_ID,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["+", ["get", "width"], 5],
          "line-opacity": ["*", ["get", "opacity"], 0.24],
          "line-blur": 4,
        },
      },
      beforeIcons
    );
  }

  if (!map.getLayer(FLOW_ARCS_LINE_LAYER_ID)) {
    map.addLayer(
      {
        id: FLOW_ARCS_LINE_LAYER_ID,
        type: "line",
        source: FLOW_ARCS_SOURCE_ID,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["get", "width"],
          "line-opacity": ["get", "opacity"],
        },
      },
      beforeIcons
    );
  }

  if (!map.getLayer(FLOW_PARTICLES_GLOW_LAYER_ID)) {
    map.addLayer(
      {
        id: FLOW_PARTICLES_GLOW_LAYER_ID,
        type: "circle",
        source: FLOW_PARTICLES_SOURCE_ID,
        paint: {
          "circle-radius": ["get", "glow_radius"],
          "circle-color": ["get", "color"],
          "circle-opacity": 0.42,
          "circle-blur": 0.65,
        },
      },
      beforeIcons
    );
  }

  if (!map.getLayer(FLOW_PARTICLES_CORE_LAYER_ID)) {
    map.addLayer(
      {
        id: FLOW_PARTICLES_CORE_LAYER_ID,
        type: "circle",
        source: FLOW_PARTICLES_SOURCE_ID,
        paint: {
          "circle-radius": ["get", "radius"],
          "circle-color": "#FFFFFF",
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-width": 1.6,
          "circle-opacity": 0.96,
        },
      },
      beforeIcons
    );
  }

  if (!map.getLayer(FLOW_NODES_HALO_LAYER_ID)) {
    map.addLayer(
      {
        id: FLOW_NODES_HALO_LAYER_ID,
        type: "circle",
        source: FLOW_NODES_SOURCE_ID,
        paint: {
          "circle-radius": ["+", ["get", "radius"], 6],
          "circle-color": ["get", "color"],
          "circle-opacity": 0.2,
          "circle-blur": 0.4,
        },
      },
      beforeIcons
    );
  }

  if (!map.getLayer(FLOW_NODES_CIRCLE_LAYER_ID)) {
    map.addLayer(
      {
        id: FLOW_NODES_CIRCLE_LAYER_ID,
        type: "circle",
        source: FLOW_NODES_SOURCE_ID,
        paint: {
          "circle-radius": ["get", "radius"],
          "circle-color": ["get", "color"],
          "circle-stroke-color": "#FFFFFF",
          "circle-stroke-width": 2,
          "circle-opacity": 0.92,
        },
      },
      beforeIcons
    );
  }

  if (!map.getLayer(FLOW_NODES_LABEL_LAYER_ID)) {
    map.addLayer(
      {
        id: FLOW_NODES_LABEL_LAYER_ID,
        type: "symbol",
        source: FLOW_NODES_SOURCE_ID,
        layout: {
          "text-field": ["get", "label"],
          "text-font": ["Noto Sans SemiCondensed Bold"],
          "text-size": 10.5,
          "text-offset": [0, 1.45],
          "text-anchor": "top",
          "text-optional": true,
          "text-max-width": 13,
        },
        paint: {
          "text-color": "#1D1D1F",
          "text-halo-color": "rgba(255, 255, 255, 0.94)",
          "text-halo-width": 1.8,
        },
      },
      beforeIcons
    );
  }

  for (const id of ALL_FLOW_LAYER_IDS) {
    if (map.getLayer(id)) {
      map.setLayoutProperty(id, "visibility", "visible");
    }
  }
}

export function stopTransitFlowAnimation(map) {
  if (!map || !map.__sgFlowAnim) return;
  if (map.__sgFlowAnim.rafId) {
    cancelAnimationFrame(map.__sgFlowAnim.rafId);
  }
  map.__sgFlowAnim = null;
}

/**
 * Render curved Tap-In (Departure) & Tap-Out (Arrival) flow arcs + proportional node circles
 * and smoothly animate flowing commuter particles along each arc at 60 FPS.
 */
export function renderTransitFlows(
  map,
  flowData,
  {
    hour = 18,
    dayOfWeek = "Fri",
    flowFilter = "both", // "both" | "inflow" | "outflow"
    isDark = false,
  } = {}
) {
  if (!map || !flowData?.origin || !Array.isArray(flowData.nodes)) return;

  ensureFlowLayers(map);

  // Update label halo for dark vs light mode
  if (map.getLayer(FLOW_NODES_LABEL_LAYER_ID)) {
    map.setPaintProperty(
      FLOW_NODES_LABEL_LAYER_ID,
      "text-color",
      isDark ? "#F5F5F7" : "#1D1D1F"
    );
    map.setPaintProperty(
      FLOW_NODES_LABEL_LAYER_ID,
      "text-halo-color",
      isDark ? "rgba(24, 24, 28, 0.92)" : "rgba(255, 255, 255, 0.94)"
    );
  }

  const bucket = getDayBucket(dayOfWeek);
  const hr = Math.max(0, Math.min(23, Math.round(hour)));
  const originCoord = [flowData.origin.lon, flowData.origin.lat];

  // Find max node hourly volume across the 24h profile so thickness stays consistently scaled as you scrub!
  let globalMaxVol = 1;
  for (const node of flowData.nodes) {
    const arrIn = node[bucket]?.in || [];
    const arrOut = node[bucket]?.out || [];
    for (let h = 0; h < 24; h++) {
      const m = Math.max(arrIn[h] || 0, arrOut[h] || 0);
      if (m > globalMaxVol) globalMaxVol = m;
    }
  }

  const arcFeatures = [];
  const nodeFeatures = [];
  const animatedTracks = [];

  for (const node of flowData.nodes) {
    if (node.lat == null || node.lon == null) continue;
    const tapIn = Number(node[bucket]?.in?.[hr] || 0);
    const tapOut = Number(node[bucket]?.out?.[hr] || 0);
    const total = tapIn + tapOut;
    const nodeCoord = [node.lon, node.lat];

    // sqrt scaling keeps busy bus stops visible alongside massive MRT interchanges
    const normIn = Math.sqrt(tapIn / globalMaxVol);
    const normOut = Math.sqrt(tapOut / globalMaxVol);
    const normTot = Math.sqrt(total / (globalMaxVol * 1.6));

    const isNetInflow = tapOut >= tapIn;
    const nodeColor =
      flowFilter === "inflow"
        ? "#10B981"
        : flowFilter === "outflow"
        ? "#F97316"
        : isNetInflow
        ? "#10B981"
        : "#F97316";

    const dailyTotal = monthlyToAvgDaily(total, dayOfWeek);
    const shortName =
      node.node_type === "mrt"
        ? `${node.name.replace(/ Mrt$/i, "")} (${node.code})`
        : node.name;

    nodeFeatures.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: nodeCoord },
      properties: {
        id: node.id,
        node_type: node.node_type,
        color: nodeColor,
        radius: Math.max(
          node.node_type === "mrt" ? 6.5 : 4.2,
          Math.min(18, 4.5 + normTot * 14)
        ),
        label:
          dailyTotal > 0 && (node.node_type === "mrt" || normTot > 0.24)
            ? `${shortName} · ${formatCompactCount(dailyTotal)}/hr`
            : "",
        tap_in: tapIn,
        tap_out: tapOut,
      },
    });

    // 1. Arrival Arc (Tap-Out: Node -> Origin Place) — Emerald
    if ((flowFilter === "both" || flowFilter === "inflow") && tapOut > 0) {
      const arc = buildBezierArc(nodeCoord, originCoord, 1, 0.22);
      if (arc) {
        const width = Math.max(1.4, Math.min(8.2, 1.4 + normOut * 6.8));
        const opacity = Math.max(0.35, Math.min(0.92, 0.35 + normOut * 0.57));
        arcFeatures.push({
          type: "Feature",
          geometry: { type: "LineString", coordinates: arc.coords },
          properties: {
            flow_type: "inflow",
            color: "#10B981",
            width,
            opacity,
            volume: tapOut,
          },
        });
        animatedTracks.push({
          arc,
          color: "#10B981",
          count: Math.max(1, Math.min(4, Math.round(1 + normOut * 3))),
          speed: 0.24 + normOut * 0.36,
          radius: Math.max(2.4, Math.min(4.8, 2.3 + normOut * 2.4)),
          phaseOffset: (animatedTracks.length * 0.19) % 1,
        });
      }
    }

    // 2. Departure Arc (Tap-In: Origin Place -> Node) — Amber-Coral
    if ((flowFilter === "both" || flowFilter === "outflow") && tapIn > 0) {
      const arc = buildBezierArc(originCoord, nodeCoord, 1, 0.22);
      if (arc) {
        const width = Math.max(1.4, Math.min(8.2, 1.4 + normIn * 6.8));
        const opacity = Math.max(0.35, Math.min(0.92, 0.35 + normIn * 0.57));
        arcFeatures.push({
          type: "Feature",
          geometry: { type: "LineString", coordinates: arc.coords },
          properties: {
            flow_type: "outflow",
            color: "#F97316",
            width,
            opacity,
            volume: tapIn,
          },
        });
        animatedTracks.push({
          arc,
          color: "#F97316",
          count: Math.max(1, Math.min(4, Math.round(1 + normIn * 3))),
          speed: 0.24 + normIn * 0.36,
          radius: Math.max(2.4, Math.min(4.8, 2.3 + normIn * 2.4)),
          phaseOffset: (animatedTracks.length * 0.27 + 0.5) % 1,
        });
      }
    }
  }

  map.getSource(FLOW_ARCS_SOURCE_ID).setData({
    type: "FeatureCollection",
    features: arcFeatures,
  });
  map.getSource(FLOW_NODES_SOURCE_ID).setData({
    type: "FeatureCollection",
    features: nodeFeatures,
  });

  // Update active tracks in-place or start the 60 FPS particle loop
  if (!map.__sgFlowAnim) {
    const state = { tracks: animatedTracks, rafId: null, lastFrame: 0 };
    map.__sgFlowAnim = state;

    const tick = (ts) => {
      if (!map.__sgFlowAnim || map.__sgFlowAnim !== state) return;
      // Throttle to ~30fps for buttery smooth visuals with minimal CPU usage
      if (ts - state.lastFrame >= 32) {
        state.lastFrame = ts;
        const sec = ts / 1000;
        const ptFeatures = [];
        for (const tr of state.tracks) {
          for (let i = 0; i < tr.count; i++) {
            const t = (sec * tr.speed + tr.phaseOffset + i / tr.count) % 1;
            const coord = evalBezier(tr.arc, t);
            ptFeatures.push({
              type: "Feature",
              geometry: { type: "Point", coordinates: coord },
              properties: {
                color: tr.color,
                radius: tr.radius,
                glow_radius: tr.radius + 4.5,
              },
            });
          }
        }
        const src = map.getSource(FLOW_PARTICLES_SOURCE_ID);
        if (src) {
          src.setData({ type: "FeatureCollection", features: ptFeatures });
        }
      }
      state.rafId = requestAnimationFrame(tick);
    };

    state.rafId = requestAnimationFrame(tick);
  } else {
    map.__sgFlowAnim.tracks = animatedTracks;
  }
}

export function clearTransitFlows(map) {
  if (!map) return;
  stopTransitFlowAnimation(map);
  for (const srcId of [FLOW_ARCS_SOURCE_ID, FLOW_NODES_SOURCE_ID, FLOW_PARTICLES_SOURCE_ID]) {
    if (map.getSource(srcId)) {
      map.getSource(srcId).setData(EMPTY_FC);
    }
  }
  for (const id of ALL_FLOW_LAYER_IDS) {
    if (map.getLayer(id)) {
      map.setLayoutProperty(id, "visibility", "none");
    }
  }
}
