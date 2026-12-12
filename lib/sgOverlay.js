/**
 * Local Singapore Conflated Overlay loader for Overture Explorer fork.
 * Reads gitignored GeoJSON overlays exported by geo-experiments (`public/local-overlays/`).
 * Fails silently when local overlays are absent (e.g., CI or hosted builds).
 */

export const SG_PLACES_SOURCE_ID = "sg-conflated-places";
export const SG_MRT_SOURCE_ID = "sg-mrt-exits";

export const SG_PLACES_LAYER_ID = "sg-conflated-places-circle";
export const SG_MRT_LAYER_ID = "sg-mrt-exits-circle";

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

export async function ensureSgOverlayLayers(map, { showPlaces = true, showMrt = true, filterTier = "all" } = {}) {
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
