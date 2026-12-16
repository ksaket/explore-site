import "maplibre-gl/dist/maplibre-gl.css";
import * as pmtiles from "pmtiles";
import * as maplibregl from "maplibre-gl";
import { useState, useEffect, useRef, useCallback } from "react";
import PropTypes from "prop-types";
import "@/components/CustomControls.css";
import SidePanel from "@/components/SidePanel";
import FeaturePopup from "@/components/FeatureSelector";
import SgOverlayControl from "@/components/SgOverlayControl";
import SgTimeSlider from "@/components/SgTimeSlider";
import {
  fetchTransitFlows,
  getCurrentSgtTime,
  renderTransitFlows,
  clearTransitFlows,
  stopTransitFlowAnimation,
} from "@/lib/sgFlowAnimation";
import {
  SG_OVERLAY_LAYER_IDS,
  ensureSgOverlayLayers,
  updateSgOverlayVisibility,
  ensure3dBuildingsLayer,
  applyWeatherLighting,
  fetchWalkIsochrones,
  renderWalkIsochrones,
  clearWalkIsochrones,
} from "@/lib/sgOverlay";
import { loadPmtilesFromStac } from "@/lib/stacService";
import { getInspectTokens } from "@/components/map";
import fontsJson from "@/components/map/tokens/primitive/fonts.json";
import {
  addSources,
  addAllLayers,
  updateLayerVisibility,
  highlightFeature,
  getInteractiveLayerIds,
  isTypeVisible,
  addInspectLayers,
  updateInspectVisibility,
} from "@/lib/LayerManager";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
maplibregl.setWorkerUrl(`${basePath}/maplibre-gl-worker.mjs`);

// Load PMTiles URLs from STAC catalog at module load time
const pmtilesPromise = loadPmtilesFromStac();

// All font family names used by the map (must match @font-face declarations in globals.css)
const fontNames = Object.values(fontsJson).flatMap((variants) =>
  Object.values(variants)
);

const INITIAL_CENTER = [103.8318, 1.312];
const INITIAL_ZOOM = 11.8;

function isInsideSingapore(lat, lon) {
  return lat >= 1.14 && lat <= 1.49 && lon >= 103.58 && lon <= 104.12;
}

function getSingaporeAnchor(map) {
  if (map) {
    const c = map.getCenter();
    if (c && isInsideSingapore(c.lat, c.lng)) {
      return { lat: c.lat, lon: c.lng };
    }
  }
  return { lat: 1.3048, lon: 103.8318 };
}

// Build a flat lookup from source-layer name to inspectColor
const INSPECT_COLORS = {};
for (const theme of ["base", "buildings", "transportation", "addresses", "places", "divisions"]) {
  const inspectTheme = {
    base: ["land", "water", "bathymetry", "land_cover", "land_use"],
    buildings: ["building", "building_part"],
    transportation: ["segment"],
    addresses: ["address"],
    places: ["place"],
    divisions: ["division", "division_area", "division_boundary"],
  }[theme] || [];
  for (const type of inspectTheme) {
    const tokens = getInspectTokens(theme, type);
    const inspectColor = tokens?.color?.fill || tokens?.color?.line || tokens?.color?.circle || tokens?.color?.text;
    if (inspectColor && typeof inspectColor === "string") {
      INSPECT_COLORS[type] = inspectColor;
    }
  }
}


// Centre of a geometry's bounding box. Used to aim the search marker at a
// feature restored from a link, where there is no geocoder bbox to borrow.
// A feature clipped across tile boundaries only yields the fragment that was
// queried, which is close enough for a marker.
function geometryCenter(geometry) {
  const coordinates = geometry?.coordinates;
  if (!coordinates) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const visit = (coords) => {
    if (typeof coords[0] === "number") {
      const [x, y] = coords;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      return;
    }
    for (const child of coords) visit(child);
  };
  visit(coordinates);
  if (minX === Infinity) return null;
  return [(minX + maxX) / 2, (minY + maxY) / 2];
}

// this reference must remain constant to avoid re-renders
const MAP_STYLE = {
  version: 8,
  sources: {},
  layers: [],
  projection: { type: "globe" },
  light: { anchor: "viewport", color: "white", intensity: 0.1 },
};

export default function Map({
  mode,
  language,
  features,
  setFeatures,
  activeFeature,
  setActiveFeature,
  zoom,
  setZoom,
  visibleTypes,
  setVisibleTypes,
  defaultVisibleTypes,
  inspectVisibleTypes,
  setInspectVisibleTypes,
  defaultInspectVisibleTypes,
  onMapReady,
  globeMode,
  pendingFeature,
  setPendingFeature,
  initialPosition,
  initialSlider,
  exploreOnly = true,
  onSliderChange,
  weatherMode = "sunny",
  setWeatherMode,
  transitFlows = null,
  setTransitFlows,
}) {
  const mapContainer = useRef(null);
  const mapRef = useRef(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [pmtilesUrls, setPmtilesUrls] = useState({});
  const [fontsLoaded, setFontsLoaded] = useState(false);
  const [sourcesAdded, setSourcesAdded] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("layers");
  const [sgOverlayAvailable, setSgOverlayAvailable] = useState(false);
  const [sgShowPlaces, setSgShowPlaces] = useState(false);
  const [sgShowMrt, setSgShowMrt] = useState(false);
  const [sgFilterTier, setSgFilterTier] = useState("all");
  const [sgShow3dBuildings, setSgShow3dBuildings] = useState(false);
  const [sgShowIsochrones, setSgShowIsochrones] = useState(false);
  const [sgIsochroneOrigin, setSgIsochroneOrigin] = useState(null);
  const [sgIsochroneData, setSgIsochroneData] = useState(null);
  const [sgIsochroneLoading, setSgIsochroneLoading] = useState(false);
  const [sgIsochroneError, setSgIsochroneError] = useState("");
  const [sgFlowHour, setSgFlowHour] = useState(() => getCurrentSgtTime().hour);
  const [sgFlowDay, setSgFlowDay] = useState(() => getCurrentSgtTime().dayOfWeek);
  const [sgFlowFilter, setSgFlowFilter] = useState("both");
  const [sgFlowsLoading, setSgFlowsLoading] = useState(false);

  const sgShowIsochronesRef = useRef(sgShowIsochrones);
  useEffect(() => {
    sgShowIsochronesRef.current = sgShowIsochrones;
  }, [sgShowIsochrones]);

  const [lastClickedCoords, setLastClickedCoords] = useState();

  const visibleTypesRef = useRef(visibleTypes);
  useEffect(() => {
    visibleTypesRef.current = visibleTypes;
  }, [visibleTypes]);

  const inspectVisibleTypesRef = useRef(inspectVisibleTypes);
  useEffect(() => {
    inspectVisibleTypesRef.current = inspectVisibleTypes;
  }, [inspectVisibleTypes]);

  const activeFeatureRef = useRef(null);

  const inspectMapContainer = useRef(null);
  const inspectMapRef = useRef(null);

  // DOM markers dropped at a GERS search result — one per map, since the
  // inspect map is a separate MapLibre instance painted over the explore one
  // and a marker only lives in the container of the map it was added to.
  // Kept in a ref because they outlive pendingFeature — that gets cleared as
  // soon as the feature resolves, but the markers stay until the user clicks
  // elsewhere or closes the Features panel.
  const searchMarkersRef = useRef([]);
  const clearSearchMarker = useCallback(() => {
    for (const marker of searchMarkersRef.current) marker.remove();
    searchMarkersRef.current = [];
  }, []);

  // Drop the marker on both maps at once. The inspect map clips away the
  // explore map's copy on its side of the divider, so each needs its own.
  const showSearchMarker = useCallback((center) => {
    clearSearchMarker();
    const maps = [mapRef.current, inspectMapRef.current].filter(Boolean);
    searchMarkersRef.current = maps.map((map) => {
      const element = document.createElement("div");
      element.className = "gers-search-marker";
      return new maplibregl.Marker({ element }).setLngLat(center).addTo(map);
    });
  }, [clearSearchMarker]);

  const containerRef = useRef(null);
  const [sliderPosition, setSliderPosition] = useState(initialSlider ?? 1);
  const sliderPositionRef = useRef(initialSlider ?? 1);
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);
  // Suppresses the slide animation when the position is set for the user
  // (a GERS search jumping to inspect view) rather than by them.
  const [snapSlider, setSnapSlider] = useState(false);
  const [inspectMapLoaded, setInspectMapLoaded] = useState(false);
  const [clickedMap, setClickedMap] = useState(null);

  useEffect(() => {
    sliderPositionRef.current = sliderPosition;
    onSliderChange?.(sliderPosition);
  }, [sliderPosition, onSliderChange]);

  // A GERS search looks one feature up by ID, so collapse the compare slider
  // into full inspect view — that is the half that shows the raw themes the ID
  // was resolved against, and a split view would only clip away the thing the
  // user just looked up. Done while rendering the search rather than when the
  // feature resolves, so the view changes with the map jump instead of several
  // seconds later when the tile lookup finishes.
  const [lastPending, setLastPending] = useState(pendingFeature);
  if (pendingFeature !== lastPending) {
    setLastPending(pendingFeature);
    if (pendingFeature?.searchAll) {
      setSnapSlider(true);
      setSliderPosition(0);
    }
  }

  // Load PMTiles URLs from STAC catalog
  useEffect(() => {
    pmtilesPromise
      .then((urls) => {
        const urlsObj = Object.fromEntries(urls);
        setPmtilesUrls(urlsObj);
      })
      .catch((error) => {
        console.error("Failed to load PMTiles from STAC catalog:", error);
      });
  }, []);

  // Wait for map fonts to be loaded by the browser
  useEffect(() => {
    Promise.all(fontNames.map((name) => {
      try {
        document.fonts.load(`24px "${name}"`)
      } catch (e) {
        // fail gracefully if font loading 403/404s
      }
    })).then(
      (x) => setFontsLoaded(true)
    );
  }, []);

  // Initialize map
  useEffect(() => {
    const protocol = new pmtiles.Protocol();
    maplibregl.addProtocol("pmtiles", protocol.tile);

    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: MAP_STYLE,
      center: initialPosition?.center || INITIAL_CENTER,
      zoom: initialPosition?.zoom || INITIAL_ZOOM,
      bearing: 0,
      pitch: 0,
      hash: true,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.addControl(new maplibregl.GeolocateControl(), "top-right");
    map.addControl(new maplibregl.ScaleControl(), "bottom-left");
    map.addControl(
      new maplibregl.AttributionControl({
        compact: true,
        customAttribution: [
          '<a href="https://openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>',
          '<a href="https://overturemaps.org" target="_blank" rel="noopener noreferrer">Overture Maps Foundation</a>',
          'Contains info from LTA DataMall, ACRA, SFA, HDB, URA &amp; NEA (<a href="https://data.gov.sg" target="_blank" rel="noopener noreferrer">data.gov.sg</a>) under <a href="https://data.gov.sg/open-data-licence" target="_blank" rel="noopener noreferrer">Singapore Open Data Licence v1.0</a>',
          'Modified <a href="https://dataspace.copernicus.eu" target="_blank" rel="noopener noreferrer">Copernicus Sentinel data (2024–2026)</a>',
        ].join(" | "),
      })
    );

    map.on("load", () => {
      setMapLoaded(true);

      const container = mapContainer.current;
      const zoomIn = container.querySelector(".maplibregl-ctrl-zoom-in");
      const zoomOut = container.querySelector(".maplibregl-ctrl-zoom-out");
      const compass = container.querySelector(".maplibregl-ctrl-compass");
      const geolocate = container.querySelector(".maplibregl-ctrl-geolocate");
      if (zoomIn) zoomIn.title = "Zoom in";
      if (zoomOut) zoomOut.title = "Zoom out";
      if (compass) {
        compass.title = "Reset rotation";
        const newCompass = compass.cloneNode(true);
        compass.parentNode.replaceChild(newCompass, compass);
        newCompass.addEventListener("click", () => {
          map.easeTo({ bearing: 0, pitch: 0 });
        });
      }
      if (geolocate) geolocate.title = "Find my location";
    });

    map.on("zoom", () => {
      setZoom(map.getZoom());
    });

    // Determine which map the cursor is over based on divider position
    function pickTargetMap(e) {
      const container = containerRef.current;
      if (!container || !inspectMapRef.current) return { targetMap: map, targetItems: visibleTypesRef.current };
      const rect = container.getBoundingClientRect();
      const clickRatio = (e.originalEvent.clientX - rect.left) / rect.width;
      if (clickRatio >= sliderPositionRef.current) {
        return { targetMap: inspectMapRef.current, targetItems: inspectVisibleTypesRef.current };
      }
      return { targetMap: map, targetItems: visibleTypesRef.current };
    }

    // Click handler
    map.on("click", (e) => {
      // Clicking anywhere means the user has moved on from the search result.
      clearSearchMarker();
      const { targetMap, targetItems } = pickTargetMap(e);
      const interactiveIds = getInteractiveLayerIds(targetMap, targetItems);
      const activeSgLayers = SG_OVERLAY_LAYER_IDS.filter(
        (id) => targetMap.getLayer(id) && targetMap.getLayoutProperty(id, "visibility") !== "none"
      );

      // Use a generous 10px hit-box around the click point so SG overlay dots are easy to select
      const hitBox = [
        [e.point.x - 10, e.point.y - 10],
        [e.point.x + 10, e.point.y + 10],
      ];
      const sgFeatures = activeSgLayers.length > 0
        ? targetMap.queryRenderedFeatures(hitBox, { layers: activeSgLayers })
        : [];

      // When Walk Isochrones mode is ON, clicking the map drops the walk-time pin there
      if (
        sgShowIsochronesRef.current &&
        sgFeatures.length === 0 &&
        isInsideSingapore(e.lngLat.lat, e.lngLat.lng)
      ) {
        setSgIsochroneOrigin({ lat: e.lngLat.lat, lon: e.lngLat.lng });
        return;
      }
      const queriedFeatures = interactiveIds.length > 0
        ? targetMap.queryRenderedFeatures(e.point, { layers: interactiveIds })
        : [];

      const clickedFeatures = [];
      const seenIds = new Set();

      for (const feature of sgFeatures) {
        const fid = feature.properties?.id;
        if (fid && !seenIds.has(fid)) {
          clickedFeatures.push(feature);
          seenIds.add(fid);
        }
      }

      for (const feature of queriedFeatures) {
        if (targetMap.getZoom() < 10 && feature.source === "base") {
          continue;
        }

        if (isTypeVisible(feature.layer["source-layer"], targetItems)) {
          if (!seenIds.has(feature.properties.id)) {
            clickedFeatures.push(feature);
            seenIds.add(feature.properties.id);
          }
        }
      }

      if (clickedFeatures.length > 0) {
        setLastClickedCoords({
          longitude: e.lngLat.lng,
          latitude: e.lngLat.lat,
        });
        setClickedMap(targetMap);
        setFeatures(clickedFeatures);
        setActiveFeature(clickedFeatures[0]);
        setActiveTab("features");
        setDrawerOpen(true);
      } else {
        setLastClickedCoords(null);
        setFeatures([]);
        setActiveFeature(null);
      }
    });

    // Hover tooltip popup for Singapore conflated overlay dots
    const sgHoverPopup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
      className: "sg-hover-popup",
    });

    // Cursor & SG hover preview handler
    map.on("mousemove", (e) => {
      const { targetMap, targetItems } = pickTargetMap(e);
      const interactiveIds = getInteractiveLayerIds(targetMap, targetItems);
      const activeSgLayers = SG_OVERLAY_LAYER_IDS.filter(
        (id) => targetMap.getLayer(id) && targetMap.getLayoutProperty(id, "visibility") !== "none"
      );

      if (interactiveIds.length === 0 && activeSgLayers.length === 0) {
        map.getCanvas().style.cursor = "auto";
        sgHoverPopup.remove();
        return;
      }

      const hitBox = [
        [e.point.x - 8, e.point.y - 8],
        [e.point.x + 8, e.point.y + 8],
      ];
      const sgAtPoint = activeSgLayers.length > 0
        ? targetMap.queryRenderedFeatures(hitBox, { layers: activeSgLayers })
        : [];

      if (sgAtPoint.length > 0) {
        const p = sgAtPoint[0].properties || {};
        const title = p.primary_name || p.station_name || "Singapore Entity";
        const lines = [`<div style="font-weight:700;font-size:12px;color:#ffffff;margin-bottom:3px">${title}</div>`];
        if (p.acra_uen) lines.push(`<span style="color:#94a3b8">UEN:</span> <span style="color:#38bdf8">${p.acra_uen}</span>`);
        if (p.sfa_hygiene_grade) lines.push(`<span style="color:#94a3b8">SFA Grade:</span> <span style="color:#fbbf24;font-weight:700">${String(p.sfa_hygiene_grade).toUpperCase()}</span>`);
        if (p.footfall_percentile_score != null) {
          const catchNum = Number(p.combined_monthly_footfall_catchment || 0).toLocaleString();
          lines.push(`<span style="color:#94a3b8">Footfall:</span> <b style="color:#34d399">${p.footfall_percentile_score}th pct</b> <span style="color:#cbd5e1">(${catchNum}/mo)</span>`);
        }
        if (p.ura_zoning) lines.push(`<span style="color:#94a3b8">URA:</span> <span style="color:#e2e8f0">${p.ura_zoning}</span>`);
        if (p.nearest_mrt_station) lines.push(`<span style="color:#94a3b8">MRT:</span> <span style="color:#f472b6">${p.nearest_mrt_station}</span> <span style="color:#cbd5e1">(${p.meters_to_mrt}m)</span>`);
        if (p.exit_code && p.station_name) lines.push(`<span style="color:#94a3b8">Exit:</span> <span style="color:#f472b6">${p.exit_code}</span>`);
        sgHoverPopup
          .setLngLat(e.lngLat)
          .setHTML(`<div style="font-size:11px;line-height:1.45;color:#f8fafc;max-width:260px">${lines.join("<br/>")}</div>`)
          .addTo(map);
        map.getCanvas().style.cursor = "pointer";
        return;
      }

      sgHoverPopup.remove();

      const featuresAtPoint = interactiveIds.length > 0
        ? targetMap.queryRenderedFeatures(e.point, { layers: interactiveIds })
        : [];

      map.getCanvas().style.cursor =
        featuresAtPoint.some(
          (f) =>
            !(targetMap.getZoom() < 10 && f.source === "base") &&
            isTypeVisible(f.layer["source-layer"], targetItems)
        )
          ? "pointer"
          : "auto";
    });

    mapRef.current = map;
    window.map = map;
    if (onMapReady) onMapReady(map);

    // Explore-only mode: skip creating a second WebGL inspect map instance
    let inspectMap = null;
    if (!exploreOnly && inspectMapContainer.current) {
      inspectMap = new maplibregl.Map({
        container: inspectMapContainer.current,
        style: MAP_STYLE,
        center: initialPosition?.center || INITIAL_CENTER,
        zoom: initialPosition?.zoom || INITIAL_ZOOM,
        bearing: 0,
        pitch: 0,
        hash: false,
        attributionControl: false,
        interactive: false,
      });

      inspectMap.on("load", () => setInspectMapLoaded(true));

      map.on("move", () => {
        inspectMap.jumpTo({
          center: map.getCenter(),
          zoom: map.getZoom(),
          bearing: map.getBearing(),
          pitch: map.getPitch(),
        });
      });
    }

    inspectMapRef.current = inspectMap;

    return () => {
      stopTransitFlowAnimation(map);
      sgHoverPopup.remove();
      map.remove();
      if (inspectMap) inspectMap.remove();
      maplibregl.removeProtocol("pmtiles");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Add sources and layers when map is loaded, PMTiles URLs are ready, and fonts are loaded
  useEffect(() => {
    if (!mapLoaded || !fontsLoaded || !mapRef.current || Object.keys(pmtilesUrls).length === 0) return;

    const map = mapRef.current;
    addSources(map, pmtilesUrls);
    addAllLayers(map, visibleTypes).then(() => {
      setSourcesAdded(true);
      ensureSgOverlayLayers(map, {
        showPlaces: sgShowPlaces,
        showMrt: sgShowMrt,
        filterTier: sgFilterTier,
      }).then((ok) => {
        if (ok) setSgOverlayAvailable(true);
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapLoaded, fontsLoaded, pmtilesUrls]);

  // Add sources and inspect layers to the inspect map
  useEffect(() => {
    if (!inspectMapLoaded || !inspectMapRef.current || Object.keys(pmtilesUrls).length === 0) return;
    const inspectMap = inspectMapRef.current;
    addSources(inspectMap, pmtilesUrls);
    addInspectLayers(inspectMap, inspectVisibleTypesRef.current);
    ensureSgOverlayLayers(inspectMap, {
      showPlaces: sgShowPlaces,
      showMrt: sgShowMrt,
      filterTier: sgFilterTier,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspectMapLoaded, pmtilesUrls]);

  // Keep Singapore overlay layer visibility & filters synced on both maps
  useEffect(() => {
    const opts = { showPlaces: sgShowPlaces, showMrt: sgShowMrt, filterTier: sgFilterTier };
    if (mapRef.current) updateSgOverlayVisibility(mapRef.current, opts);
    if (inspectMapRef.current) updateSgOverlayVisibility(inspectMapRef.current, opts);
  }, [sgShowPlaces, sgShowMrt, sgFilterTier, sgOverlayAvailable]);

  // Sync neutral 3D fill-extrusion buildings & Sunny/Rainy directional lighting
  useEffect(() => {
    if (!sourcesAdded || !mapRef.current) return;
    const isDark = mode === "theme-dark";
    ensure3dBuildingsLayer(mapRef.current, {
      visible: sgShow3dBuildings,
      weatherMode,
      isDark,
    });
    applyWeatherLighting(mapRef.current, weatherMode, isDark);
  }, [sourcesAdded, sgShow3dBuildings, weatherMode, mode]);

  const handleToggle3dBuildings = useCallback((next) => {
    setSgShow3dBuildings(next);
    const map = mapRef.current;
    if (!map) return;
    if (next) {
      const center = map.getCenter();
      const targetCenter =
        center && isInsideSingapore(center.lat, center.lng)
          ? [center.lng, center.lat]
          : [103.8318, 1.3048];
      map.easeTo({
        center: targetCenter,
        zoom: Math.max(map.getZoom(), 15.4),
        pitch: 48,
        bearing: -14,
        duration: 800,
      });
    } else {
      map.easeTo({ pitch: 0, bearing: 0, duration: 600 });
    }
  }, []);

  const handleToggleIsochrones = useCallback((next) => {
    setSgShowIsochrones(next);
    if (next) {
      setSgIsochroneOrigin(getSingaporeAnchor(mapRef.current));
    } else {
      setSgIsochroneOrigin(null);
      setSgIsochroneData(null);
      setSgIsochroneError("");
      if (mapRef.current) clearWalkIsochrones(mapRef.current);
    }
  }, []);

  const handleRecenterIsochrones = useCallback(() => {
    setSgIsochroneOrigin(getSingaporeAnchor(mapRef.current));
  }, []);

  // Fetch & render live pgRouting walk-time isochrones when active or weather changes
  useEffect(() => {
    if (!sgShowIsochrones || !sourcesAdded || !mapRef.current) return;
    const origin = sgIsochroneOrigin || getSingaporeAnchor(mapRef.current);
    const controller = new AbortController();
    setSgIsochroneLoading(true);
    setSgIsochroneError("");

    fetchWalkIsochrones({
      lat: origin.lat,
      lon: origin.lon,
      weather: weatherMode,
      minutes: "5,10,15",
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted || !mapRef.current) return;
        setSgIsochroneData(data);
        renderWalkIsochrones(mapRef.current, data);
        if (mapRef.current.getZoom() < 13.0) {
          mapRef.current.easeTo({
            center: [origin.lon, origin.lat],
            zoom: 14.3,
            duration: 700,
          });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setSgIsochroneError(err?.message || "Could not load walk isochrones.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setSgIsochroneLoading(false);
      });

    return () => controller.abort();
  }, [sgShowIsochrones, sgIsochroneOrigin, weatherMode, sourcesAdded]);

  // Snap to live current Singapore time (SGT) whenever a new location's transit flows arrive
  useEffect(() => {
    if (!transitFlows) return;
    const sgtNow = getCurrentSgtTime();
    setSgFlowHour(
      Number.isInteger(transitFlows.default_hour) ? transitFlows.default_hour : sgtNow.hour
    );
    setSgFlowDay(transitFlows.default_day || sgtNow.dayOfWeek);
    setSgFlowFilter("both");
  }, [transitFlows]);

  // Render & animate 60 FPS Tap-In / Tap-Out curved flow arcs whenever slider state changes
  useEffect(() => {
    if (!sourcesAdded || !mapRef.current) return;
    if (!transitFlows) {
      clearTransitFlows(mapRef.current);
      return;
    }
    renderTransitFlows(mapRef.current, transitFlows, {
      hour: sgFlowHour,
      dayOfWeek: sgFlowDay,
      flowFilter: sgFlowFilter,
      isDark: mode === "theme-dark",
    });
  }, [sourcesAdded, transitFlows, sgFlowHour, sgFlowDay, sgFlowFilter, mode]);

  const handleToggleTransitFlows = useCallback(
    (next) => {
      if (!setTransitFlows) return;
      if (!next) {
        setTransitFlows(null);
        return;
      }
      const anchor = getSingaporeAnchor(mapRef.current);
      setSgFlowsLoading(true);
      fetchTransitFlows({ lat: anchor.lat, lon: anchor.lon, radiusMeters: 900 })
        .then((data) => {
          setTransitFlows(data);
          if (mapRef.current && data?.origin) {
            const narrow = typeof window !== "undefined" && window.innerWidth < 768;
            mapRef.current.easeTo({
              center: [data.origin.lon, data.origin.lat],
              zoom: Math.max(mapRef.current.getZoom(), narrow ? 14.1 : 14.8),
              padding: narrow
                ? { top: 64, left: 20, bottom: 290, right: 20 }
                : { top: 80, left: 80, bottom: 170, right: 380 },
              duration: 750,
            });
          }
        })
        .catch(() => {})
        .finally(() => setSgFlowsLoading(false));
    },
    [setTransitFlows]
  );

  // Update explore-map layer visibility when visibleTypes change
  useEffect(() => {
    if (!sourcesAdded || !mapRef.current) return;
    updateLayerVisibility(mapRef.current, visibleTypes);
  }, [visibleTypes, sourcesAdded]);

  // Update inspect-map layer visibility when its own inspectVisibleTypes change
  useEffect(() => {
    if (!inspectMapLoaded || !inspectMapRef.current) return;
    updateInspectVisibility(inspectMapRef.current, inspectVisibleTypes);
  }, [inspectVisibleTypes, inspectMapLoaded]);

  // Update map language on symbol layers
  useEffect(() => {
    if (!sourcesAdded || !mapRef.current) return;
    const map = mapRef.current;
    const style = map.getStyle();
    if (!style) return;
    for (const layer of style.layers) {
      if (layer.type !== "symbol") continue;
      if (!layer.layout?.["text-field"]) continue;
      if (language === "mul") {
        map.setLayoutProperty(layer.id, "text-field", ["get", "@name"]);
        continue;
      }
      map.setLayoutProperty(layer.id, "text-field", [
        "let",
        "names_str",
        ["to-string", ["get", "names"]],
        "key",
        ["concat", '"', language, '":"'],
        [
          "let",
          "idx",
          ["index-of", ["var", "key"], ["var", "names_str"]],
          [
            "case",
            [">=", ["var", "idx"], 0],
            [
              "let",
              "start",
              ["+", ["var", "idx"], ["length", ["var", "key"]]],
              [
                "slice",
                ["var", "names_str"],
                ["var", "start"],
                [
                  "index-of",
                  '"',
                  ["var", "names_str"],
                  ["var", "start"],
                ],
              ],
            ],
            ["get", "@name"],
          ],
        ],
      ]);
    }
  }, [language, sourcesAdded]);

  // Highlight active feature
  useEffect(() => {
    if (!mapRef.current) return;

    highlightFeature(mapRef.current, activeFeature, activeFeatureRef.current);
    activeFeatureRef.current = activeFeature;
  }, [activeFeature]);

  // Drop a marker at a searched location. Driven by the geocoder's bbox centre
  // rather than the resolved feature, so it shows up immediately and still
  // shows up when the feature can't be found in the loaded tiles.
  useEffect(() => {
    const center = pendingFeature?.searchAll ? pendingFeature.center : null;
    if (!mapRef.current || !center) return;
    showSearchMarker(center);
    // No cleanup here on purpose: the marker is removed on the next search,
    // on the next map click, when the Features panel closes, or on unmount.
  }, [pendingFeature, showSearchMarker]);

  // The marker belongs to the feature being inspected, so it goes with the
  // Features panel. Read as a transition rather than a condition: a search
  // drops the marker while the panel is still closed, and that must not clear
  // it on the spot.
  const featuresPanelOpen = drawerOpen && activeTab === "features";
  const featuresPanelOpenRef = useRef(featuresPanelOpen);
  useEffect(() => {
    if (featuresPanelOpenRef.current && !featuresPanelOpen) clearSearchMarker();
    featuresPanelOpenRef.current = featuresPanelOpen;
  }, [featuresPanelOpen, clearSearchMarker]);

  // Remove the search marker when the map goes away
  useEffect(() => clearSearchMarker, [clearSearchMarker]);

  // Restore a pending feature from URL params once tiles are loaded
  useEffect(() => {
    if (!pendingFeature || !sourcesAdded || !mapRef.current) return;
    const map = mapRef.current;
    const { gersId } = pendingFeature;

    const SOURCE_LAYER_COMBOS = [
      { source: "base", sourceLayers: ["land_cover", "land_use", "water", "land", "infrastructure", "bathymetry"] },
      { source: "buildings", sourceLayers: ["building", "building_part"] },
      { source: "places", sourceLayers: ["place"] },
      { source: "divisions", sourceLayers: ["division", "division_area", "division_boundary"] },
      { source: "transportation", sourceLayers: ["segment", "connector"] },
      { source: "addresses", sourceLayers: ["address"] },
    ];

    function tryFind() {
      if (pendingFeature.searchAll) {
        for (const { source, sourceLayers } of SOURCE_LAYER_COMBOS) {
          if (!map.getSource(source)) continue;
          for (const sl of sourceLayers) {
            const results = map.querySourceFeatures(source, {
              sourceLayer: sl,
              filter: ["==", ["get", "id"], gersId],
            });
            if (results.length > 0) {
              const match = results[0];
              match.source = source;
              match.sourceLayer = sl;
              return match;
            }
          }
        }
        return null;
      }
      // Single source/sourceLayer lookup (URL restore path)
      const { source, sourceLayer } = pendingFeature;
      const results = map.querySourceFeatures(source, {
        sourceLayer,
        filter: ["==", ["get", "id"], gersId],
      });
      if (results.length === 0) return null;
      const match = results[0];
      match.source = source;
      match.sourceLayer = sourceLayer;
      return match;
    }

    function resolve(match) {
      // A hotlinked GERS ID has no geocoder bbox to place a marker from, so
      // derive one from the feature itself now that it has been found. Search
      // results already have their marker down and keep it where it landed.
      if (!pendingFeature.center) {
        const center = geometryCenter(match.geometry);
        if (center) showSearchMarker(center);
      }
      setActiveFeature(match);
      setFeatures([match]);
      setActiveTab("features");
      setDrawerOpen(true);
      setPendingFeature(null);
    }

    // Retry on idle events — fires after each render frame completes,
    // so tiles will be loaded and features queryable.
    const timeout = setTimeout(() => {
      map.off("idle", onIdle);
      setPendingFeature(null);
    }, 10000);

    function onIdle() {
      const match = tryFind();
      if (match) {
        clearTimeout(timeout);
        map.off("idle", onIdle);
        resolve(match);
      }
    }

    map.on("idle", onIdle);

    return () => {
      clearTimeout(timeout);
      map.off("idle", onIdle);
    };
  }, [pendingFeature, sourcesAdded, setPendingFeature, setActiveFeature, setFeatures, showSearchMarker]);

  // Keep window.map in sync
  useEffect(() => {
    window.map = mapRef.current;
  });

  // Toggle globe/mercator projection
  useEffect(() => {
    if (!mapRef.current || !mapLoaded) return;
    const projection = { type: globeMode ? "globe" : "mercator" };
    mapRef.current.setProjection(projection);
    if (inspectMapRef.current) {
      inspectMapRef.current.setProjection(projection);
    }
  }, [globeMode, mapLoaded]);

  // Resize maps when drawer opens/closes
  useEffect(() => {
    if (!mapRef.current) return;
    const timer = setTimeout(() => {
      mapRef.current?.resize();
      inspectMapRef.current?.resize();
    }, 250);
    return () => clearTimeout(timer);
  }, [drawerOpen]);

  // Divider drag handlers
  const handleDividerStart = useCallback((e) => {
    e.preventDefault();
    draggingRef.current = true;
    setDragging(true);
    setSnapSlider(false);
  }, []);

  // Move the divider on the user's behalf, animated as usual
  const moveSlider = useCallback((position) => {
    setSnapSlider(false);
    setSliderPosition(position);
  }, []);

  useEffect(() => {
    const handleMove = (e) => {
      if (!draggingRef.current) return;
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      setSliderPosition(Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)));
    };
    const handleEnd = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      setDragging(false);
    };
    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleEnd);
    window.addEventListener("touchmove", handleMove);
    window.addEventListener("touchend", handleEnd);
    return () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleEnd);
      window.removeEventListener("touchmove", handleMove);
      window.removeEventListener("touchend", handleEnd);
    };
  }, []);

  return (
    <>
      <div className={`map ${mode} tour-map`}>
        <div
          ref={containerRef}
          style={{
            position: "fixed",
            top: 50,
            left: drawerOpen ? 340 : 0,
            width: drawerOpen ? "calc(100% - 340px)" : "100%",
            height: "calc(100dvh - 50px)",
            transition: "left 225ms cubic-bezier(0,0,0.2,1), width 225ms cubic-bezier(0,0,0.2,1)",
            userSelect: dragging ? "none" : undefined,
          }}
        >
          <div ref={mapContainer} style={{ position: "absolute", inset: 0 }} />
          <div
            ref={inspectMapContainer}
            style={{
              position: "absolute",
              inset: 0,
              display: exploreOnly ? "none" : "block",
              clipPath: `inset(0 0 0 ${sliderPosition * 100}%)`,
              pointerEvents: "none",
              background: "#121212",
              transition: dragging || snapSlider ? undefined : "clip-path 300ms ease",
            }}
          />
          {/* Divider with snap handle (hidden in Explore-only mode) */}
          {!exploreOnly && (
          <div
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              // Clamp the rendered position so the handle never straddles the
              // viewport edge and get half-clipped at the extremes (0/1). The
              // clip-path above still uses the true sliderPosition, so the maps
              // collapse fully — only the grab handle is held a margin inward.
              left: `clamp(20px, ${sliderPosition * 100}%, calc(100% - 20px))`,
              width: 20,
              marginLeft: -10,
              cursor: "col-resize",
              // Sits between the map canvas (z-index auto/0, so the handle is
              // draggable) and MapLibre's control corners (z-index 2 in
              // maplibre-gl.css, so zoom/rotate/geolocate buttons stay
              // clickable). .maplibregl-map is position:relative with no
              // z-index, so it's not a stacking context and these compare
              // directly here.
              zIndex: 1,
              touchAction: "none",
              transition: dragging || snapSlider ? undefined : "left 300ms ease",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
            onMouseDown={handleDividerStart}
            onTouchStart={handleDividerStart}
            onDoubleClick={() => moveSlider(0.5)}
          >
            {/* Visible divider line */}
            <div style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: "50%",
              width: 4,
              marginLeft: -2,
              background: "#000",
              pointerEvents: "none",
            }} />
            {/* Handle pill with snap buttons */}
            <div style={{
              position: "relative",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              background: "rgba(0,0,0,0.8)",
              borderRadius: 14,
              padding: "6px 2px",
              boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
            }}>
              <button
                onClick={() => moveSlider(0)}
                onMouseDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                style={{
                  background: "none",
                  border: "none",
                  color: sliderPosition < 0.01 ? "rgba(255,255,255,0.2)" : "#fff",
                  cursor: sliderPosition < 0.01 ? "default" : "pointer",
                  padding: "2px 4px",
                  fontSize: 12,
                  lineHeight: 1,
                  display: "flex",
                }}
                title="Full inspect view"
                disabled={sliderPosition < 0.01}
              >
                ◀
              </button>
              <div style={{ display: "flex", flexDirection: "column", gap: 3, padding: "6px 0" }}>
                <div style={{ width: 10, height: 2, background: "rgba(255,255,255,0.35)", borderRadius: 1 }} />
                <div style={{ width: 10, height: 2, background: "rgba(255,255,255,0.35)", borderRadius: 1 }} />
                <div style={{ width: 10, height: 2, background: "rgba(255,255,255,0.35)", borderRadius: 1 }} />
              </div>
              <button
                onClick={() => moveSlider(1)}
                onMouseDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                style={{
                  background: "none",
                  border: "none",
                  color: sliderPosition > 0.99 ? "rgba(255,255,255,0.2)" : "#fff",
                  cursor: sliderPosition > 0.99 ? "default" : "pointer",
                  padding: "2px 4px",
                  fontSize: 12,
                  lineHeight: 1,
                  display: "flex",
                }}
                title="Full explore view"
                disabled={sliderPosition > 0.99}
              >
                ▶
              </button>
            </div>
          </div>
          )}
        </div>

        <FeaturePopup
          map={clickedMap || mapRef.current}
          coordinates={lastClickedCoords}
          features={features}
          onClose={() => setLastClickedCoords(null)}
          setActiveFeature={setActiveFeature}
          activeFeature={activeFeature}
        />

        <SgOverlayControl
          available={sgOverlayAvailable}
          mode={mode}
          showPlaces={sgShowPlaces}
          setShowPlaces={setSgShowPlaces}
          showMrt={sgShowMrt}
          setShowMrt={setSgShowMrt}
          filterTier={sgFilterTier}
          setFilterTier={setSgFilterTier}
          show3dBuildings={sgShow3dBuildings}
          setShow3dBuildings={handleToggle3dBuildings}
          weatherMode={weatherMode}
          setWeatherMode={setWeatherMode}
          showIsochrones={sgShowIsochrones}
          setShowIsochrones={handleToggleIsochrones}
          isochroneData={sgIsochroneData}
          isochroneLoading={sgIsochroneLoading}
          isochroneError={sgIsochroneError}
          onRecenterIsochrones={handleRecenterIsochrones}
          showTransitFlows={Boolean(transitFlows)}
          onToggleTransitFlows={handleToggleTransitFlows}
          transitFlowsLoading={sgFlowsLoading}
          onFlyToSingapore={() => {
            if (mapRef.current) {
              mapRef.current.flyTo({
                center: [103.8318, 1.3048],
                zoom: 15.5,
                pitch: sgShow3dBuildings ? 48 : 0,
                bearing: sgShow3dBuildings ? -14 : 0,
                duration: 900,
              });
            }
          }}
        />

        <SgTimeSlider
          flowData={transitFlows}
          mode={mode}
          hour={sgFlowHour}
          setHour={setSgFlowHour}
          dayOfWeek={sgFlowDay}
          setDayOfWeek={setSgFlowDay}
          flowFilter={sgFlowFilter}
          setFlowFilter={setSgFlowFilter}
          onClose={() => setTransitFlows?.(null)}
        />

        <SidePanel
          mode={mode}
          drawerOpen={drawerOpen}
          setDrawerOpen={setDrawerOpen}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          visibleTypes={visibleTypes}
          setVisibleTypes={setVisibleTypes}
          defaultVisibleTypes={defaultVisibleTypes}
          inspectVisibleTypes={inspectVisibleTypes}
          setInspectVisibleTypes={setInspectVisibleTypes}
          defaultInspectVisibleTypes={defaultInspectVisibleTypes}
          zoom={zoom}
          features={features}
          setFeatures={setFeatures}
          activeFeature={activeFeature}
          setActiveFeature={setActiveFeature}
        />
      </div>
    </>
  );
}

Map.propTypes = {
  mode: PropTypes.string.isRequired,
  language: PropTypes.string.isRequired,
  features: PropTypes.array.isRequired,
  setFeatures: PropTypes.func.isRequired,
  activeFeature: PropTypes.object,
  setActiveFeature: PropTypes.func.isRequired,
  zoom: PropTypes.number.isRequired,
  setZoom: PropTypes.func.isRequired,
  visibleTypes: PropTypes.array.isRequired,
  setVisibleTypes: PropTypes.func.isRequired,
  defaultVisibleTypes: PropTypes.array,
  inspectVisibleTypes: PropTypes.array.isRequired,
  setInspectVisibleTypes: PropTypes.func.isRequired,
  defaultInspectVisibleTypes: PropTypes.array,
  onMapReady: PropTypes.func,
  globeMode: PropTypes.bool.isRequired,
  pendingFeature: PropTypes.object,
  setPendingFeature: PropTypes.func.isRequired,
  initialPosition: PropTypes.object,
  initialSlider: PropTypes.number,
  exploreOnly: PropTypes.bool,
  onSliderChange: PropTypes.func,
  weatherMode: PropTypes.oneOf(["sunny", "rain"]),
  setWeatherMode: PropTypes.func,
  transitFlows: PropTypes.object,
  setTransitFlows: PropTypes.func,
};
