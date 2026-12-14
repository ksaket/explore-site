"use client";

import { useState, useEffect, useRef } from "react";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import IconButton from "@mui/material/IconButton";
import InputBase from "@mui/material/InputBase";
import Chip from "@mui/material/Chip";
import Button from "@mui/material/Button";
import Collapse from "@mui/material/Collapse";
import CircularProgress from "@mui/material/CircularProgress";
import Tooltip from "@mui/material/Tooltip";
import PropTypes from "prop-types";
import { useMapInstance } from "@/lib/MapContext";
import {
  fetchChatPrompts,
  fetchChatStatus,
  fetchUserMemory,
  forgetUserMemory,
  getCookieConsent,
  setCookieConsent,
  getStoredApiKey,
  setStoredApiKey,
  runSpatialChat,
  renderChatMapAction,
  clearMcpResultsFromMap,
} from "@/lib/sgMcpSearch";

function newSessionId() {
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const MIN_WIDTH = 300;
const DEFAULT_WIDTH = 350;
const EXPANDED_WIDTH = 520;
const MAX_WIDTH = 680;

const FALLBACK_PROMPTS = [
  { persona: "Commuter", prompt: "How busy is Orchard MRT & ION Orchard right now vs peak hours?" },
  { persona: "Commuter", prompt: "What's the driest sheltered walk to MRT from 520201 in rain?" },
  { persona: "Commuter", prompt: "Find coffee spots from 19 Balmoral Road" },
  { persona: "Car Rider", prompt: "What are my chances of finding parking near Suntec City right now?" },
  { persona: "Car Rider", prompt: "How fast is parking filling up near ION Orchard (238801)?" },
  { persona: "Business Owner", prompt: "Find top opportunities to open a coffee shop with high HDB residents" },
  { persona: "Business Owner", prompt: "Give me a full business site dossier for 520201 for a coffee shop" },
  { persona: "Business Owner", prompt: "Compare Tampines vs Punggol for opening a weekend bakery" },
  { persona: "Business Owner", prompt: "Where is active construction and new business growth in Jurong East?" },
  { persona: "Business Owner", prompt: "Find top B2B industrial rooftop solar leads in Tuas" },
  { persona: "Climate / Urban", prompt: "Map urban heat island and cooling micro-climate in Jurong East" },
  { persona: "Maritime", prompt: "Count ships and dark vessels anchored off Tuas Mega Port and Jurong Island" },
];

const APPLE_FONT =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, sans-serif';

// Authentic Apple Maps (macOS Sequoia / iOS 18) translucent vibrancy palette
function getPalette(isDark) {
  if (isDark) {
    return {
      panelBg: "rgba(28, 28, 30, 0.78)",
      headerBg: "rgba(38, 38, 40, 0.72)",
      surfaceBg: "rgba(44, 44, 46, 0.86)",
      surfaceHover: "rgba(58, 58, 60, 0.92)",
      insetBg: "rgba(118, 118, 128, 0.24)",
      thumbBg: "rgba(99, 99, 102, 0.85)",
      border: "rgba(255, 255, 255, 0.16)",
      borderSubtle: "rgba(255, 255, 255, 0.09)",
      cardShadow: "0 2px 8px rgba(0, 0, 0, 0.28), 0 0 0 0.5px rgba(255, 255, 255, 0.08)",
      textPrimary: "#F5F5F7",
      textSecondary: "#98989D",
      accent: "#0A84FF",
      accentSoft: "rgba(10, 132, 255, 0.16)",
      userBubbleBg: "#0A84FF",
      userBubbleText: "#FFFFFF",
      gridLine: "rgba(255, 255, 255, 0.10)",
      tone: {
        good: { dot: "#30D158", text: "#30D158", bg: "rgba(48, 209, 88, 0.15)", bar: "#30D158" },
        warn: { dot: "#FF453A", text: "#FF6961", bg: "rgba(255, 69, 58, 0.16)", bar: "#FF453A" },
        info: { dot: "#0A84FF", text: "#64D2FF", bg: "rgba(10, 132, 255, 0.15)", bar: "#0A84FF" },
      },
    };
  }
  return {
    panelBg: "rgba(246, 247, 250, 0.78)",
    headerBg: "rgba(255, 255, 255, 0.68)",
    surfaceBg: "rgba(255, 255, 255, 0.88)",
    surfaceHover: "rgba(255, 255, 255, 0.98)",
    insetBg: "rgba(118, 118, 128, 0.12)",
    thumbBg: "#FFFFFF",
    border: "rgba(255, 255, 255, 0.78)",
    borderSubtle: "rgba(60, 60, 67, 0.10)",
    cardShadow: "0 1px 3px rgba(0, 0, 0, 0.06), 0 0 0 0.5px rgba(60, 60, 67, 0.08)",
    textPrimary: "#1D1D1F",
    textSecondary: "#6E6E73",
    accent: "#007AFF",
    accentSoft: "rgba(0, 122, 255, 0.11)",
    userBubbleBg: "#007AFF",
    userBubbleText: "#FFFFFF",
    gridLine: "rgba(60, 60, 67, 0.10)",
    tone: {
      good: { dot: "#34C759", text: "#1B8A3D", bg: "rgba(52, 199, 89, 0.12)", bar: "#34C759" },
      warn: { dot: "#FF3B30", text: "#D70015", bg: "rgba(255, 59, 48, 0.11)", bar: "#FF3B30" },
      info: { dot: "#007AFF", text: "#0051D5", bg: "rgba(0, 122, 255, 0.10)", bar: "#007AFF" },
    },
  };
}

// Crisp inline SVG UI icons (zero external font dependency — fixes raw icon-name text!)
function UiIcon({ name, size = 16, color = "currentColor" }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    style: { display: "block", flexShrink: 0 },
  };
  switch (name) {
    case "send":
      return (
        <svg {...common}>
          <path d="M12 19V5" />
          <path d="m5 12 7-7 7 7" />
        </svg>
      );
    case "reset":
      return (
        <svg {...common}>
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
          <path d="M3 3v5h5" />
        </svg>
      );
    case "expand":
      return (
        <svg {...common}>
          <path d="M15 3h6v6" />
          <path d="M9 21H3v-6" />
          <path d="m21 3-7 7" />
          <path d="m3 21 7-7" />
        </svg>
      );
    case "compact":
      return (
        <svg {...common}>
          <path d="M4 14h6v6" />
          <path d="M20 10h-6V4" />
          <path d="m14 10 7-7" />
          <path d="m3 21 7-7" />
        </svg>
      );
    case "chevronRight":
      return (
        <svg {...common}>
          <path d="m9 18 6-6-6-6" />
        </svg>
      );
    case "spark":
      return (
        <svg {...common}>
          <path d="M12 3 9.8 8.8 4 11l5.8 2.2L12 19l2.2-5.8L20 11l-5.8-2.2Z" />
        </svg>
      );
    case "key":
      return (
        <svg {...common}>
          <circle cx="7.5" cy="15.5" r="4.5" />
          <path d="m21 2-9.6 9.6" />
          <path d="m15.5 7.5 3 3L22 7l-3-3" />
        </svg>
      );
    default:
      return null;
  }
}

UiIcon.propTypes = {
  name: PropTypes.string.isRequired,
  size: PropTypes.number,
  color: PropTypes.string,
};

// Semantic inline SVG icons for POIs, MRT, Bus, Parking, Opportunities, and Construction
function EntityIcon({ kind, size = 14 }) {
  const palette = {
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
    place: "#3b82f6",
  };
  const color = palette[kind] || palette.place;
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: color,
    strokeWidth: 2.1,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    style: { display: "block", flexShrink: 0 },
  };
  switch (kind) {
    case "coffee":
      return (
        <svg {...common}>
          <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
          <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
          <line x1="6" y1="2" x2="6" y2="4" />
          <line x1="10" y1="2" x2="10" y2="4" />
          <line x1="14" y1="2" x2="14" y2="4" />
        </svg>
      );
    case "food":
      return (
        <svg {...common}>
          <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
          <path d="M7 2v20" />
          <path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
        </svg>
      );
    case "mrt":
      return (
        <svg {...common}>
          <rect x="5" y="3" width="14" height="14" rx="3" />
          <path d="M5 10h14" />
          <path d="M9 14h.01M15 14h.01" />
          <path d="m8 17-2 4M16 17l2 4" />
        </svg>
      );
    case "bus":
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="14" rx="2.5" />
          <path d="M4 11h16" />
          <path d="M8 15h.01M16 15h.01" />
          <path d="M6 18v2M18 18v2" />
        </svg>
      );
    case "parking":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="4" />
          <path d="M9 17V7h4a3 3 0 0 1 0 6H9" />
        </svg>
      );
    case "opportunity":
      return (
        <svg {...common}>
          <polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.8 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2" />
        </svg>
      );
    case "construction":
      return (
        <svg {...common}>
          <path d="m10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.1l-8-14a2 2 0 0 0-3.4 0Z" />
          <path d="M12 9v4M12 17h.01" />
        </svg>
      );
    case "solar":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      );
    case "heat":
      return (
        <svg {...common}>
          <path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0Z" />
        </svg>
      );
    case "cool":
      return (
        <svg {...common}>
          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
          <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
        </svg>
      );
    case "ship":
      return (
        <svg {...common}>
          <path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 .6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
          <path d="M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.9.94 5.34 2.81 7.76" />
          <path d="M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6" />
          <path d="M12 10v4M12 2v3" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
      );
  }
}

EntityIcon.propTypes = {
  kind: PropTypes.string,
  size: PropTypes.number,
};

// Blinking live status beacon for real-time LTA feeds (parking, MRT crowd)
function LiveBeacon({ label = "LIVE", color = "#10b981" }) {
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.45,
        px: 0.6,
        py: 0.1,
        borderRadius: 999,
        bgcolor: "rgba(16, 185, 129, 0.14)",
        color,
        fontSize: "0.6rem",
        fontWeight: 700,
        letterSpacing: 0.4,
        lineHeight: 1.2,
      }}
    >
      <Box
        component="span"
        sx={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          bgcolor: color,
          boxShadow: `0 0 0 0 ${color}`,
          "@keyframes sgLivePulse": {
            "0%": { opacity: 1, transform: "scale(1)", boxShadow: `0 0 0 0 ${color}aa` },
            "60%": { opacity: 0.45, transform: "scale(1.25)", boxShadow: `0 0 0 5px ${color}00` },
            "100%": { opacity: 1, transform: "scale(1)", boxShadow: `0 0 0 0 ${color}00` },
          },
          animation: "sgLivePulse 1.3s ease-in-out infinite",
        }}
      />
      {label}
    </Box>
  );
}

LiveBeacon.propTypes = {
  label: PropTypes.string,
  color: PropTypes.string,
};

// Zero-dependency responsive SVG analytics charts (24h trend lines & comparison bars)
function AnalyticsChart({ chart, palette }) {
  if (!chart) return null;

  if (chart.type === "line" && chart.series?.length > 0 && chart.x_labels?.length > 1) {
    const W = 296;
    const H = 108;
    const padL = 28;
    const padR = 8;
    const padT = 10;
    const padB = 20;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;
    const n = chart.x_labels.length;
    const allVals = chart.series.flatMap((s) => s.values || []);
    const maxV = Math.max(1, ...allVals);

    const toX = (i) => padL + (i / Math.max(1, n - 1)) * innerW;
    const toY = (v) => padT + innerH - (v / maxV) * innerH;

    const tickIdx = [0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1];

    return (
      <Box
        data-testid="sg-analytics-chart"
        sx={{
          mt: 1,
          p: 0.9,
          borderRadius: 1.5,
          border: "1px solid",
          borderColor: palette.borderSubtle,
          bgcolor: palette.panelBg,
        }}
      >
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 0.4, gap: 0.5 }}>
          <Typography variant="caption" sx={{ fontSize: "0.68rem", fontWeight: 700, color: palette.textPrimary }}>
            {chart.title}
          </Typography>
          {chart.live && <LiveBeacon />}
        </Box>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
          {[0, 0.5, 1].map((frac, idx) => {
            const y = padT + innerH * (1 - frac);
            const val = Math.round(maxV * frac);
            return (
              <g key={idx}>
                <line x1={padL} y1={y} x2={W - padR} y2={y} stroke={palette.gridLine} strokeWidth="1" />
                <text x={padL - 4} y={y + 3} textAnchor="end" fontSize="8" fill={palette.textSecondary}>
                  {val}
                </text>
              </g>
            );
          })}
          {chart.series.map((s, sIdx) => {
            const pts = (s.values || []).map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(" ");
            const areaPts = `${padL},${padT + innerH} ${pts} ${toX(n - 1).toFixed(1)},${padT + innerH}`;
            let peakI = 0;
            (s.values || []).forEach((v, i) => {
              if (v > (s.values[peakI] ?? -1)) peakI = i;
            });
            return (
              <g key={sIdx}>
                {sIdx === 0 && (
                  <polygon points={areaPts} fill={s.color || palette.accent} fillOpacity="0.13" />
                )}
                <polyline
                  fill="none"
                  stroke={s.color || palette.accent}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={pts}
                />
                <circle
                  cx={toX(peakI)}
                  cy={toY(s.values[peakI] || 0)}
                  r="3.2"
                  fill={s.color || palette.accent}
                  stroke="#ffffff"
                  strokeWidth="1.2"
                />
              </g>
            );
          })}
          {tickIdx.map((idx) => (
            <text
              key={idx}
              x={toX(idx)}
              y={H - 4}
              textAnchor="middle"
              fontSize="8"
              fill={palette.textSecondary}
            >
              {chart.x_labels[idx]}
            </text>
          ))}
        </svg>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: 0.35 }}>
          <Box sx={{ display: "flex", gap: 1.25 }}>
            {chart.series.map((s, i) => (
              <Box key={i} sx={{ display: "inline-flex", alignItems: "center", gap: 0.45 }}>
                <Box sx={{ width: 8, height: 3, borderRadius: 1, bgcolor: s.color || palette.accent }} />
                <Typography variant="caption" sx={{ fontSize: "0.62rem", color: palette.textSecondary }}>
                  {s.name}
                </Typography>
              </Box>
            ))}
          </Box>
          {chart.unit && (
            <Typography variant="caption" sx={{ fontSize: "0.6rem", color: palette.textSecondary }}>
              Peak {Math.round(maxV)} {chart.unit}
            </Typography>
          )}
        </Box>
      </Box>
    );
  }

  if (chart.type === "bar" && chart.items?.length > 0) {
    const maxVal = Math.max(1, ...chart.items.map((it) => Number(it.value) || 0));
    return (
      <Box
        data-testid="sg-analytics-chart"
        sx={{
          mt: 1,
          p: 0.9,
          borderRadius: 1.5,
          border: "1px solid",
          borderColor: palette.borderSubtle,
          bgcolor: palette.panelBg,
        }}
      >
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 0.65, gap: 0.5 }}>
          <Typography variant="caption" sx={{ fontSize: "0.68rem", fontWeight: 700, color: palette.textPrimary }}>
            {chart.title}
          </Typography>
          {chart.live && <LiveBeacon />}
        </Box>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.55 }}>
          {chart.items.map((it, idx) => {
            const pct = Math.max(4, Math.min(100, ((Number(it.value) || 0) / maxVal) * 100));
            const t = palette.tone[it.tone] || palette.tone.info;
            const barColor = it.color || t.bar;
            const textColor = it.color || t.text;
            return (
              <Box key={idx}>
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 0.5, mb: 0.2 }}>
                  <Typography variant="caption" noWrap sx={{ fontSize: "0.66rem", color: palette.textPrimary, fontWeight: 500 }}>
                    {it.label}
                  </Typography>
                  <Typography variant="caption" noWrap sx={{ fontSize: "0.65rem", color: textColor, fontWeight: 700 }}>
                    {it.value}{chart.unit || ""}{it.note ? ` · ${it.note}` : ""}
                  </Typography>
                </Box>
                <Box sx={{ height: 6, borderRadius: 99, bgcolor: palette.gridLine, overflow: "hidden" }}>
                  <Box sx={{ width: `${pct}%`, height: "100%", borderRadius: 99, bgcolor: barColor, transition: "width 0.35s ease" }} />
                </Box>
              </Box>
            );
          })}
        </Box>
      </Box>
    );
  }

  return null;
}

AnalyticsChart.propTypes = {
  chart: PropTypes.object,
  palette: PropTypes.object.isRequired,
};

function InlineBold({ text, color }) {
  if (!text) return null;
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <Typography variant="body2" sx={{ fontSize: "0.82rem", lineHeight: 1.45, color }}>
      {parts.map((part, idx) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={idx}>{part.slice(2, -2)}</strong>
        ) : (
          <span key={idx}>{part}</span>
        )
      )}
    </Typography>
  );
}

InlineBold.propTypes = {
  text: PropTypes.string,
  color: PropTypes.string,
};

function AssistantMessage({ data, palette, onFlyTo, onPrompt }) {
  const [showAllCards, setShowAllCards] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const cards = data.cards || [];
  const visibleCards = showAllCards ? cards : cards.slice(0, 3);
  const hasMoreCards = cards.length > 3;
  const details = data.details || [];
  const followUps = data.follow_ups || [];
  const citations = data.citations || [];
  const hasLive = (data.live_sources || []).length > 0;
  const isBlocked =
    data.mode_used === "guardrail" || data.grounding?.policy_status === "blocked";

  return (
    <Box
      data-testid={isBlocked ? "sg-guardrail-msg" : "sg-assistant-msg"}
      sx={{
        width: "100%",
        p: 1.4,
        borderRadius: "16px",
        bgcolor: palette.surfaceBg,
        boxShadow: isBlocked
          ? `0 0 0 1.5px ${palette.tone.warn.dot}, ${palette.cardShadow}`
          : palette.cardShadow,
        borderLeft: isBlocked ? `3px solid ${palette.tone.warn.dot}` : "none",
      }}
    >
      {/* Live telemetry strip when real-time LTA feeds are active */}
      {hasLive && (
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 0.75 }}>
          <LiveBeacon label="LIVE TELEMETRY" />
          <Typography variant="caption" noWrap sx={{ fontSize: "0.62rem", color: palette.textSecondary }}>
            {data.live_sources.join(" · ")}
          </Typography>
        </Box>
      )}

      {/* 3-Column Scannable KPI Strip */}
      {data.metrics?.length > 0 && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: `repeat(${Math.min(3, data.metrics.length)}, minmax(0, 1fr))`,
            gap: 0.65,
            mb: 1,
          }}
        >
          {data.metrics.slice(0, 3).map((met, idx) => {
            const t = palette.tone[met.tone] || palette.tone.info;
            return (
              <Box
                key={idx}
                sx={{
                  px: 0.85,
                  py: 0.55,
                  borderRadius: 1.5,
                  bgcolor: t.bg,
                  minWidth: 0,
                }}
              >
                <Typography
                  variant="caption"
                  noWrap
                  sx={{ display: "block", fontSize: "0.64rem", color: palette.textSecondary, lineHeight: 1.15 }}
                >
                  {met.label}
                </Typography>
                <Typography
                  variant="caption"
                  noWrap
                  sx={{ display: "block", fontWeight: 700, fontSize: "0.75rem", color: t.text }}
                >
                  {met.value}
                </Typography>
              </Box>
            );
          })}
        </Box>
      )}

      {/* Subtle Memory Context Pill when follow-up or remembered home was used */}
      {data.memory_note && (
        <Typography
          variant="caption"
          sx={{
            display: "block",
            fontSize: "0.63rem",
            color: palette.accent,
            mb: 0.55,
            fontWeight: 600,
          }}
        >
          ↻ {data.memory_note}
        </Typography>
      )}

      {/* Single Crisp Headline */}
      <InlineBold text={data.reply} color={palette.textPrimary} />

      {/* Walk Shelter & Shade Map Color Legend */}
      {data.route_legend?.length > 0 && (
        <Box
          data-testid="sg-route-legend"
          sx={{
            mt: 0.85,
            display: "flex",
            flexWrap: "wrap",
            gap: 1,
            px: 0.85,
            py: 0.45,
            borderRadius: 1.25,
            bgcolor: palette.panelBg,
            border: "1px solid",
            borderColor: palette.borderSubtle,
          }}
        >
          {data.route_legend.map((item, lIdx) => (
            <Box key={lIdx} sx={{ display: "inline-flex", alignItems: "center", gap: 0.45 }}>
              <Box sx={{ width: 9, height: 9, borderRadius: 0.6, bgcolor: item.color }} />
              <Typography variant="caption" sx={{ fontSize: "0.64rem", color: palette.textSecondary, fontWeight: 600 }}>
                {item.label}
              </Typography>
            </Box>
          ))}
        </Box>
      )}

      {/* Analytical Trend / Comparison Chart */}
      <AnalyticsChart chart={data.chart} palette={palette} />

      {/* Top 3 Compact Clickable Rows with POI / Transit Iconography */}
      {visibleCards.length > 0 && (
        <Box sx={{ mt: 1, display: "flex", flexDirection: "column", gap: 0.5 }}>
          {visibleCards.map((c, cIdx) => (
            <Box
              key={cIdx}
              onClick={() => onFlyTo(c.lat, c.lon)}
              sx={{
                px: 1,
                py: 0.7,
                borderRadius: "12px",
                cursor: "pointer",
                bgcolor: palette.insetBg,
                transition: "background-color 0.14s, transform 0.14s",
                "&:hover": {
                  bgcolor: palette.accentSoft,
                },
              }}
            >
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 0.75 }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}>
                  <Box
                    sx={{
                      width: 24,
                      height: 24,
                      borderRadius: "50%",
                      bgcolor: palette.surfaceBg,
                      boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <EntityIcon kind={c.icon || "place"} size={13} />
                  </Box>
                  <Typography
                    variant="caption"
                    noWrap
                    sx={{ fontWeight: 600, fontSize: "0.76rem", color: palette.textPrimary, letterSpacing: "-0.01em" }}
                  >
                    {c.title}
                  </Typography>
                  {c.live && <LiveBeacon label="LIVE" />}
                </Box>
                <Typography
                  variant="caption"
                  sx={{
                    fontSize: "0.67rem",
                    fontWeight: 700,
                    color: palette.accent,
                    bgcolor: palette.accentSoft,
                    px: 0.65,
                    py: 0.1,
                    borderRadius: 1,
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  {c.badge}
                </Typography>
              </Box>
              <Typography
                variant="caption"
                noWrap
                sx={{ display: "block", fontSize: "0.68rem", color: palette.textSecondary, pl: 2.35 }}
              >
                {c.subtitle}
              </Typography>
            </Box>
          ))}
          {hasMoreCards && (
            <Button
              size="small"
              onClick={() => setShowAllCards((v) => !v)}
              sx={{
                alignSelf: "flex-start",
                textTransform: "none",
                fontSize: "0.7rem",
                p: 0,
                minWidth: 0,
                color: palette.accent,
              }}
            >
              {showAllCards ? "Show fewer" : `+ Show ${cards.length - 3} more`}
            </Button>
          )}
        </Box>
      )}

      {/* Mandatory Grounded Data Source Attribution Strip */}
      {citations.length > 0 && (
        <Box
          data-testid="sg-sources-bar"
          sx={{
            mt: 0.9,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 0.45,
          }}
        >
          <Typography
            variant="caption"
            sx={{
              fontSize: "0.61rem",
              fontWeight: 700,
              color: palette.tone.good.text,
              mr: 0.2,
              display: "inline-flex",
              alignItems: "center",
              gap: 0.35,
            }}
          >
            <Box
              component="span"
              sx={{
                width: 5,
                height: 5,
                borderRadius: "50%",
                bgcolor: palette.tone.good.dot,
              }}
            />
            Sources:
          </Typography>
          {citations.slice(0, 5).map((cit) => (
            <Tooltip
              key={cit.id || cit.source}
              title={`${cit.source} — ${cit.role} (${cit.license} · ${cit.freshness})`}
              arrow
            >
              <Box
                component="span"
                sx={{
                  px: 0.55,
                  py: 0.1,
                  borderRadius: 1,
                  fontSize: "0.6rem",
                  fontWeight: 600,
                  color: palette.textSecondary,
                  bgcolor: palette.panelBg,
                  border: "1px solid",
                  borderColor: palette.borderSubtle,
                  lineHeight: 1.35,
                }}
              >
                {cit.short_label || cit.source}
              </Box>
            </Tooltip>
          ))}
          {citations.length > 5 && (
            <Typography variant="caption" sx={{ fontSize: "0.6rem", color: palette.textSecondary }}>
              +{citations.length - 5} more
            </Typography>
          )}
        </Box>
      )}

      {/* Subtle Collapsible Details & Provenance Footer */}
      <Box
        sx={{
          mt: 0.85,
          pt: 0.6,
          borderTop: "1px solid",
          borderColor: palette.borderSubtle,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Typography variant="caption" sx={{ fontSize: "0.64rem", color: palette.textSecondary }}>
          {data.mcp_tool} · {data.latency_ms}ms
        </Typography>
        {(details.length > 0 || followUps.length > 0 || citations.length > 0) && (
          <Button
            size="small"
            onClick={() => setShowDetails((v) => !v)}
            sx={{
              textTransform: "none",
              fontSize: "0.68rem",
              py: 0,
              px: 0.5,
              minWidth: 0,
              color: palette.accent,
            }}
          >
            {showDetails ? "Hide details" : "Details & sources"}
          </Button>
        )}
      </Box>

      <Collapse in={showDetails}>
        <Box sx={{ mt: 0.75, display: "flex", flexDirection: "column", gap: 0.45 }}>
          {details.map((line, dIdx) => (
            <Typography
              key={dIdx}
              variant="caption"
              sx={{ fontSize: "0.7rem", color: palette.textSecondary, lineHeight: 1.35 }}
            >
              • {line}
            </Typography>
          ))}
          {citations.length > 0 && (
            <Box
              sx={{
                mt: 0.35,
                pt: 0.5,
                borderTop: "1px dashed",
                borderColor: palette.borderSubtle,
                display: "flex",
                flexDirection: "column",
                gap: 0.25,
              }}
            >
              <Typography
                variant="caption"
                sx={{ fontSize: "0.64rem", fontWeight: 700, color: palette.textPrimary }}
              >
                Data Provenance & Attribution
              </Typography>
              {citations.map((cit) => (
                <Typography
                  key={cit.id || cit.source}
                  variant="caption"
                  sx={{ fontSize: "0.64rem", color: palette.textSecondary, lineHeight: 1.3 }}
                >
                  [{cit.short_label || cit.source}] {cit.source} — {cit.role} ({cit.license} ·{" "}
                  {cit.freshness})
                </Typography>
              ))}
            </Box>
          )}
          {followUps.map((fu, fIdx) => (
            <Button
              key={fIdx}
              size="small"
              onClick={() => onPrompt(fu)}
              sx={{
                justifyContent: "flex-start",
                textAlign: "left",
                textTransform: "none",
                fontSize: "0.71rem",
                py: 0.3,
                px: 0.75,
                borderRadius: 1,
                color: palette.accent,
                bgcolor: palette.accentSoft,
              }}
            >
              ↳ {fu}
            </Button>
          ))}
        </Box>
      </Collapse>
    </Box>
  );
}

AssistantMessage.propTypes = {
  data: PropTypes.object.isRequired,
  palette: PropTypes.object.isRequired,
  onFlyTo: PropTypes.func.isRequired,
  onPrompt: PropTypes.func.isRequired,
};

export default function SgChatPane({ mode }) {
  const isDark = mode === "theme-dark";
  const palette = getPalette(isDark);
  const map = useMapInstance();
  const [open, setOpen] = useState(true);
  const [paneWidth, setPaneWidth] = useState(DEFAULT_WIDTH);
  const [resizing, setResizing] = useState(false);
  const [prompts, setPrompts] = useState(FALLBACK_PROMPTS);
  const [chatMode, setChatMode] = useState("auto");
  const [llmStatus, setLlmStatus] = useState(null);
  const [sessionId, setSessionId] = useState(() => newSessionId());
  const [cookieConsent, setCookieConsentState] = useState(() => getCookieConsent());
  const [userPrefs, setUserPrefs] = useState({});
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState(() => getStoredApiKey());
  const [activePersona, setActivePersona] = useState("All");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);

  const memoryAllowed = cookieConsent === "accepted";

  const refreshBackendMeta = (allowMem = memoryAllowed) => {
    fetchChatPrompts()
      .then((list) => {
        if (list.length > 0) setPrompts(list);
      })
      .catch((err) => {
        if (err?.status === 401) setShowKeyBox(true);
      });
    fetchChatStatus()
      .then((st) => {
        setLlmStatus(st);
        if (st?.auth_required) setShowKeyBox(true);
      })
      .catch(() => {});
    if (allowMem) {
      fetchUserMemory()
        .then((m) => {
          if (m?.preferences) setUserPrefs(m.preferences);
        })
        .catch(() => {});
    }
  };

  useEffect(() => {
    refreshBackendMeta(getCookieConsent() === "accepted");
  }, []);

  const handleConsentChoice = async (choice) => {
    setCookieConsent(choice);
    setCookieConsentState(choice);
    if (choice === "accepted") {
      refreshBackendMeta(true);
    } else {
      await forgetUserMemory().catch(() => {});
      setUserPrefs({});
    }
  };

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  // Smooth left-edge drag resize handler
  useEffect(() => {
    if (!resizing) return;
    const onMove = (e) => {
      const next = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, window.innerWidth - e.clientX - 12));
      setPaneWidth(next);
    };
    const onUp = () => setResizing(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "ew-resize";
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };
  }, [resizing]);

  const handleSend = async (rawText) => {
    const text = (rawText ?? input).trim();
    if (!text || loading) return;
    // Capture lightweight in-tab context from the last grounded assistant message
    // so follow-ups like "what do the numbers above mean?" work even in stateless (no-cookie) mode
    const lastAssistant = [...messages]
      .reverse()
      .find(
        (m) =>
          m.role === "assistant" &&
          m.data &&
          m.data.mcp_tool !== "explain_previous_result" &&
          m.data.mode_used !== "guardrail"
      )?.data;
    const clientCtx = lastAssistant
      ? {
          last_tool: lastAssistant.mcp_tool || "",
          last_location:
            lastAssistant.map_action?.origin?.name ||
            lastAssistant.arguments?.location ||
            lastAssistant.arguments?.origin ||
            lastAssistant.cards?.[0]?.title ||
            "",
          last_reply: lastAssistant.reply || "",
          last_metrics: lastAssistant.metrics || [],
          last_details: lastAssistant.details || [],
          last_chart_title: lastAssistant.chart?.title || "",
          last_tools_executed: lastAssistant.grounding?.tools_executed || [],
        }
      : null;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", text }]);
    setLoading(true);
    try {
      const res = await runSpatialChat(text, chatMode, sessionId, memoryAllowed, clientCtx);
      if (res.session_id && res.session_id !== sessionId) setSessionId(res.session_id);
      if (memoryAllowed && res.user_preferences) setUserPrefs(res.user_preferences);
      setMessages((prev) => [...prev, { role: "assistant", data: res }]);
      if (map && res.map_action) {
        renderChatMapAction(map, res.map_action, { rightPadding: open ? paneWidth + 32 : 80 });
      }
    } catch (err) {
      if (err?.status === 401) setShowKeyBox(true);
      setMessages((prev) => [
        ...prev,
        { role: "error", text: err?.message || "Could not reach Singapore Spatial server (:8080)." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setMessages([]);
    setSessionId(newSessionId());
    if (map) clearMcpResultsFromMap(map);
  };

  const handleForgetMemory = async () => {
    await forgetUserMemory();
    setUserPrefs({});
    setSessionId(newSessionId());
  };

  const handleFlyTo = (lat, lon) => {
    if (!map || lat == null || lon == null) return;
    map.flyTo({
      center: [lon, lat],
      zoom: 16.6,
      padding: { top: 80, left: 80, bottom: 80, right: open ? paneWidth + 32 : 80 },
      duration: 600,
    });
  };

  const toggleExpand = () => {
    setPaneWidth((w) => (w >= 460 ? DEFAULT_WIDTH : EXPANDED_WIDTH));
  };

  const visiblePrompts =
    activePersona === "All"
      ? prompts
      : prompts.filter((p) => p.persona === activePersona);

  if (!open) {
    return (
      <Button
        variant="contained"
        onClick={() => setOpen(true)}
        sx={{
          position: "fixed",
          top: 74,
          right: 14,
          zIndex: 1050,
          borderRadius: 999,
          textTransform: "none",
          fontWeight: 600,
          px: 1.6,
          py: 0.75,
          gap: 0.75,
          bgcolor: palette.headerBg,
          color: palette.textPrimary,
          border: "1px solid",
          borderColor: palette.border,
          backdropFilter: "blur(14px)",
          boxShadow: "0 6px 20px rgba(0,0,0,0.22)",
          "&:hover": { bgcolor: palette.surfaceHover },
        }}
      >
        <UiIcon name="spark" size={16} color={palette.accent} />
        SG Co-Pilot
      </Button>
    );
  }

  return (
    <Paper
      elevation={0}
      data-testid="sg-chat-pane"
      sx={{
        position: "fixed",
        top: 66,
        right: 14,
        bottom: 14,
        width: { xs: "calc(100vw - 28px)", sm: paneWidth },
        zIndex: 1050,
        display: "flex",
        flexDirection: "column",
        borderRadius: "20px",
        overflow: "hidden",
        fontFamily: APPLE_FONT,
        "& *": { fontFamily: APPLE_FONT },
        bgcolor: palette.panelBg,
        color: palette.textPrimary,
        backdropFilter: "blur(28px) saturate(195%)",
        WebkitBackdropFilter: "blur(28px) saturate(195%)",
        border: "1px solid",
        borderColor: palette.border,
        boxShadow: isDark
          ? "0 20px 52px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.12)"
          : "0 18px 48px rgba(15, 23, 42, 0.14), 0 2px 8px rgba(15, 23, 42, 0.06), inset 0 1px 0 rgba(255,255,255,0.85)",
        transition: resizing ? "none" : "width 0.18s cubic-bezier(0.25, 0.1, 0.25, 1)",
      }}
    >
      {/* Draggable Left Resize Handle */}
      <Tooltip title="Drag to resize (double-click to reset)" placement="left">
        <Box
          data-testid="sg-chat-resize-handle"
          onMouseDown={() => setResizing(true)}
          onDoubleClick={() => setPaneWidth(DEFAULT_WIDTH)}
          sx={{
            position: "absolute",
            top: 0,
            left: 0,
            bottom: 0,
            width: 8,
            cursor: "ew-resize",
            zIndex: 20,
            display: { xs: "none", sm: "flex" },
            alignItems: "center",
            justifyContent: "center",
            "&:hover > div": { opacity: 1, bgcolor: palette.accent },
          }}
        >
          <Box
            sx={{
              width: 3,
              height: 36,
              borderRadius: 2,
              bgcolor: palette.textSecondary,
              opacity: resizing ? 1 : 0.35,
              transition: "opacity 0.15s, background-color 0.15s",
            }}
          />
        </Box>
      </Tooltip>

      {/* Apple Maps Floating Sheet Header */}
      <Box
        sx={{
          pl: 2,
          pr: 1.25,
          py: 1.15,
          bgcolor: palette.headerBg,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "0.5px solid",
          borderColor: palette.borderSubtle,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
          <Typography
            variant="subtitle2"
            noWrap
            sx={{ fontWeight: 700, fontSize: "0.9rem", letterSpacing: "-0.02em", color: palette.textPrimary }}
          >
            SG Co-Pilot
          </Typography>
          <Tooltip
            title={
              llmStatus?.llm_available
                ? `Auto = fast (<80ms) + AI (${llmStatus.model}) for comparisons · Click to switch`
                : "Fast deterministic spatial engine"
            }
          >
            <Box
              sx={{
                display: "inline-flex",
                p: "2px",
                borderRadius: "9px",
                bgcolor: palette.insetBg,
              }}
            >
              {[
                { id: "auto", label: "Auto" },
                { id: "llm", label: "AI" },
                { id: "fast", label: "Fast" },
              ].map((opt) => (
                <Box
                  key={opt.id}
                  component="button"
                  type="button"
                  onClick={() => setChatMode(opt.id)}
                  sx={{
                    border: 0,
                    cursor: "pointer",
                    px: 0.85,
                    py: 0.22,
                    borderRadius: "7px",
                    fontSize: "0.66rem",
                    fontWeight: chatMode === opt.id ? 600 : 500,
                    bgcolor: chatMode === opt.id ? palette.thumbBg : "transparent",
                    color: chatMode === opt.id ? palette.textPrimary : palette.textSecondary,
                    boxShadow:
                      chatMode === opt.id ? "0 1px 3px rgba(0,0,0,0.12), 0 0 0 0.5px rgba(0,0,0,0.04)" : "none",
                    lineHeight: 1.25,
                    transition: "all 0.14s ease",
                  }}
                >
                  {opt.label}
                </Box>
              ))}
            </Box>
          </Tooltip>
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.25 }}>
          <Tooltip title="Private API key">
            <IconButton
              size="small"
              onClick={() => setShowKeyBox((v) => !v)}
              aria-label="Private API key"
              sx={{ color: apiKeyDraft ? palette.accent : palette.textSecondary }}
            >
              <UiIcon name="key" size={14} />
            </IconButton>
          </Tooltip>
          {messages.length > 0 && (
            <Tooltip title="New chat & clear map">
              <IconButton size="small" onClick={handleClear} aria-label="Reset chat" sx={{ color: palette.textSecondary }}>
                <UiIcon name="reset" size={15} />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip title={paneWidth >= 460 ? "Compact width" : "Expand width"}>
            <IconButton
              size="small"
              onClick={toggleExpand}
              aria-label="Toggle pane width"
              sx={{ color: palette.textSecondary, display: { xs: "none", sm: "inline-flex" } }}
            >
              <UiIcon name={paneWidth >= 460 ? "compact" : "expand"} size={15} />
            </IconButton>
          </Tooltip>
          <Tooltip title="Minimize">
            <IconButton size="small" onClick={() => setOpen(false)} aria-label="Minimize chat" sx={{ color: palette.textSecondary }}>
              <UiIcon name="chevronRight" size={16} />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {/* Optional Private Access Key Drawer (auto-opens on 401 in AWS private deployments) */}
      <Collapse in={showKeyBox}>
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault();
            setStoredApiKey(apiKeyDraft);
            setShowKeyBox(false);
            refreshBackendMeta();
          }}
          sx={{
            px: 1.75,
            py: 0.85,
            bgcolor: palette.surfaceBg,
            borderBottom: "1px solid",
            borderColor: palette.borderSubtle,
            display: "flex",
            alignItems: "center",
            gap: 0.65,
          }}
        >
          <InputBase
            type="password"
            fullWidth
            placeholder="Paste Private API Key (X-API-Key)..."
            value={apiKeyDraft}
            onChange={(e) => setApiKeyDraft(e.target.value)}
            sx={{
              fontSize: "0.74rem",
              px: 0.9,
              py: 0.35,
              borderRadius: 1.25,
              color: palette.textPrimary,
              bgcolor: palette.panelBg,
              border: "1px solid",
              borderColor: palette.borderSubtle,
            }}
          />
          <Button
            type="submit"
            size="small"
            variant="contained"
            sx={{
              textTransform: "none",
              fontSize: "0.7rem",
              minWidth: 54,
              py: 0.35,
              bgcolor: palette.accent,
            }}
          >
            Save
          </Button>
        </Box>
      </Collapse>

      {/* Cookie & Memory Consent Banner (enforced end-to-end: no cookie issued until Allowed) */}
      {cookieConsent === "" && (
        <Box
          data-testid="sg-cookie-consent"
          sx={{
            px: 1.75,
            py: 0.9,
            bgcolor: palette.surfaceBg,
            borderBottom: "1px solid",
            borderColor: palette.borderSubtle,
            display: "flex",
            flexDirection: "column",
            gap: 0.65,
          }}
        >
          <Typography variant="caption" sx={{ fontSize: "0.7rem", lineHeight: 1.35, color: palette.textSecondary }}>
            Allow a private preference cookie to remember your home area and chat context across visits?
          </Typography>
          <Box sx={{ display: "flex", gap: 0.65 }}>
            <Button
              size="small"
              variant="contained"
              data-testid="sg-cookie-allow"
              onClick={() => handleConsentChoice("accepted")}
              sx={{
                textTransform: "none",
                fontSize: "0.68rem",
                py: 0.25,
                px: 1.1,
                minWidth: 0,
                bgcolor: palette.accent,
                color: "#ffffff",
              }}
            >
              Allow cookie
            </Button>
            <Button
              size="small"
              variant="outlined"
              data-testid="sg-cookie-decline"
              onClick={() => handleConsentChoice("declined")}
              sx={{
                textTransform: "none",
                fontSize: "0.68rem",
                py: 0.25,
                px: 1.0,
                minWidth: 0,
                color: palette.textSecondary,
                borderColor: palette.border,
              }}
            >
              Decline
            </Button>
          </Box>
        </Box>
      )}

      {/* Compact Remembered User Preferences Strip (Cookie Memory + 1-click Forget) */}
      {memoryAllowed && (userPrefs?.home_location || userPrefs?.business_focus) && (
        <Box
          data-testid="sg-memory-bar"
          sx={{
            px: 1.75,
            py: 0.45,
            bgcolor: palette.accentSoft,
            borderBottom: "1px solid",
            borderColor: palette.borderSubtle,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 0.75,
          }}
        >
          <Typography variant="caption" noWrap sx={{ fontSize: "0.66rem", color: palette.textPrimary }}>
            {[
              userPrefs.home_location ? `Home: ${userPrefs.home_location}` : null,
              userPrefs.business_focus ? `Focus: ${userPrefs.business_focus}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Typography>
          <Button
            size="small"
            onClick={handleForgetMemory}
            sx={{
              textTransform: "none",
              fontSize: "0.64rem",
              p: 0,
              minWidth: 0,
              color: palette.textSecondary,
              "&:hover": { color: palette.tone.warn.text },
            }}
          >
            Forget
          </Button>
        </Box>
      )}

      {cookieConsent === "declined" && (
        <Box
          sx={{
            px: 1.75,
            py: 0.35,
            bgcolor: palette.panelBg,
            borderBottom: "1px solid",
            borderColor: palette.borderSubtle,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Typography variant="caption" sx={{ fontSize: "0.63rem", color: palette.textSecondary }}>
            Stateless mode (memory cookie off)
          </Typography>
          <Button
            size="small"
            onClick={() => handleConsentChoice("accepted")}
            sx={{ textTransform: "none", fontSize: "0.63rem", p: 0, minWidth: 0, color: palette.accent }}
          >
            Enable
          </Button>
        </Box>
      )}

      {/* Body */}
      <Box
        ref={scrollRef}
        sx={{
          flex: 1,
          overflowY: "auto",
          pl: 2,
          pr: 1.5,
          py: 1.25,
          display: "flex",
          flexDirection: "column",
          gap: 1,
        }}
      >
        {messages.length === 0 ? (
          <Box>
            <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap", mb: 1.25 }}>
              {["All", "Commuter", "Car Rider", "Business Owner", "Climate / Urban", "Maritime"].map((p) => (
                <Chip
                  key={p}
                  label={p}
                  size="small"
                  onClick={() => setActivePersona(p)}
                  sx={{
                    fontSize: "0.7rem",
                    height: 23,
                    fontWeight: activePersona === p ? 700 : 500,
                    bgcolor: activePersona === p ? palette.accent : palette.surfaceBg,
                    color: activePersona === p ? "#ffffff" : palette.textSecondary,
                    border: "1px solid",
                    borderColor: activePersona === p ? palette.accent : palette.borderSubtle,
                  }}
                />
              ))}
            </Box>

            <Box sx={{ display: "flex", flexDirection: "column", gap: 0.65 }}>
              {visiblePrompts.map((item, idx) => (
                <Box
                  key={idx}
                  onClick={() => handleSend(item.prompt)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && handleSend(item.prompt)}
                  sx={{
                    px: 1.3,
                    py: 0.95,
                    borderRadius: "14px",
                    cursor: "pointer",
                    bgcolor: palette.surfaceBg,
                    boxShadow: palette.cardShadow,
                    transition: "transform 0.14s ease, background-color 0.14s ease, box-shadow 0.14s ease",
                    "&:hover": {
                      bgcolor: palette.surfaceHover,
                      transform: "translateY(-1px)",
                      boxShadow: isDark
                        ? "0 6px 16px rgba(0,0,0,0.35)"
                        : "0 6px 16px rgba(0, 122, 255, 0.10), 0 0 0 1px rgba(0, 122, 255, 0.24)",
                    },
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{
                      display: "block",
                      fontSize: "0.63rem",
                      fontWeight: 600,
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      color: palette.accent,
                      mb: 0.2,
                    }}
                  >
                    {item.persona}
                  </Typography>
                  <Typography variant="body2" sx={{ fontSize: "0.8rem", lineHeight: 1.35, color: palette.textPrimary, letterSpacing: "-0.01em" }}>
                    {item.prompt}
                  </Typography>
                </Box>
              ))}
            </Box>
          </Box>
        ) : (
          messages.map((m, idx) => {
            if (m.role === "user") {
              return (
                <Box
                  key={idx}
                  sx={{
                    alignSelf: "flex-end",
                    maxWidth: "86%",
                    px: 1.4,
                    py: 0.78,
                    borderRadius: "18px 18px 5px 18px",
                    bgcolor: palette.userBubbleBg,
                    color: palette.userBubbleText,
                    fontSize: "0.8rem",
                    fontWeight: 500,
                    letterSpacing: "-0.01em",
                    lineHeight: 1.35,
                    boxShadow: "0 2px 8px rgba(0, 122, 255, 0.24)",
                  }}
                >
                  {m.text}
                </Box>
              );
            }
            if (m.role === "error") {
              return (
                <Box
                  key={idx}
                  sx={{
                    p: 1,
                    borderRadius: 1.5,
                    bgcolor: palette.tone.warn.bg,
                    color: palette.tone.warn.text,
                    fontSize: "0.76rem",
                  }}
                >
                  {m.text}
                </Box>
              );
            }
            return (
              <AssistantMessage
                key={idx}
                data={m.data}
                palette={palette}
                onFlyTo={handleFlyTo}
                onPrompt={handleSend}
              />
            );
          })
        )}

        {loading && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.85, px: 0.5 }}>
            <CircularProgress size={13} sx={{ color: palette.accent }} />
            <Typography variant="caption" sx={{ color: palette.textSecondary, fontSize: "0.72rem" }}>
              Querying live SG spatial data...
            </Typography>
          </Box>
        )}
      </Box>

      {/* Apple Maps Search Capsule Input */}
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        sx={{
          px: 1.5,
          py: 1.1,
          bgcolor: palette.headerBg,
          borderTop: "0.5px solid",
          borderColor: palette.borderSubtle,
          display: "flex",
          alignItems: "center",
          gap: 0.75,
        }}
      >
        <InputBase
          fullWidth
          placeholder="Ask about parking, UHI heat, solar, walks..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          sx={{
            fontSize: "0.81rem",
            px: 1.5,
            py: 0.62,
            borderRadius: 999,
            color: palette.textPrimary,
            bgcolor: palette.insetBg,
            transition: "background-color 0.14s, box-shadow 0.14s",
            "&.Mui-focused": {
              bgcolor: palette.surfaceBg,
              boxShadow: `0 0 0 2px ${palette.accentSoft}`,
            },
          }}
        />
        <IconButton
          type="submit"
          size="small"
          disabled={loading || !input.trim()}
          aria-label="Send message"
          sx={{
            width: 32,
            height: 32,
            borderRadius: "50%",
            bgcolor: palette.accent,
            color: "#ffffff",
            boxShadow: "0 2px 6px rgba(0, 122, 255, 0.3)",
            "&:hover": { opacity: 0.92, bgcolor: palette.accent },
            "&.Mui-disabled": { bgcolor: palette.insetBg, color: palette.textSecondary, boxShadow: "none" },
          }}
        >
          <UiIcon name="send" size={16} color="currentColor" />
        </IconButton>
      </Box>
    </Paper>
  );
}

SgChatPane.propTypes = {
  mode: PropTypes.string.isRequired,
};
