/**
 * Singapore Spatial Overlays for Overture Explorer:
 *  1. Local Conflated Places (ACRA/SFA/URA) & LTA MRT Exits GeoJSON overlays
 *  2. Neutral 3D fill-extrusion buildings over Overture's `buildings` PMTiles source
 *     with Singapore height fallback (`coalesce(height, num_floors * 3.4, 10.2)`)
 *  3. Weather-aware directional lighting (`sunny` vs `rain`)
 *  4. Live pgRouting walk-time isochrone polygons (`5 / 10 / 15 min`)
 */

import { MCP_BRIDGE_BASE, buildAuthHeaders } from "@/lib/sgMcpSearch";

export const SG_PLACES_SOURCE_ID = "sg-conflated-places";
export const SG_MRT_SOURCE_ID = "sg-mrt-exits";

export const SG_PLACES_LAYER_ID = "sg-conflated-places-circle";
export const SG_MRT_LAYER_ID = "sg-mrt-exits-circle";

export const SG_3D_BUILDINGS_LAYER_ID = "sg-3d-buildings-extrusion";

export const SG_ISOCHRONE_SOURCE_ID = "sg-walk-isochrones";
export const SG_ISOCHRONE_FILL_LAYER_ID = "sg-walk-isochrones-fill";
export const SG_ISOCHRONE_LINE_LAYER_ID = "sg-walk-isochrones-line";
export const SG_ISOCHRONE_PIN_SOURCE_ID = "sg-walk-isochrone-origin";
export const SG_ISOCHRONE_PIN_LAYER_ID = "sg-walk-isochrone-origin-circle";

export const SG_OVERLAY_LAYER_IDS = [SG_PLACES_LAYER_ID, SG_MRT_LAYER_ID];

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
const PLACES_URL = `${basePath}/local-overlays/sg_conflated_places.geojson`;
const MRT_URL = `${basePath}/local-overlays/sg_mrt_exits.geojson`;

let availabilityPromise = null;

export function checkSgOverlaysAvailable() {
  if (!availabilityPromise) {
    availabilityPromise = fetch(PLACES_URL, { method: "HEAD" })
      .then((res) => res.ok)
      .catch(() => false);
  }
  return availabilityPromise;
}

export function buildPlacesFilter(filterTier) {
  switch (filterTier) {
    case "acra_sfa":
      return ["==", ["get", "match_tier"], "acra_sfa"];
    case "acra":
      return ["in", ["get", "match_tier"], ["literal", ["acra", "acra_sfa"]]];
    case "sfa":
      return ["in", ["get", "match_tier"], ["literal", ["sfa", "acra_sfa"]]];
    case "grade_a":
      return ["==", ["get", "sfa_hygiene_grade"], "a"];
    default:
      return null;
  }
}

function findFirstSymbolLayerId(map) {
  try {
    const layers = map.getStyle()?.layers || [];
    const sym = layers.find((l) => l.type === "symbol");
    return sym ? sym.id : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Compute Apple Maps-inspired neutral building extrusion color ramp
 * tailored for Light/Dark theme + Sunny/Rainy weather mode.
 */
function get3dBuildingColorExpression(weatherMode = "sunny", isDark = false) {
  const isRain = weatherMode === "rain";
  const heightExpr = [
    "coalesce",
    ["get", "height"],
    ["*", ["coalesce", ["get", "num_floors"], 3], 3.4],
    10.2,
  ];
  if (isDark) {
    return [
      "interpolate",
      ["linear"],
      heightExpr,
      8, isRain ? "#2B3647" : "#3A3C42",
      35, isRain ? "#35455C" : "#464952",
      110, isRain ? "#435875" : "#555964",
    ];
  }
  return [
    "interpolate",
    ["linear"],
    heightExpr,
    8, isRain ? "#D8E1EC" : "#EEECE7",
    35, isRain ? "#C7D4E3" : "#E3E1DA",
    110, isRain ? "#B4C6DA" : "#D6DAE2",
  ];
}

/**
 * Add or update neutral 3D fill-extrusion buildings on Overture's `buildings` PMTiles source.
 * Uses Singapore height fallback so 100% of HDB/condo/CBD blocks extrude cleanly even when
 * Overture `height` is null.
 */
export function ensure3dBuildingsLayer(
  map,
  { visible = false, weatherMode = "sunny", isDark = false } = {}
) {
  if (!map || !map.getSource("buildings")) return false;

  const fillColor = get3dBuildingColorExpression(weatherMode, isDark);

  if (!map.getLayer(SG_3D_BUILDINGS_LAYER_ID)) {
    const beforeId = findFirstSymbolLayerId(map);
    map.addLayer(
      {
        id: SG_3D_BUILDINGS_LAYER_ID,
        type: "fill-extrusion",
        source: "buildings",
        "source-layer": "building",
        minzoom: 13,
        layout: {
          visibility: visible ? "visible" : "none",
        },
        paint: {
          "fill-extrusion-color": fillColor,
          "fill-extrusion-height": [
            "coalesce",
            ["get", "height"],
            ["*", ["coalesce", ["get", "num_floors"], 3], 3.4],
            10.2,
          ],
          "fill-extrusion-base": ["coalesce", ["get", "min_height"], 0],
          "fill-extrusion-opacity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            13, 0,
            13.8, isDark ? 0.86 : 0.88,
          ],
          "fill-extrusion-vertical-gradient": true,
        },
      },
      beforeId
    );
  } else {
    map.setLayoutProperty(
      SG_3D_BUILDINGS_LAYER_ID,
      "visibility",
      visible ? "visible" : "none"
    );
    map.setPaintProperty(SG_3D_BUILDINGS_LAYER_ID, "fill-extrusion-color", fillColor);
    map.setPaintProperty(SG_3D_BUILDINGS_LAYER_ID, "fill-extrusion-opacity", [
      "interpolate",
      ["linear"],
      ["zoom"],
      13, 0,
      13.8, isDark ? 0.86 : 0.88,
    ]);
  }
  return true;
}

/**
 * Apply MapLibre directional light mood (`sunny` warm sun vs `rain` cool overcast)
 * and refresh 3D building tint when present.
 */
export function applyWeatherLighting(map, weatherMode = "sunny", isDark = false) {
  if (!map || typeof map.setLight !== "function") return;
  const isRain = weatherMode === "rain";
  try {
    map.setLight(
      isRain
        ? {
            anchor: "viewport",
            position: [1.15, 220, 68],
            color: isDark ? "#A9C4E4" : "#DCE8F5",
            intensity: isDark ? 0.28 : 0.24,
          }
        : {
            anchor: "map",
            position: [1.35, 135, 38],
            color: isDark ? "#FFE8C8" : "#FFF6E5",
            intensity: isDark ? 0.38 : 0.45,
          }
    );
  } catch {
    // Map style may still be initializing
  }
  if (map.getLayer(SG_3D_BUILDINGS_LAYER_ID)) {
    map.setPaintProperty(
      SG_3D_BUILDINGS_LAYER_ID,
      "fill-extrusion-color",
      get3dBuildingColorExpression(weatherMode, isDark)
    );
  }
}

/**
 * Fetch concentric walk-time isochrone polygons (5 / 10 / 15 min) from FastAPI pgRouting backend.
 */
export async function fetchWalkIsochrones({
  lat,
  lon,
  weather = "sunny",
  minutes = "5,10,15",
  signal,
} = {}) {
  const weatherParam = weather === "rain" ? "rain" : "sun";
  const qs = new URLSearchParams({
    lat: String(Number(lat).toFixed(6)),
    lon: String(Number(lon).toFixed(6)),
    minutes,
    weather: weatherParam,
  });
  const res = await fetch(`${MCP_BRIDGE_BASE}/v1/isochrones/walk?${qs.toString()}`, {
    headers: buildAuthHeaders(),
    signal,
  });
  if (!res.ok) {
    let detail = `Isochrone request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) detail = err.detail;
    } catch {
      // ignore json parse failure
    }
    const thrown = new Error(detail);
    thrown.status = res.status;
    throw thrown;
  }
  return res.json();
}

/**
 * Render concentric walk-time isochrone polygons + origin pin cleanly below 3D buildings & labels.
 */
export function renderWalkIsochrones(map, data) {
  if (!map || !data?.geojson) return;

  const fc = data.geojson;
  const origin = data.origin;
  const isRain = data.weather === "rain";

  if (map.getSource(SG_ISOCHRONE_SOURCE_ID)) {
    map.getSource(SG_ISOCHRONE_SOURCE_ID).setData(fc);
  } else {
    map.addSource(SG_ISOCHRONE_SOURCE_ID, { type: "geojson", data: fc });
  }

  const beforeId = map.getLayer(SG_3D_BUILDINGS_LAYER_ID)
    ? SG_3D_BUILDINGS_LAYER_ID
    : findFirstSymbolLayerId(map);

  if (!map.getLayer(SG_ISOCHRONE_FILL_LAYER_ID)) {
    map.addLayer(
      {
        id: SG_ISOCHRONE_FILL_LAYER_ID,
        type: "fill",
        source: SG_ISOCHRONE_SOURCE_ID,
        paint: {
          "fill-color": ["coalesce", ["get", "fill_color"], "#007AFF"],
          "fill-opacity": ["coalesce", ["get", "fill_opacity"], 0.16],
        },
      },
      beforeId
    );
  } else {
    map.setLayoutProperty(SG_ISOCHRONE_FILL_LAYER_ID, "visibility", "visible");
  }

  if (!map.getLayer(SG_ISOCHRONE_LINE_LAYER_ID)) {
    map.addLayer(
      {
        id: SG_ISOCHRONE_LINE_LAYER_ID,
        type: "line",
        source: SG_ISOCHRONE_SOURCE_ID,
        paint: {
          "line-color": ["coalesce", ["get", "stroke_color"], "#0051D5"],
          "line-width": [
            "case",
            ["==", ["get", "minutes"], 5], 2.2,
            ["==", ["get", "minutes"], 10], 1.8,
            1.5,
          ],
          "line-dasharray": [
            "case",
            ["==", ["get", "minutes"], 15], ["literal", [3, 2]],
            ["literal", [1, 0]],
          ],
          "line-opacity": 0.9,
        },
      },
      beforeId
    );
  } else {
    map.setLayoutProperty(SG_ISOCHRONE_LINE_LAYER_ID, "visibility", "visible");
  }

  const pinFc =
    origin && origin.lat != null && origin.lon != null
      ? {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              geometry: { type: "Point", coordinates: [origin.lon, origin.lat] },
              properties: { label: origin.label || "Walk Origin" },
            },
          ],
        }
      : { type: "FeatureCollection", features: [] };

  if (map.getSource(SG_ISOCHRONE_PIN_SOURCE_ID)) {
    map.getSource(SG_ISOCHRONE_PIN_SOURCE_ID).setData(pinFc);
  } else {
    map.addSource(SG_ISOCHRONE_PIN_SOURCE_ID, { type: "geojson", data: pinFc });
  }

  if (!map.getLayer(SG_ISOCHRONE_PIN_LAYER_ID)) {
    map.addLayer({
      id: SG_ISOCHRONE_PIN_LAYER_ID,
      type: "circle",
      source: SG_ISOCHRONE_PIN_SOURCE_ID,
      paint: {
        "circle-radius": 7,
        "circle-color": isRain ? "#059669" : "#007AFF",
        "circle-stroke-color": "#FFFFFF",
        "circle-stroke-width": 2.6,
        "circle-opacity": 1,
      },
    });
  } else {
    map.setLayoutProperty(SG_ISOCHRONE_PIN_LAYER_ID, "visibility", "visible");
    map.setPaintProperty(
      SG_ISOCHRONE_PIN_LAYER_ID,
      "circle-color",
      isRain ? "#059669" : "#007AFF"
    );
  }
}

export function clearWalkIsochrones(map) {
  if (!map) return;
  const empty = { type: "FeatureCollection", features: [] };
  if (map.getSource(SG_ISOCHRONE_SOURCE_ID)) {
    map.getSource(SG_ISOCHRONE_SOURCE_ID).setData(empty);
  }
  if (map.getSource(SG_ISOCHRONE_PIN_SOURCE_ID)) {
    map.getSource(SG_ISOCHRONE_PIN_SOURCE_ID).setData(empty);
  }
  for (const id of [
    SG_ISOCHRONE_FILL_LAYER_ID,
    SG_ISOCHRONE_LINE_LAYER_ID,
    SG_ISOCHRONE_PIN_LAYER_ID,
  ]) {
    if (map.getLayer(id)) {
      map.setLayoutProperty(id, "visibility", "none");
    }
  }
}

export async function ensureSgOverlayLayers(
  map,
  { showPlaces = true, showMrt = true, filterTier = "all" } = {}
) {
  if (!map) return false;
  const available = await checkSgOverlaysAvailable();
  if (!available) return false;

  if (!map.getSource(SG_PLACES_SOURCE_ID)) {
    map.addSource(SG_PLACES_SOURCE_ID, {
      type: "geojson",
      data: PLACES_URL,
      promoteId: "id",
    });
  }

  if (!map.getSource(SG_MRT_SOURCE_ID)) {
    map.addSource(SG_MRT_SOURCE_ID, {
      type: "geojson",
      data: MRT_URL,
      promoteId: "id",
    });
  }

  if (!map.getLayer(SG_PLACES_LAYER_ID)) {
    map.addLayer({
      id: SG_PLACES_LAYER_ID,
      type: "circle",
      source: SG_PLACES_SOURCE_ID,
      minzoom: 10,
      layout: {
        visibility: showPlaces ? "visible" : "none",
      },
      paint: {
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          10, 2.5,
          14, 5,
          17, 8,
        ],
        "circle-color": [
          "match",
          ["get", "match_tier"],
          "acra_sfa", "#10b981",
          "acra", "#06b6d4",
          "sfa", "#f59e0b",
          "#38bdf8",
        ],
        "circle-stroke-color": [
          "case",
          ["boolean", ["feature-state", "selected"], false],
          "#f43f5e",
          "#0f172a",
        ],
        "circle-stroke-width": [
          "case",
          ["boolean", ["feature-state", "selected"], false],
          3,
          1.2,
        ],
        "circle-opacity": 0.9,
      },
    });
  }

  if (!map.getLayer(SG_MRT_LAYER_ID)) {
    map.addLayer({
      id: SG_MRT_LAYER_ID,
      type: "circle",
      source: SG_MRT_SOURCE_ID,
      minzoom: 10,
      layout: {
        visibility: showMrt ? "visible" : "none",
      },
      paint: {
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          10, 3,
          14, 6,
          17, 9,
        ],
        "circle-color": "#ec4899",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2,
        "circle-opacity": 0.95,
      },
    });
  }

  updateSgOverlayVisibility(map, { showPlaces, showMrt, filterTier });
  return true;
}

export function updateSgOverlayVisibility(map, { showPlaces, showMrt, filterTier }) {
  if (!map) return;
  if (map.getLayer(SG_PLACES_LAYER_ID)) {
    map.setLayoutProperty(SG_PLACES_LAYER_ID, "visibility", showPlaces ? "visible" : "none");
    map.setFilter(SG_PLACES_LAYER_ID, buildPlacesFilter(filterTier));
  }
  if (map.getLayer(SG_MRT_LAYER_ID)) {
    map.setLayoutProperty(SG_MRT_LAYER_ID, "visibility", showMrt ? "visible" : "none");
  }
}
