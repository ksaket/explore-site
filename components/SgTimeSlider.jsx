"use client";

import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import {
  formatCompactCount,
  getCurrentSgtTime,
  getDayBucket,
  isWeekendDay,
  monthlyToAvgDaily,
} from "@/lib/sgFlowAnimation";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const FLOW_FILTERS = [
  { id: "both", label: "Both" },
  { id: "inflow", label: "Arrivals" },
  { id: "outflow", label: "Departures" },
];

function formatHourSgt(h) {
  const hh = String(Math.max(0, Math.min(23, Math.round(h)))).padStart(2, "0");
  return `${hh}:00`;
}

export default function SgTimeSlider({
  flowData,
  mode = "theme-light",
  hour,
  setHour,
  dayOfWeek,
  setDayOfWeek,
  flowFilter,
  setFlowFilter,
  onClose,
}) {
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(850);
  const [isMobile, setIsMobile] = useState(false);
  const [minimized, setMinimized] = useState(false);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  // Smooth hourly playback stepping through 00:00 -> 23:00 SGT
  useEffect(() => {
    if (!playing || !flowData) return;
    const id = setInterval(() => {
      setHour((prev) => (prev + 1) % 24);
    }, speedMs);
    return () => clearInterval(id);
  }, [playing, speedMs, flowData, setHour]);

  if (!flowData) return null;

  const sgtNow = getCurrentSgtTime();
  const isAtCurrentSgt = hour === sgtNow.hour && dayOfWeek === sgtNow.dayOfWeek;

  const isDark = mode === "theme-dark";
  const bucket = getDayBucket(dayOfWeek);
  const seriesIn = flowData.hourly_totals?.[bucket]?.in || Array(24).fill(0);
  const seriesOut = flowData.hourly_totals?.[bucket]?.out || Array(24).fill(0);

  const curInMonthly = Number(seriesIn[hour] || 0);
  const curOutMonthly = Number(seriesOut[hour] || 0);
  const curInDaily = monthlyToAvgDaily(curInMonthly, dayOfWeek);
  const curOutDaily = monthlyToAvgDaily(curOutMonthly, dayOfWeek);

  const maxBar = Math.max(
    1,
    ...seriesIn.map((v, idx) => Number(v || 0) + Number(seriesOut[idx] || 0))
  );

  const netPct =
    curInDaily + curOutDaily > 0
      ? Math.round(((curOutDaily - curInDaily) / (curInDaily + curOutDaily)) * 100)
      : 0;
  const surgeLabel =
    netPct >= 12
      ? `+${netPct}% Inflow`
      : netPct <= -12
      ? `${Math.abs(netPct)}% Outflow`
      : "Balanced";

  const bg = isDark ? "rgba(30, 30, 34, 0.88)" : "rgba(255, 255, 255, 0.90)";
  const border = isDark ? "0.5px solid rgba(255, 255, 255, 0.16)" : "0.5px solid rgba(60, 60, 67, 0.15)";
  const hairline = isDark ? "rgba(255, 255, 255, 0.10)" : "rgba(60, 60, 67, 0.10)";
  const text = isDark ? "#F5F5F7" : "#1D1D1F";
  const muted = isDark ? "#A1A1A6" : "#6E6E73";
  const accent = isDark ? "#0A84FF" : "#007AFF";
  const trackBg = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(118, 118, 128, 0.12)";
  const activePillBg = isDark ? "rgba(255, 255, 255, 0.20)" : "#FFFFFF";

  return (
    <div
      data-testid="sg-time-slider"
      style={{
        position: "fixed",
        left: isMobile ? 10 : "50%",
        right: isMobile ? 10 : "auto",
        bottom: isMobile ? "calc(120px + env(safe-area-inset-bottom, 0px))" : 24,
        transform: isMobile ? "none" : "translateX(-62%)",
        zIndex: 1040,
        width: isMobile ? "auto" : "min(560px, calc(100vw - 440px))",
        minWidth: isMobile ? 0 : 360,
        background: bg,
        border,
        borderRadius: 16,
        padding: isMobile ? "9px 11px 8px" : "11px 14px 10px",
        color: text,
        fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
        boxShadow: isDark ? "0 14px 36px rgba(0,0,0,0.45)" : "0 10px 30px rgba(0,0,0,0.12)",
        backdropFilter: "blur(28px) saturate(190%)",
        WebkitBackdropFilter: "blur(28px) saturate(190%)",
      }}
    >
      {/* Top Row: Play + Origin + Live Time + Tap-Out/Tap-In KPIs + Close */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: isMobile ? 6 : 10, flexWrap: isMobile ? "wrap" : "nowrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
          <button
            type="button"
            data-testid="time-slider-play"
            aria-label={playing ? "Pause hourly playback" : "Play hourly playback"}
            onClick={() => setPlaying((p) => !p)}
            style={{
              width: 30,
              height: 30,
              borderRadius: "50%",
              border: "none",
              background: accent,
              color: "#FFFFFF",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
              boxShadow: "0 2px 8px rgba(0, 122, 255, 0.30)",
            }}
          >
            {playing ? (
              <svg width={12} height={12} viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="4" width="4" height="16" rx="1" />
                <rect x="14" y="4" width="4" height="16" rx="1" />
              </svg>
            ) : (
              <svg width={12} height={12} viewBox="0 0 24 24" fill="currentColor" style={{ marginLeft: 1.5 }}>
                <polygon points="6,4 20,12 6,20" />
              </svg>
            )}
          </button>

          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
              <span
                data-testid="time-slider-clock"
                style={{ fontSize: 15, fontWeight: 700, letterSpacing: "-0.02em", fontVariantNumeric: "tabular-nums" }}
              >
                {formatHourSgt(hour)} SGT
              </span>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: accent }}>
                {dayOfWeek}
              </span>
              {isAtCurrentSgt ? (
                <span
                  data-testid="time-slider-now-badge"
                  style={{
                    fontSize: 9.5,
                    fontWeight: 700,
                    padding: "1px 6px",
                    borderRadius: 999,
                    background: "rgba(16, 185, 129, 0.16)",
                    color: "#059669",
                  }}
                >
                  NOW
                </span>
              ) : (
                <button
                  type="button"
                  data-testid="time-slider-jump-now"
                  onClick={() => {
                    const cur = getCurrentSgtTime();
                    setPlaying(false);
                    setHour(cur.hour);
                    setDayOfWeek(cur.dayOfWeek);
                  }}
                  title="Jump back to current Singapore time"
                  style={{
                    fontSize: 9.5,
                    fontWeight: 700,
                    padding: "1px 6px",
                    borderRadius: 999,
                    border: "none",
                    cursor: "pointer",
                    background: "rgba(0, 122, 255, 0.14)",
                    color: accent,
                  }}
                >
                  Now ↺
                </button>
              )}
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  padding: "1px 6px",
                  borderRadius: 999,
                  background:
                    netPct >= 12
                      ? "rgba(16, 185, 129, 0.14)"
                      : netPct <= -12
                      ? "rgba(249, 115, 22, 0.14)"
                      : trackBg,
                  color:
                    netPct >= 12 ? "#059669" : netPct <= -12 ? "#EA580C" : muted,
                }}
              >
                {surgeLabel}
              </span>
            </div>
            <div
              style={{
                fontSize: 10.5,
                color: muted,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                maxWidth: 225,
              }}
            >
              {flowData.origin?.name} · {flowData.mrt_count} MRT · {flowData.bus_count} Bus
            </div>
          </div>
        </div>

        {/* Live Tap-Out (Arrivals) & Tap-In (Departures) counters */}
        <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 7 : 10, flexShrink: 0 }}>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: isMobile ? 8.5 : 9.5, fontWeight: 600, color: "#059669", letterSpacing: "0.02em" }}>
              {isMobile ? "● IN" : "● ARRIVALS (TAP-OUT)"}
            </div>
            <div style={{ fontSize: isMobile ? 11.5 : 12.5, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
              {formatCompactCount(curOutDaily)}
              <span style={{ fontSize: 9.5, fontWeight: 500, color: muted }}>/hr</span>
            </div>
          </div>
          <div style={{ width: 1, height: 20, background: hairline }} />
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: isMobile ? 8.5 : 9.5, fontWeight: 600, color: "#EA580C", letterSpacing: "0.02em" }}>
              {isMobile ? "● OUT" : "● DEPARTURES (TAP-IN)"}
            </div>
            <div style={{ fontSize: isMobile ? 11.5 : 12.5, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
              {formatCompactCount(curInDaily)}
              <span style={{ fontSize: 9.5, fontWeight: 500, color: muted }}>/hr</span>
            </div>
          </div>
          {isMobile && (
            <button
              type="button"
              data-testid="time-slider-minimize"
              aria-label={minimized ? "Expand time slider" : "Minimize time slider"}
              onClick={() => setMinimized((m) => !m)}
              style={{
                background: trackBg,
                border: "none",
                width: 24,
                height: 24,
                borderRadius: "50%",
                color: muted,
                fontSize: 12,
                lineHeight: 1,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {minimized ? "▴" : "▾"}
            </button>
          )}
          {onClose && (
            <button
              type="button"
              aria-label="Close transit flow time slider"
              onClick={() => {
                setPlaying(false);
                onClose();
              }}
              style={{
                background: trackBg,
                border: "none",
                width: 24,
                height: 24,
                borderRadius: "50%",
                color: muted,
                fontSize: 13,
                lineHeight: 1,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* 24-Hour Stacked Sparkline + Scrubber Slider */}
      {!(isMobile && minimized) && (
      <>
      <div style={{ marginTop: 9, position: "relative" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(24, 1fr)",
            alignItems: "end",
            gap: 2,
            height: 30,
            padding: "0 2px",
          }}
        >
          {Array.from({ length: 24 }, (_, h) => {
            const vIn = Number(seriesIn[h] || 0);
            const vOut = Number(seriesOut[h] || 0);
            const hOut = Math.max(2, Math.round((vOut / maxBar) * 28));
            const hIn = Math.max(2, Math.round((vIn / maxBar) * 28));
            const isSelected = h === hour;
            return (
              <button
                key={h}
                type="button"
                title={`${formatHourSgt(h)} SGT — Arrivals ${formatCompactCount(monthlyToAvgDaily(vOut, dayOfWeek))}/hr · Departures ${formatCompactCount(monthlyToAvgDaily(vIn, dayOfWeek))}/hr`}
                onClick={() => setHour(h)}
                style={{
                  border: "none",
                  background: isSelected
                    ? isDark
                      ? "rgba(10,132,255,0.22)"
                      : "rgba(0,122,255,0.14)"
                    : "transparent",
                  borderRadius: 3,
                  padding: "0 1px",
                  height: 30,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-end",
                  gap: 1,
                  cursor: "pointer",
                }}
              >
                {(flowFilter === "both" || flowFilter === "outflow") && vIn > 0 && (
                  <div
                    style={{
                      width: "100%",
                      height: hIn,
                      borderRadius: 1.5,
                      background: isSelected ? "#EA580C" : "rgba(249, 115, 22, 0.55)",
                    }}
                  />
                )}
                {(flowFilter === "both" || flowFilter === "inflow") && vOut > 0 && (
                  <div
                    style={{
                      width: "100%",
                      height: hOut,
                      borderRadius: 1.5,
                      background: isSelected ? "#059669" : "rgba(16, 185, 129, 0.62)",
                    }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <input
          type="range"
          min={0}
          max={23}
          step={1}
          value={hour}
          data-testid="time-slider-range"
          aria-label="Hour of day SGT"
          onChange={(e) => setHour(Number(e.target.value))}
          style={{
            width: "100%",
            margin: "4px 0 0",
            accentColor: accent,
            cursor: "pointer",
            height: 4,
          }}
        />
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 9.5,
            color: muted,
            fontVariantNumeric: "tabular-nums",
            marginTop: 1,
          }}
        >
          <span>00:00</span>
          <span>06:00</span>
          <span>12:00</span>
          <span>18:00</span>
          <span>23:00</span>
        </div>
      </div>

      {/* Bottom Row: Day-of-Week Selector + Flow Filter + Speed */}
      <div
        style={{
          marginTop: 8,
          paddingTop: 7,
          borderTop: `1px solid ${hairline}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        {/* Day of Week Pills */}
        <div style={{ display: "inline-flex", gap: 2, padding: 2, borderRadius: 8, background: trackBg }}>
          {DAYS.map((d) => {
            const active = dayOfWeek === d;
            return (
              <button
                key={d}
                type="button"
                data-testid={`day-pill-${d}`}
                onClick={() => setDayOfWeek(d)}
                style={{
                  border: "none",
                  borderRadius: 6,
                  padding: "3px 6.5px",
                  fontSize: 10.5,
                  fontWeight: active ? 600 : 500,
                  background: active ? activePillBg : "transparent",
                  color: active ? text : muted,
                  cursor: "pointer",
                  boxShadow: active ? "0 1px 2px rgba(0,0,0,0.12)" : "none",
                }}
              >
                {d}
              </button>
            );
          })}
        </div>

        {/* Flow Direction Filter + Playback Speed */}
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <div style={{ display: "inline-flex", gap: 2, padding: 2, borderRadius: 8, background: trackBg }}>
            {FLOW_FILTERS.map((f) => {
              const active = flowFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  data-testid={`flow-filter-${f.id}`}
                  onClick={() => setFlowFilter(f.id)}
                  style={{
                    border: "none",
                    borderRadius: 6,
                    padding: "3px 7px",
                    fontSize: 10.5,
                    fontWeight: active ? 600 : 500,
                    background: active ? activePillBg : "transparent",
                    color: active ? text : muted,
                    cursor: "pointer",
                    boxShadow: active ? "0 1px 2px rgba(0,0,0,0.12)" : "none",
                  }}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            title="Toggle playback speed"
            onClick={() => setSpeedMs((s) => (s <= 450 ? 850 : 420))}
            style={{
              border: "none",
              borderRadius: 7,
              padding: "3px 6px",
              fontSize: 10,
              fontWeight: 600,
              background: trackBg,
              color: muted,
              cursor: "pointer",
            }}
          >
            {speedMs <= 450 ? "2×" : "1×"}
          </button>
        </div>
      </div>

      {/* Grounded LTA Source Note */}
      <div style={{ marginTop: 4, fontSize: 9.5, color: muted, display: "flex", justifyContent: "space-between" }}>
        <span>
          Source: {flowData.source || "LTA DataMall PV/Train & PV/Bus"} (
          {isWeekendDay(dayOfWeek) ? "Weekend/PH avg" : "Weekday avg"})
        </span>
        <span>Peak {isWeekendDay(dayOfWeek) ? formatHourSgt(flowData.peak_weekend_hour ?? 17) : formatHourSgt(flowData.peak_weekday_hour ?? 18)}</span>
      </div>
      </>
      )}
    </div>
  );
}

SgTimeSlider.propTypes = {
  flowData: PropTypes.object,
  mode: PropTypes.string,
  hour: PropTypes.number.isRequired,
  setHour: PropTypes.func.isRequired,
  dayOfWeek: PropTypes.string.isRequired,
  setDayOfWeek: PropTypes.func.isRequired,
  flowFilter: PropTypes.oneOf(["both", "inflow", "outflow"]).isRequired,
  setFlowFilter: PropTypes.func.isRequired,
  onClose: PropTypes.func,
};
