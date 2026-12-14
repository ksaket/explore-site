"use client";

import { useState } from "react";
import PropTypes from "prop-types";

const FILTER_OPTIONS = [
  { id: "all", label: "All" },
  { id: "acra_sfa", label: "ACRA+SFA" },
  { id: "acra", label: "ACRA" },
  { id: "sfa", label: "SFA" },
  { id: "grade_a", label: "Grade A" },
];

export default function SgOverlayControl({
  available,
  mode,
  showPlaces,
  setShowPlaces,
  showMrt,
  setShowMrt,
  filterTier,
  setFilterTier,
  onFlyToSingapore,
}) {
  const [collapsed, setCollapsed] = useState(true);
  if (!available) return null;

  const isDark = mode === "theme-dark";
  const bg = isDark ? "rgba(40, 40, 44, 0.80)" : "rgba(255, 255, 255, 0.86)";
  const border = isDark ? "0.5px solid rgba(255, 255, 255, 0.16)" : "0.5px solid rgba(60, 60, 67, 0.14)";
  const text = isDark ? "#F5F5F7" : "#1D1D1F";
  const subText = isDark ? "#98989D" : "#007AFF";

  return (
    <div
      style={{
        position: "absolute",
        left: 12,
        bottom: 48,
        zIndex: 15,
        background: bg,
        border,
        borderRadius: 12,
        padding: collapsed ? "6px 12px" : "10px 12px",
        color: text,
        fontSize: 12,
        fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
        minWidth: collapsed ? "auto" : 230,
        boxShadow: isDark ? "0 8px 24px rgba(0,0,0,0.35)" : "0 4px 16px rgba(0,0,0,0.08)",
        backdropFilter: "blur(24px) saturate(180%)",
        WebkitBackdropFilter: "blur(24px) saturate(180%)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <strong style={{ fontSize: 12 }}>
          SG Map Layers{(showPlaces || showMrt) ? " (On)" : ""}
        </strong>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          style={{
            background: "none",
            border: "none",
            color: subText,
            cursor: "pointer",
            fontSize: 11,
            padding: 0,
          }}
        >
          {collapsed ? "Show" : "Hide"}
        </button>
      </div>

      {!collapsed && (
        <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 7 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={showPlaces}
              onChange={(e) => setShowPlaces(e.target.checked)}
            />
            <span>Enriched Places (ACRA / SFA / URA)</span>
          </label>

          <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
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
                        border: active ? "1px solid #10b981" : border,
                        background: active ? "#10b981" : "transparent",
                        color: active ? "#052e16" : text,
                        fontWeight: active ? 600 : 400,
                        cursor: "pointer",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: "flex", gap: 8, fontSize: 10, color: subText, flexWrap: "wrap" }}>
                <span><b style={{ color: "#10b981" }}>●</b> ACRA+SFA</span>
                <span><b style={{ color: "#06b6d4" }}>●</b> ACRA UEN</span>
                <span><b style={{ color: "#f59e0b" }}>●</b> SFA Food</span>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={onFlyToSingapore}
            style={{
              marginTop: 2,
              padding: "5px 8px",
              borderRadius: 6,
              border,
              background: isDark ? "rgba(56, 189, 248, 0.16)" : "rgba(2, 132, 199, 0.12)",
              color: isDark ? "#7dd3fc" : "#0369a1",
              fontWeight: 600,
              fontSize: 11,
              cursor: "pointer",
            }}
          >
            Fly to Singapore (Downtown / Orchard)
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
  onFlyToSingapore: PropTypes.func.isRequired,
};
