"use client";

import { useEffect, useState } from "react";
import PropTypes from "prop-types";

const FILTER_OPTIONS = [
  { id: "all", label: "All" },
  { id: "acra_sfa", label: "ACRA+SFA" },
  { id: "acra", label: "ACRA" },
  { id: "sfa", label: "SFA" },
  { id: "grade_a", label: "Grade A" },
];

function SunGlyph({ color = "currentColor" }) {
  return (
    <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

SunGlyph.propTypes = { color: PropTypes.string };

function RainGlyph({ color = "currentColor" }) {
  return (
    <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
      <path d="M16 14v6M8 14v6M12 16v6" />
    </svg>
  );
}

RainGlyph.propTypes = { color: PropTypes.string };

export default function SgOverlayControl({
  available,
  mode,
  showPlaces,
  setShowPlaces,
  showMrt,
  setShowMrt,
  filterTier,
  setFilterTier,
  show3dBuildings = false,
  setShow3dBuildings,
  weatherMode = "sunny",
  setWeatherMode,
  showIsochrones = false,
  setShowIsochrones,
  isochroneData = null,
  isochroneLoading = false,
  isochroneError = "",
  onRecenterIsochrones,
  showTransitFlows = false,
  onToggleTransitFlows,
  transitFlowsLoading = false,
  onFlyToSingapore,
}) {
  const [collapsed, setCollapsed] = useState(true);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  const isDark = mode === "theme-dark";
  const bg = isDark ? "rgba(32, 32, 36, 0.84)" : "rgba(255, 255, 255, 0.88)";
  const border = isDark ? "0.5px solid rgba(255, 255, 255, 0.16)" : "0.5px solid rgba(60, 60, 67, 0.14)";
  const hairline = isDark ? "rgba(255, 255, 255, 0.10)" : "rgba(60, 60, 67, 0.10)";
  const text = isDark ? "#F5F5F7" : "#1D1D1F";
  const muted = isDark ? "#A1A1A6" : "#6E6E73";
  const accent = isDark ? "#0A84FF" : "#007AFF";
  const segTrack = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(118, 118, 128, 0.12)";
  const segActiveBg = isDark ? "rgba(255, 255, 255, 0.18)" : "#FFFFFF";

  const activeTags = [];
  if (show3dBuildings) activeTags.push("3D");
  if (showIsochrones) activeTags.push("Walk");
  if (showTransitFlows) activeTags.push("Flows");
  if (weatherMode === "rain") activeTags.push("Rain");
  if (showPlaces || showMrt) activeTags.push("POIs");

  const rings = isochroneData?.rings || [];

  return (
    <div
      data-testid="sg-overlay-control"
      style={{
        position: "absolute",
        left: isMobile ? (collapsed ? 58 : 10) : 12,
        top: isMobile ? (collapsed ? 14 : 62) : "auto",
        bottom: isMobile ? "auto" : 48,
        zIndex: 25,
        background: bg,
        border,
        borderRadius: 14,
        padding: collapsed ? (isMobile ? "6px 10px" : "7px 12px") : "11px 13px",
        color: text,
        fontSize: 12,
        fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
        minWidth: collapsed ? "auto" : isMobile ? 248 : 264,
        maxWidth: isMobile ? "calc(100vw - 20px)" : 288,
        maxHeight: isMobile && !collapsed ? "55dvh" : "none",
        overflowY: isMobile && !collapsed ? "auto" : "visible",
        boxShadow: isDark ? "0 8px 24px rgba(0,0,0,0.38)" : "0 6px 20px rgba(0,0,0,0.09)",
        backdropFilter: "blur(24px) saturate(180%)",
        WebkitBackdropFilter: "blur(24px) saturate(180%)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <strong style={{ fontSize: 12, fontWeight: 600, letterSpacing: "-0.01em" }}>
            {isMobile && collapsed ? "Layers" : "SG Map Layers"}
          </strong>
          {activeTags.length > 0 && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 600,
                color: accent,
                background: isDark ? "rgba(10, 132, 255, 0.16)" : "rgba(0, 122, 255, 0.10)",
                padding: "1px 6px",
                borderRadius: 999,
              }}
            >
              {activeTags.join(" · ")}
            </span>
          )}
        </div>
        <button
          type="button"
          data-testid="sg-overlay-toggle"
          onClick={() => setCollapsed((c) => !c)}
          style={{
            background: "none",
            border: "none",
            color: accent,
            cursor: "pointer",
            fontSize: 11,
            fontWeight: 600,
            padding: 0,
          }}
        >
          {collapsed ? "Show" : "Hide"}
        </button>
      </div>

      {!collapsed && (
        <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 9 }}>
          {/* Weather / Lighting Mode Segmented Control */}
          {setWeatherMode && (
            <div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 2,
                  padding: 2,
                  borderRadius: 9,
                  background: segTrack,
                }}
              >
                {[
                  { id: "sunny", label: "Sunny", Icon: SunGlyph, activeColor: "#D97706" },
                  { id: "rain", label: "Rainy", Icon: RainGlyph, activeColor: "#0284C7" },
                ].map(({ id, label, Icon, activeColor }) => {
                  const active = weatherMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      data-testid={`weather-mode-${id}`}
                      onClick={() => setWeatherMode(id)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 5,
                        padding: "5px 8px",
                        borderRadius: 7,
                        border: "none",
                        background: active ? segActiveBg : "transparent",
                        color: active ? text : muted,
                        fontWeight: active ? 600 : 500,
                        fontSize: 11.5,
                        cursor: "pointer",
                        boxShadow: active
                          ? isDark
                            ? "0 1px 3px rgba(0,0,0,0.4)"
                            : "0 1px 3px rgba(0,0,0,0.10)"
                          : "none",
                        transition: "all 140ms ease",
                      }}
                    >
                      <Icon color={active ? activeColor : muted} />
                      {label}
                    </button>
                  );
                })}
              </div>
              <div style={{ fontSize: 10, color: muted, marginTop: 4 }}>
                {weatherMode === "rain"
                  ? "Monsoon light · prioritizes LTA covered linkways"
                  : "Directional sun · balances tree canopy & shelter"}
              </div>
            </div>
          )}

          <div style={{ height: 1, background: hairline }} />

          {/* 3D Buildings Toggle */}
          {setShow3dBuildings && (
            <label
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                cursor: "pointer",
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <input
                  type="checkbox"
                  data-testid="toggle-3d-buildings"
                  checked={show3dBuildings}
                  onChange={(e) => setShow3dBuildings(e.target.checked)}
                />
                <span style={{ fontWeight: 500 }}>3D Buildings</span>
              </span>
              <span style={{ fontSize: 10, color: muted }}>Pitch 48°</span>
            </label>
          )}

          {/* Live Walk-Time Isochrones Toggle */}
          {setShowIsochrones && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  cursor: "pointer",
                }}
              >
                <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  <input
                    type="checkbox"
                    data-testid="toggle-walk-isochrones"
                    checked={showIsochrones}
                    onChange={(e) => setShowIsochrones(e.target.checked)}
                  />
                  <span style={{ fontWeight: 500 }}>Walk Isochrones</span>
                </span>
                <span style={{ fontSize: 10, color: muted }}>5 · 10 · 15m</span>
              </label>

              {showIsochrones && (
                <div
                  style={{
                    padding: "7px 8px",
                    borderRadius: 9,
                    background: isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.035)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 5,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                    <span style={{ fontSize: 10.5, color: muted }}>
                      {isochroneLoading
                        ? "Computing pgRouting rings…"
                        : "Click map to move walk pin"}
                    </span>
                    {onRecenterIsochrones && (
                      <button
                        type="button"
                        onClick={onRecenterIsochrones}
                        disabled={isochroneLoading}
                        style={{
                          background: "none",
                          border: "none",
                          color: accent,
                          fontSize: 10.5,
                          fontWeight: 600,
                          cursor: isochroneLoading ? "default" : "pointer",
                          padding: 0,
                        }}
                      >
                        Here
                      </button>
                    )}
                  </div>

                  {isochroneError && (
                    <div style={{ fontSize: 10.5, color: "#FF3B30" }}>{isochroneError}</div>
                  )}

                  {rings.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      {rings.map((ring) => (
                        <div
                          key={ring.minutes}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            fontSize: 10.5,
                            gap: 6,
                          }}
                        >
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 600 }}>
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: 3,
                                background: ring.fill_color || accent,
                                border: `1px solid ${ring.stroke_color || accent}`,
                                display: "inline-block",
                              }}
                            />
                            {ring.minutes}m
                          </span>
                          <span style={{ color: muted }}>
                            {ring.area_sqkm.toFixed(2)} km² · {ring.mrt_exits} MRT ·{" "}
                            {weatherMode === "rain"
                              ? `${ring.rain_sheltered_pct}% dry`
                              : `${Math.min(100, Math.round(ring.rain_sheltered_pct + ring.tree_shaded_pct))}% shade`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Live Transit Footfall Flow Arcs + Time Slider Toggle */}
          {onToggleTransitFlows && (
            <label
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                cursor: "pointer",
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <input
                  type="checkbox"
                  data-testid="toggle-transit-flows"
                  checked={showTransitFlows}
                  onChange={(e) => onToggleTransitFlows(e.target.checked)}
                />
                <span style={{ fontWeight: 500 }}>Transit Footfall Flows</span>
              </span>
              <span style={{ fontSize: 10, color: muted }}>
                {transitFlowsLoading ? "Loading…" : "24h Arcs"}
              </span>
            </label>
          )}

          {available && (
            <>
              <div style={{ height: 1, background: hairline }} />

              <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={showPlaces}
                  onChange={(e) => setShowPlaces(e.target.checked)}
                />
                <span>Enriched Places (ACRA / SFA / URA)</span>
              </label>

              <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={showMrt}
                  onChange={(e) => setShowMrt(e.target.checked)}
                />
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#ec4899", display: "inline-block" }} />
                  LTA MRT / LRT Exits (613)
                </span>
              </label>

              {showPlaces && (
                <>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
                    {FILTER_OPTIONS.map((opt) => {
                      const active = filterTier === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFilterTier(opt.id)}
                          style={{
                            fontSize: 11,
                            padding: "3px 7px",
                            borderRadius: 999,
                            border: active ? "1px solid #34C759" : border,
                            background: active ? "#34C759" : "transparent",
                            color: active ? "#FFFFFF" : text,
                            fontWeight: active ? 600 : 400,
                            cursor: "pointer",
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ display: "flex", gap: 8, fontSize: 10, color: muted, flexWrap: "wrap" }}>
                    <span><b style={{ color: "#10b981" }}>●</b> ACRA+SFA</span>
                    <span><b style={{ color: "#06b6d4" }}>●</b> ACRA UEN</span>
                    <span><b style={{ color: "#f59e0b" }}>●</b> SFA Food</span>
                  </div>
                </>
              )}
            </>
          )}

          <button
            type="button"
            onClick={onFlyToSingapore}
            style={{
              marginTop: 2,
              padding: "6px 9px",
              borderRadius: 8,
              border: "none",
              background: isDark ? "rgba(10, 132, 255, 0.18)" : "rgba(0, 122, 255, 0.10)",
              color: accent,
              fontWeight: 600,
              fontSize: 11.5,
              cursor: "pointer",
            }}
          >
            Fly to Orchard / Downtown
          </button>
        </div>
      )}
    </div>
  );
}

SgOverlayControl.propTypes = {
  available: PropTypes.bool.isRequired,
  mode: PropTypes.string.isRequired,
  showPlaces: PropTypes.bool.isRequired,
  setShowPlaces: PropTypes.func.isRequired,
  showMrt: PropTypes.bool.isRequired,
  setShowMrt: PropTypes.func.isRequired,
  filterTier: PropTypes.string.isRequired,
  setFilterTier: PropTypes.func.isRequired,
  show3dBuildings: PropTypes.bool,
  setShow3dBuildings: PropTypes.func,
  weatherMode: PropTypes.oneOf(["sunny", "rain"]),
  setWeatherMode: PropTypes.func,
  showIsochrones: PropTypes.bool,
  setShowIsochrones: PropTypes.func,
  isochroneData: PropTypes.object,
  isochroneLoading: PropTypes.bool,
  isochroneError: PropTypes.string,
  onRecenterIsochrones: PropTypes.func,
  showTransitFlows: PropTypes.bool,
  onToggleTransitFlows: PropTypes.func,
  transitFlowsLoading: PropTypes.bool,
  onFlyToSingapore: PropTypes.func.isRequired,
};
