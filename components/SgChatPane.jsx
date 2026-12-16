"use client";

import { useState, useEffect, useRef } from "react";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import IconButton from "@mui/material/IconButton";
import InputBase from "@mui/material/InputBase";
import Button from "@mui/material/Button";
import Collapse from "@mui/material/Collapse";
import CircularProgress from "@mui/material/CircularProgress";
import Tooltip from "@mui/material/Tooltip";
import useMediaQuery from "@mui/material/useMediaQuery";
import PropTypes from "prop-types";
import { useMapInstance } from "@/lib/MapContext";
import SgFeedbackModal from "@/components/SgFeedbackModal";
import {
  fetchChatPrompts,
  fetchPlaceSuggestions,
  fetchUserMemory,
  forgetUserMemory,
  getCookieConsent,
  setCookieConsent,
  getStoredApiKey,
  runSpatialChat,
  renderChatMapAction,
  clearMcpResultsFromMap,
} from "@/lib/sgMcpSearch";

function newSessionId() {
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const MIN_WIDTH = 300;
const DEFAULT_WIDTH = 352;
const EXPANDED_WIDTH = 500;
const MAX_WIDTH = 660;

const FALLBACK_PROMPTS = [
  { persona: "Commuter", prompt: "How busy is Orchard MRT & ION Orchard right now vs peak hours?" },
  { persona: "Commuter", prompt: "What is the busiest area in Hougang?" },
  { persona: "Commuter", prompt: "What's the driest sheltered walk to MRT from 520201 in rain?" },
  { persona: "Commuter", prompt: "If I walk from Far East Plaza to 313@Somerset, what are my chances of getting wet now?" },
  { persona: "Commuter", prompt: "Find coffee spots from 19 Balmoral Road" },
  { persona: "Car Rider", prompt: "How is the traffic from Upper Serangoon View to One-North MRT?" },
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

// Semantic intent ontology for 0ms intent-based autosuggest of default prompts
const INTENT_RULES = [
  {
    intent: "road_traffic",
    label: "Live Road Traffic",
    keywords: [
      "traffic", "jam", "congestion", "drive", "driving", "expressway", "highway",
      "road", "cte", "pie", "aye", "kpe", "tpe", "ecp", "bke", "sle", "accident",
      "roadwork", "slow", "route", "commute", "car", "smooth", "speed",
    ],
    promptMatch: (p) => /\b(traffic|expressway|drive|driving)\b/i.test(p),
  },
  {
    intent: "rain_shelter_walk",
    label: "Sheltered Walk & Rain",
    keywords: [
      "wet", "rain", "raining", "umbrella", "shelter", "sheltered", "covered",
      "shade", "shaded", "dry", "driest", "walk", "walking", "drizzle", "monsoon",
      "storm", "sun", "sunny", "linkway", "footpath", "pedestrian", "weather",
    ],
    promptMatch: (p) => /\b(shelter|rain|wet|walk|shade|driest)\b/i.test(p),
  },
  {
    intent: "parking",
    label: "Live Parking",
    keywords: [
      "park", "parking", "carpark", "car park", "lots", "lot", "garage", "spot",
      "spots", "free", "filling", "available", "availability", "mall", "drive", "car",
    ],
    promptMatch: (p) => /\b(parking|carpark|filling up)\b/i.test(p),
  },
  {
    intent: "transit_crowd",
    label: "Transit Crowd & Footfall",
    keywords: [
      "busy", "busiest", "crowd", "crowded", "packed", "mrt", "lrt", "train", "bus",
      "station", "peak", "rush", "commuter", "tap", "tap-in", "tap-out", "flow",
      "inflow", "outflow", "footfall", "people", "ridership", "hub", "hotspot",
    ],
    promptMatch: (p) => /\b(busy|busiest|mrt|footfall|tap-in|peak)\b/i.test(p),
  },
  {
    intent: "business_site",
    label: "Business & Site Selection",
    keywords: [
      "open", "opening", "business", "shop", "store", "cafe", "coffee", "bakery",
      "restaurant", "f&b", "retail", "opportunity", "opportunities", "dossier",
      "compare", "residents", "hdb", "rent", "site", "competitor", "demographics",
      "family", "customers", "launch", "startup", "franchise", "footfall",
    ],
    promptMatch: (p) => /\b(open|dossier|compare|opportunities|coffee|bakery)\b/i.test(p),
  },
  {
    intent: "urban_change",
    label: "Construction & Growth",
    keywords: [
      "construction", "bto", "redevelopment", "redevelop", "clearing", "growth",
      "crane", "develop", "developing", "building", "new", "change", "changes", "acra",
    ],
    promptMatch: (p) => /\b(construction|redevelopment|growth)\b/i.test(p),
  },
  {
    intent: "solar",
    label: "Solar Rooftop Leads",
    keywords: [
      "solar", "panel", "panels", "pv", "roof", "rooftop", "rooftops", "industrial",
      "factory", "warehouse", "epc", "clean", "energy", "kwp", "mwp", "leads", "b2b",
    ],
    promptMatch: (p) => /\b(solar|rooftop)\b/i.test(p),
  },
  {
    intent: "climate_uhi",
    label: "Heat Island & Climate",
    keywords: [
      "heat", "hot", "hottest", "uhi", "island", "cool", "cooling", "temperature",
      "microclimate", "micro-climate", "climate", "thermal", "trees", "canopy", "green",
    ],
    promptMatch: (p) => /\b(heat island|micro-climate|uhi|cooling)\b/i.test(p),
  },
  {
    intent: "maritime",
    label: "Maritime & Vessels",
    keywords: [
      "ship", "ships", "vessel", "vessels", "boat", "port", "tuas", "maritime", "sea",
      "strait", "anchor", "anchorage", "tanker", "cargo", "ais", "dark", "container", "vlcc",
    ],
    promptMatch: (p) => /\b(ship|vessel|maritime|tuas mega port)\b/i.test(p),
  },
];

const PLACE_PREP_RE = /\b(?:in|near|at|from|to|around|for|of)\s+[a-z0-9][a-z0-9\s'-]{1,}$/i;

/**
 * Detect an active `@<place>` tag right before the user's cursor caret.
 * Requires `@` at the start of text or after whitespace so `313@Somerset` never re-triggers.
 */
function detectActiveAtTag(text, cursorIdx) {
  const safeCursor =
    typeof cursorIdx === "number" && cursorIdx >= 0 ? cursorIdx : (text || "").length;
  const slice = (text || "").slice(0, safeCursor);
  const m = /(^|\s)@([^@]{0,48})$/.exec(slice);
  if (!m) return null;
  const atStart = slice.lastIndexOf("@");
  return {
    atStart,
    cursorEnd: safeCursor,
    fragment: (m[2] || "").trim(),
    querySlice: slice,
  };
}

/**
 * Score & rank default prompts by detected semantic intent (not just exact text match).
 */
function matchIntentPrompts(rawInput, promptList, maxItems = 4) {
  const q = (rawInput || "").trim().toLowerCase();
  if (q.length < 2) return [];
  const tokens = q.split(/[^a-z0-9&-]+/).filter((t) => t.length >= 2);
  if (tokens.length === 0) return [];

  // Score each intent family based on keyword exact / prefix / stem matches
  const activeIntents = [];
  for (const rule of INTENT_RULES) {
    let intentScore = 0;
    for (const tok of tokens) {
      let bestTok = 0;
      for (const kw of rule.keywords) {
        if (kw === tok) {
          bestTok = Math.max(bestTok, 6);
        } else if (kw.startsWith(tok) && tok.length >= 2) {
          bestTok = Math.max(bestTok, tok.length >= 3 ? 4.5 : 3);
        } else if (tok.length >= 4 && kw.includes(tok)) {
          bestTok = Math.max(bestTok, 2.5);
        } else if (kw.length >= 4 && tok.startsWith(kw)) {
          bestTok = Math.max(bestTok, 4);
        }
      }
      intentScore += bestTok;
    }
    if (intentScore > 0) {
      activeIntents.push({ rule, score: intentScore });
    }
  }

  const scored = [];
  for (const item of promptList || []) {
    const pText = item.prompt || "";
    const pLow = pText.toLowerCase();
    let score = 0;
    let matchedLabel = item.persona || "Suggested";

    // 1. Intent-driven match (primary signal — catches "umbrella" -> sheltered walk, "jam" -> traffic!)
    for (const { rule, score: iScore } of activeIntents) {
      if (rule.promptMatch(pText)) {
        if (iScore > score) matchedLabel = rule.label;
        score += iScore * 2.2;
      }
    }

    // 2. Direct token/substring relevance boost
    for (const tok of tokens) {
      if (pLow.includes(tok)) {
        score += tok.length >= 4 ? 2.5 : 1.2;
      }
    }

    // Don't suggest a prompt the user has already typed verbatim
    if (score >= 3 && pLow !== q) {
      scored.push({
        kind: "prompt",
        label: pText,
        insert_text: pText,
        prompt: pText,
        persona: item.persona,
        subtitle: `Suggested · ${matchedLabel}`,
        iconKind: inferPromptKind(item.persona, pText),
        _score: score,
      });
    }
  }

  scored.sort((a, b) => b._score - a._score);
  const seen = new Set();
  const out = [];
  for (const s of scored) {
    if (!seen.has(s.label)) {
      seen.add(s.label);
      out.push(s);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

const APPLE_FONT =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, sans-serif';

// Authentic Apple Maps (macOS Sequoia / iOS 18) — single frosted sheet, zero nested cards
function getPalette(isDark) {
  if (isDark) {
    return {
      sheetBg: "rgba(38, 38, 42, 0.80)",
      hoverBg: "rgba(255, 255, 255, 0.06)",
      insetBg: "rgba(255, 255, 255, 0.09)",
      thumbBg: "rgba(110, 110, 118, 0.85)",
      hairline: "rgba(255, 255, 255, 0.11)",
      border: "rgba(255, 255, 255, 0.16)",
      textPrimary: "#F5F5F7",
      textSecondary: "#AEAEB2",
      textTertiary: "#8E8E93",
      accent: "#0A84FF",
      accentSoft: "rgba(10, 132, 255, 0.16)",
      userBubbleBg: "#0A84FF",
      userBubbleText: "#FFFFFF",
      tone: {
        good: { dot: "#30D158", text: "#30D158", bg: "rgba(48, 209, 88, 0.14)", bar: "#30D158" },
        warn: { dot: "#FF453A", text: "#FF6961", bg: "rgba(255, 69, 58, 0.14)", bar: "#FF453A" },
        info: { dot: "#0A84FF", text: "#64D2FF", bg: "rgba(10, 132, 255, 0.14)", bar: "#0A84FF" },
      },
    };
  }
  return {
    sheetBg: "rgba(255, 255, 255, 0.86)",
    hoverBg: "rgba(0, 0, 0, 0.038)",
    insetBg: "rgba(118, 118, 128, 0.11)",
    thumbBg: "#FFFFFF",
    hairline: "rgba(60, 60, 67, 0.11)",
    border: "rgba(255, 255, 255, 0.90)",
    textPrimary: "#1D1D1F",
    textSecondary: "#6E6E73",
    textTertiary: "#8E8E93",
    accent: "#007AFF",
    accentSoft: "rgba(0, 122, 255, 0.10)",
    userBubbleBg: "#007AFF",
    userBubbleText: "#FFFFFF",
    tone: {
      good: { dot: "#34C759", text: "#248A3D", bg: "rgba(52, 199, 89, 0.10)", bar: "#34C759" },
      warn: { dot: "#FF3B30", text: "#D70015", bg: "rgba(255, 59, 48, 0.10)", bar: "#FF3B30" },
      info: { dot: "#007AFF", text: "#007AFF", bg: "rgba(0, 122, 255, 0.10)", bar: "#007AFF" },
    },
  };
}

// Apple Maps signature solid-circle badge colors
const ENTITY_BG = {
  coffee: "#FF9500",
  food: "#FF9500",
  mrt: "#007AFF",
  bus: "#30B0C7",
  parking: "#007AFF",
  opportunity: "#34C759",
  construction: "#FF9500",
  solar: "#FF9500",
  heat: "#FF3B30",
  cool: "#32ADE6",
  ship: "#5856D6",
  place: "#007AFF",
};

function inferPromptKind(persona, prompt) {
  const q = `${prompt || ""}`.toLowerCase();
  if (q.includes("parking")) return "parking";
  if (q.includes("walk") || q.includes("shelter") || q.includes("shade")) return "cool";
  if (q.includes("heat") || q.includes("uhi") || q.includes("climate")) return "heat";
  if (q.includes("solar") || q.includes("rooftop")) return "solar";
  if (q.includes("ship") || q.includes("vessel") || q.includes("maritime")) return "ship";
  if (q.includes("construction")) return "construction";
  if (q.includes("coffee") || q.includes("bakery")) return "coffee";
  if (q.includes("opportunit") || q.includes("dossier")) return "opportunity";
  if (/\bmrt\b|\bbus\b/.test(q)) return "mrt";
  return "place";
}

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
    case "search":
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      );
    case "send":
      return (
        <svg {...common} strokeWidth={2.3}>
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
    case "feedback":
      return (
        <svg {...common}>
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
          <path d="M12 8v4" />
          <path d="M12 16h.01" />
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

// Classic Apple Maps solid colored circle pin glyph
function AppleCircleIcon({ kind = "place", size = 26 }) {
  const bg = ENTITY_BG[kind] || ENTITY_BG.place;
  const glyphSize = Math.round(size * 0.52);
  const common = {
    width: glyphSize,
    height: glyphSize,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "#FFFFFF",
    strokeWidth: 2.2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    style: { display: "block", flexShrink: 0 },
  };
  let glyph = (
    <svg {...common}>
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
  switch (kind) {
    case "coffee":
      glyph = (
        <svg {...common}>
          <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
          <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
          <line x1="6" y1="2" x2="6" y2="4" />
          <line x1="10" y1="2" x2="10" y2="4" />
          <line x1="14" y1="2" x2="14" y2="4" />
        </svg>
      );
      break;
    case "food":
      glyph = (
        <svg {...common}>
          <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
          <path d="M7 2v20" />
          <path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
        </svg>
      );
      break;
    case "mrt":
      glyph = (
        <svg {...common}>
          <rect x="5" y="3" width="14" height="14" rx="3" />
          <path d="M5 10h14" />
          <path d="M9 14h.01M15 14h.01" />
          <path d="m8 17-2 4M16 17l2 4" />
        </svg>
      );
      break;
    case "bus":
      glyph = (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="14" rx="2.5" />
          <path d="M4 11h16" />
          <path d="M8 15h.01M16 15h.01" />
          <path d="M6 18v2M18 18v2" />
        </svg>
      );
      break;
    case "parking":
      glyph = (
        <svg {...common}>
          <path d="M9 18V6h4.5a3.5 3.5 0 0 1 0 7H9" />
        </svg>
      );
      break;
    case "opportunity":
      glyph = (
        <svg {...common}>
          <polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.8 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2" />
        </svg>
      );
      break;
    case "construction":
      glyph = (
        <svg {...common}>
          <path d="m10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.1l-8-14a2 2 0 0 0-3.4 0Z" />
          <path d="M12 9v4M12 17h.01" />
        </svg>
      );
      break;
    case "solar":
      glyph = (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      );
      break;
    case "heat":
      glyph = (
        <svg {...common}>
          <path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0Z" />
        </svg>
      );
      break;
    case "cool":
      glyph = (
        <svg {...common}>
          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
          <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
        </svg>
      );
      break;
    case "ship":
      glyph = (
        <svg {...common}>
          <path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 .6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
          <path d="M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.9.94 5.34 2.81 7.76" />
          <path d="M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6" />
        </svg>
      );
      break;
    default:
      break;
  }

  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: "50%",
        bgcolor: bg,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      {glyph}
    </Box>
  );
}

AppleCircleIcon.propTypes = {
  kind: PropTypes.string,
  size: PropTypes.number,
};

// Subtle live status indicator dot
function LiveBeacon({ label = "LIVE", color = "#34C759" }) {
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.45,
        color,
        fontSize: "0.62rem",
        fontWeight: 600,
        letterSpacing: "0.03em",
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
          "@keyframes sgLivePulse": {
            "0%": { opacity: 1, transform: "scale(1)", boxShadow: `0 0 0 0 ${color}aa` },
            "60%": { opacity: 0.45, transform: "scale(1.25)", boxShadow: `0 0 0 4px ${color}00` },
            "100%": { opacity: 1, transform: "scale(1)", boxShadow: `0 0 0 0 ${color}00` },
          },
          animation: "sgLivePulse 1.4s ease-in-out infinite",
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

// Flat, cardless Apple Maps analytics chart (no outer box or border)
function AnalyticsChart({ chart, palette }) {
  if (!chart) return null;

  if (chart.type === "line" && chart.series?.length > 0 && chart.x_labels?.length > 1) {
    const W = 300;
    const H = 100;
    const padL = 28;
    const padR = 6;
    const padT = 8;
    const padB = 18;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;
    const n = chart.x_labels.length;
    const allVals = chart.series.flatMap((s) => s.values || []);
    const maxV = Math.max(1, ...allVals);

    const toX = (i) => padL + (i / Math.max(1, n - 1)) * innerW;
    const toY = (v) => padT + innerH - (v / maxV) * innerH;
    const tickIdx = [0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1];

    return (
      <Box data-testid="sg-analytics-chart" sx={{ mt: 1.25, pt: 1, borderTop: "0.5px solid", borderColor: palette.hairline }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 0.5, gap: 0.5 }}>
          <Typography variant="caption" sx={{ fontSize: "0.66rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", color: palette.textSecondary }}>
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
                <line x1={padL} y1={y} x2={W - padR} y2={y} stroke={palette.hairline} strokeWidth="1" />
                <text x={padL - 5} y={y + 3} textAnchor="end" fontSize="8" fill={palette.textTertiary}>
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
                {sIdx === 0 && <polygon points={areaPts} fill={s.color || palette.accent} fillOpacity="0.11" />}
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
                  r="3"
                  fill={s.color || palette.accent}
                  stroke="#ffffff"
                  strokeWidth="1.2"
                />
              </g>
            );
          })}
          {tickIdx.map((idx) => (
            <text key={idx} x={toX(idx)} y={H - 3} textAnchor="middle" fontSize="8" fill={palette.textTertiary}>
              {chart.x_labels[idx]}
            </text>
          ))}
        </svg>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: 0.35 }}>
          <Box sx={{ display: "flex", gap: 1.25 }}>
            {chart.series.map((s, i) => (
              <Box key={i} sx={{ display: "inline-flex", alignItems: "center", gap: 0.45 }}>
                <Box sx={{ width: 8, height: 2.5, borderRadius: 1, bgcolor: s.color || palette.accent }} />
                <Typography variant="caption" sx={{ fontSize: "0.62rem", color: palette.textSecondary }}>
                  {s.name}
                </Typography>
              </Box>
            ))}
          </Box>
          {chart.unit && (
            <Typography variant="caption" sx={{ fontSize: "0.6rem", color: palette.textTertiary, fontVariantNumeric: "tabular-nums" }}>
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
      <Box data-testid="sg-analytics-chart" sx={{ mt: 1.25, pt: 1, borderTop: "0.5px solid", borderColor: palette.hairline }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 0.75, gap: 0.5 }}>
          <Typography variant="caption" sx={{ fontSize: "0.66rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", color: palette.textSecondary }}>
            {chart.title}
          </Typography>
          {chart.live && <LiveBeacon />}
        </Box>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.7 }}>
          {chart.items.map((it, idx) => {
            const pct = Math.max(4, Math.min(100, ((Number(it.value) || 0) / maxVal) * 100));
            const t = palette.tone[it.tone] || palette.tone.info;
            const barColor = it.color || t.bar;
            const textColor = it.color || t.text;
            return (
              <Box key={idx}>
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 0.5, mb: 0.3 }}>
                  <Typography variant="caption" noWrap sx={{ fontSize: "0.72rem", color: palette.textPrimary, fontWeight: 500 }}>
                    {it.label}
                  </Typography>
                  <Typography
                    variant="caption"
                    noWrap
                    sx={{ fontSize: "0.7rem", color: textColor, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}
                  >
                    {it.value}{chart.unit || ""}{it.note ? ` · ${it.note}` : ""}
                  </Typography>
                </Box>
                <Box sx={{ height: 4.5, borderRadius: 99, bgcolor: palette.insetBg, overflow: "hidden" }}>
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
    <Typography variant="body2" sx={{ fontSize: "0.82rem", lineHeight: 1.48, color, letterSpacing: "-0.01em" }}>
      {parts.map((part, idx) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={idx} style={{ fontWeight: 600 }}>{part.slice(2, -2)}</strong>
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

// Cardless Apple Maps Place / Insight Inspector
function AssistantMessage({ data, palette, onFlyTo, onPrompt, isFirst }) {
  const [showAllCards, setShowAllCards] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const cards = data.cards || [];
  const visibleCards = showAllCards ? cards : cards.slice(0, 4);
  const hasMoreCards = cards.length > 4;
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
        pt: isFirst ? 0.25 : 1.25,
        pb: 0.75,
        borderTop: isFirst ? "none" : "0.5px solid",
        borderColor: palette.hairline,
        pl: isBlocked ? 1.25 : 0,
        borderLeft: isBlocked ? `2.5px solid ${palette.tone.warn.dot}` : "none",
      }}
    >
      {/* Subtle Live Telemetry Line */}
      {hasLive && (
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 0.75 }}>
          <LiveBeacon label="LIVE" />
          <Typography variant="caption" noWrap sx={{ fontSize: "0.65rem", color: palette.textTertiary }}>
            {data.live_sources.join(" · ")}
          </Typography>
        </Box>
      )}

      {/* Apple Maps Inline Stat Strip (3 columns separated by thin vertical hairlines — ZERO boxes!) */}
      {data.metrics?.length > 0 && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: `repeat(${Math.min(3, data.metrics.length)}, minmax(0, 1fr))`,
            pb: 1.1,
            mb: 1,
            borderBottom: "0.5px solid",
            borderColor: palette.hairline,
          }}
        >
          {data.metrics.slice(0, 3).map((met, idx) => {
            const t = palette.tone[met.tone] || palette.tone.info;
            return (
              <Box
                key={idx}
                sx={{
                  pr: idx < Math.min(3, data.metrics.length) - 1 ? 1 : 0,
                  pl: idx > 0 ? 1 : 0,
                  borderLeft: idx > 0 ? "0.5px solid" : "none",
                  borderColor: palette.hairline,
                  minWidth: 0,
                }}
              >
                <Typography
                  variant="caption"
                  noWrap
                  sx={{
                    display: "block",
                    fontSize: "0.64rem",
                    fontWeight: 500,
                    color: palette.textTertiary,
                    lineHeight: 1.2,
                    mb: 0.2,
                  }}
                >
                  {met.label}
                </Typography>
                <Typography
                  variant="subtitle2"
                  noWrap
                  sx={{
                    display: "block",
                    fontWeight: 700,
                    fontSize: "0.95rem",
                    letterSpacing: "-0.02em",
                    fontVariantNumeric: "tabular-nums",
                    color: met.tone === "warn" ? t.text : met.tone === "good" ? t.text : palette.textPrimary,
                    lineHeight: 1.2,
                  }}
                >
                  {met.value}
                </Typography>
              </Box>
            );
          })}
        </Box>
      )}

      {data.memory_note && (
        <Typography
          variant="caption"
          sx={{ display: "block", fontSize: "0.66rem", color: palette.accent, mb: 0.5, fontWeight: 500 }}
        >
          ↻ {data.memory_note}
        </Typography>
      )}

      {/* Clean Narrative Summary directly on the sheet */}
      <InlineBold text={data.reply} color={palette.textPrimary} />

      {/* Chain of Thought ("How I arrived at this") shown for ambiguous-but-answerable queries */}
      {Array.isArray(data.reasoning_steps) && data.reasoning_steps.length > 0 && (
        <Box
          data-testid="sg-reasoning-steps"
          sx={{
            mt: 0.9,
            px: 1.15,
            py: 0.85,
            borderRadius: "10px",
            bgcolor: palette.insetBg,
            borderLeft: `2.5px solid ${palette.accent}`,
          }}
        >
          <Typography
            variant="caption"
            sx={{
              display: "block",
              fontSize: "0.66rem",
              fontWeight: 700,
              letterSpacing: "0.02em",
              textTransform: "uppercase",
              color: palette.accent,
              mb: 0.35,
            }}
          >
            How I arrived at this
          </Typography>
          {data.reasoning_steps.map((step, sIdx) => (
            <Typography
              key={sIdx}
              variant="caption"
              sx={{
                display: "block",
                fontSize: "0.71rem",
                color: palette.textSecondary,
                lineHeight: 1.4,
                mt: sIdx > 0 ? 0.25 : 0,
              }}
            >
              {sIdx + 1}. {step}
            </Typography>
          ))}
        </Box>
      )}

      {/* Immediate clickable options when clarifying an ambiguous prompt or declining out-of-scope */}
      {(data.mcp_tool === "clarify_ambiguous" || data.mcp_tool === "scope_guardrail") &&
        followUps.length > 0 && (
          <Box sx={{ mt: 0.9, display: "flex", flexDirection: "column", gap: 0.45 }}>
            {followUps.map((fu, fIdx) => (
              <Button
                key={fIdx}
                size="small"
                onClick={() => onPrompt(fu)}
                sx={{
                  justifyContent: "flex-start",
                  textAlign: "left",
                  textTransform: "none",
                  fontSize: "0.73rem",
                  fontWeight: 500,
                  py: 0.45,
                  px: 1,
                  borderRadius: "8px",
                  bgcolor: palette.insetBg,
                  color: palette.accent,
                  "&:hover": { bgcolor: palette.accentSoft },
                }}
              >
                ↳ {fu}
              </Button>
            ))}
          </Box>
        )}

      {/* Minimal Inline Map Color Legend (no box!) */}
      {data.route_legend?.length > 0 && (
        <Box
          data-testid="sg-route-legend"
          sx={{ mt: 0.9, display: "flex", flexWrap: "wrap", gap: 1.1, alignItems: "center" }}
        >
          {data.route_legend.map((item, lIdx) => (
            <Box key={lIdx} sx={{ display: "inline-flex", alignItems: "center", gap: 0.45 }}>
              <Box sx={{ width: 7.5, height: 7.5, borderRadius: "50%", bgcolor: item.color }} />
              <Typography variant="caption" sx={{ fontSize: "0.66rem", color: palette.textSecondary, fontWeight: 500 }}>
                {item.label}
              </Typography>
            </Box>
          ))}
        </Box>
      )}

      {/* Flat Analytics Chart */}
      <AnalyticsChart chart={data.chart} palette={palette} />

      {/* Apple Maps Flat Hairline-Separated Place / Hotspot List (ZERO row cards!) */}
      {visibleCards.length > 0 && (
        <Box sx={{ mt: 1.25, borderTop: "0.5px solid", borderColor: palette.hairline }}>
          {visibleCards.map((c, cIdx) => (
            <Box
              key={cIdx}
              onClick={() => onFlyTo(c.lat, c.lon)}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.1,
                py: 0.85,
                px: 0.5,
                mx: -0.5,
                borderRadius: "10px",
                cursor: "pointer",
                position: "relative",
                transition: "background-color 0.12s ease",
                "&:hover": { bgcolor: palette.hoverBg },
                "&:not(:last-of-type)::after": {
                  content: '""',
                  position: "absolute",
                  left: 38,
                  right: 4,
                  bottom: 0,
                  height: "0.5px",
                  bgcolor: palette.hairline,
                },
              }}
            >
              <AppleCircleIcon kind={c.icon || "place"} size={26} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.6 }}>
                  <Typography
                    variant="body2"
                    noWrap
                    sx={{ fontWeight: 600, fontSize: "0.79rem", color: palette.textPrimary, letterSpacing: "-0.01em" }}
                  >
                    {c.title}
                  </Typography>
                  {c.live && <LiveBeacon label="LIVE" />}
                </Box>
                <Typography
                  variant="caption"
                  noWrap
                  sx={{ display: "block", fontSize: "0.69rem", color: palette.textSecondary, lineHeight: 1.3 }}
                >
                  {c.subtitle}
                </Typography>
              </Box>
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.35, flexShrink: 0 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontSize: "0.7rem",
                    fontWeight: 600,
                    color: palette.accent,
                    fontVariantNumeric: "tabular-nums",
                    whiteSpace: "nowrap",
                  }}
                >
                  {c.badge}
                </Typography>
                <UiIcon name="chevronRight" size={13} color={palette.textTertiary} />
              </Box>
            </Box>
          ))}
          {hasMoreCards && (
            <Button
              size="small"
              onClick={() => setShowAllCards((v) => !v)}
              sx={{
                mt: 0.25,
                textTransform: "none",
                fontSize: "0.72rem",
                fontWeight: 500,
                p: 0,
                minWidth: 0,
                color: palette.accent,
              }}
            >
              {showAllCards ? "Show fewer" : `Show ${cards.length - 4} more`}
            </Button>
          )}
        </Box>
      )}

      {/* Single-Line Quiet Provenance & Details Footer */}
      <Box
        data-testid="sg-sources-bar"
        sx={{
          mt: 1,
          pt: 0.75,
          borderTop: "0.5px solid",
          borderColor: palette.hairline,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 0.75,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, minWidth: 0, flex: 1 }}>
          <Box
            component="span"
            sx={{ width: 5, height: 5, borderRadius: "50%", bgcolor: palette.tone.good.dot, flexShrink: 0 }}
          />
          <Typography variant="caption" noWrap sx={{ fontSize: "0.65rem", color: palette.textTertiary }}>
            {citations.length > 0
              ? `Sources: ${citations.slice(0, 4).map((c) => c.short_label || c.source).join(", ")}${citations.length > 4 ? ` +${citations.length - 4}` : ""}`
              : `${data.mcp_tool} · ${data.latency_ms}ms`}
          </Typography>
        </Box>
        {(details.length > 0 || followUps.length > 0 || citations.length > 0) && (
          <Button
            size="small"
            onClick={() => setShowDetails((v) => !v)}
            sx={{
              textTransform: "none",
              fontSize: "0.68rem",
              fontWeight: 500,
              py: 0,
              px: 0.25,
              minWidth: 0,
              flexShrink: 0,
              color: palette.accent,
            }}
          >
            {showDetails ? "Less" : "Details"}
          </Button>
        )}
      </Box>

      <Collapse in={showDetails}>
        <Box sx={{ mt: 0.75, display: "flex", flexDirection: "column", gap: 0.5 }}>
          <Typography variant="caption" sx={{ fontSize: "0.64rem", color: palette.textTertiary }}>
            {data.mcp_tool} · {data.latency_ms}ms
          </Typography>
          {details.map((line, dIdx) => (
            <Typography
              key={dIdx}
              variant="caption"
              sx={{ fontSize: "0.71rem", color: palette.textSecondary, lineHeight: 1.4 }}
            >
              • {line}
            </Typography>
          ))}
          {citations.length > 0 && (
            <Box sx={{ mt: 0.25, pt: 0.5, borderTop: "0.5px solid", borderColor: palette.hairline, display: "flex", flexDirection: "column", gap: 0.25 }}>
              <Typography variant="caption" sx={{ fontSize: "0.64rem", fontWeight: 600, color: palette.textPrimary }}>
                Data Provenance
              </Typography>
              {citations.map((cit) => (
                <Typography
                  key={cit.id || cit.source}
                  variant="caption"
                  sx={{ fontSize: "0.64rem", color: palette.textSecondary, lineHeight: 1.35 }}
                >
                  {cit.source} — {cit.role} ({cit.license} · {cit.freshness})
                </Typography>
              ))}
            </Box>
          )}
          {followUps.length > 0 && (
            <Box sx={{ mt: 0.35, display: "flex", flexDirection: "column", gap: 0.25 }}>
              {followUps.map((fu, fIdx) => (
                <Button
                  key={fIdx}
                  size="small"
                  onClick={() => onPrompt(fu)}
                  sx={{
                    justifyContent: "flex-start",
                    textAlign: "left",
                    textTransform: "none",
                    fontSize: "0.72rem",
                    fontWeight: 500,
                    py: 0.35,
                    px: 0.5,
                    borderRadius: "8px",
                    color: palette.accent,
                    "&:hover": { bgcolor: palette.accentSoft },
                  }}
                >
                  ↳ {fu}
                </Button>
              ))}
            </Box>
          )}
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
  isFirst: PropTypes.bool,
};

export default function SgChatPane({ mode, weatherMode = "sunny", onTransitFlows }) {
  const isDark = mode === "theme-dark";
  const isMobile = useMediaQuery("(max-width:767px)");
  const palette = getPalette(isDark);
  const map = useMapInstance();
  const [open, setOpen] = useState(true);
  const [mobileDetent, setMobileDetent] = useState("half"); // "peek" | "half" | "full"
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const touchStartYRef = useRef(null);
  const touchDraggedRef = useRef(false);
  const [paneWidth, setPaneWidth] = useState(DEFAULT_WIDTH);
  const [resizing, setResizing] = useState(false);
  const [prompts, setPrompts] = useState(FALLBACK_PROMPTS);
  const [sessionId, setSessionId] = useState(() => newSessionId());
  const [cookieConsent, setCookieConsentState] = useState(() => getCookieConsent());
  const [userPrefs, setUserPrefs] = useState({});
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [activePersona, setActivePersona] = useState("All");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [suggestReplaceStart, setSuggestReplaceStart] = useState(0);
  const [suggestReplaceEnd, setSuggestReplaceEnd] = useState(null);
  const [isAtTagSuggest, setIsAtTagSuggest] = useState(false);
  const [cursorPos, setCursorPos] = useState(0);
  const [activeSuggestIdx, setActiveSuggestIdx] = useState(-1);
  const suppressSuggestRef = useRef(false);
  const inputRef = useRef(null);
  const scrollRef = useRef(null);

  const memoryAllowed = cookieConsent === "accepted";

  const refreshBackendMeta = (allowMem = memoryAllowed) => {
    // Auto-capture ?key=sgf_... from shared invite URL into localStorage on load
    getStoredApiKey();
    fetchChatPrompts()
      .then((list) => {
        if (list.length > 0) setPrompts(list);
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
    if (scrollRef.current && messages.length > 0) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  // Instant `@` place-tag search + intent-based default prompt autosuggest + live SG place suggest
  useEffect(() => {
    if (suppressSuggestRef.current) {
      suppressSuggestRef.current = false;
      return;
    }
    if (loading) {
      setSuggestions([]);
      setIsAtTagSuggest(false);
      setActiveSuggestIdx(-1);
      return;
    }

    const atTag = detectActiveAtTag(input, cursorPos);
    if (atTag) {
      setIsAtTagSuggest(true);
      setSuggestions((prev) => prev.filter((s) => s.kind !== "prompt"));
      const controller = new AbortController();
      const timer = setTimeout(() => {
        fetchPlaceSuggestions(atTag.querySlice, controller.signal)
          .then((res) => {
            if (controller.signal.aborted) return;
            const placeItems = Array.isArray(res?.suggestions) ? res.suggestions : [];
            setSuggestReplaceStart(atTag.atStart);
            setSuggestReplaceEnd(atTag.cursorEnd);
            setSuggestions(placeItems);
            setActiveSuggestIdx(placeItems.length > 0 ? 0 : -1);
          })
          .catch(() => {
            if (!controller.signal.aborted) setSuggestions([]);
          });
      }, 60);
      return () => {
        clearTimeout(timer);
        controller.abort();
      };
    }

    setIsAtTagSuggest(false);
    setSuggestReplaceEnd(null);

    if (input.trim().length < 2) {
      setSuggestions([]);
      setActiveSuggestIdx(-1);
      return;
    }

    const intentPool = [
      ...prompts,
      ...FALLBACK_PROMPTS.filter((f) => !prompts.some((p) => p.prompt === f.prompt)),
    ];
    const intentPrompts = matchIntentPrompts(input, intentPool, 4);
    const isTypingPlace = PLACE_PREP_RE.test(input.trim());

    // Show intent-matched default prompts immediately (0ms latency)
    if (intentPrompts.length > 0) {
      setSuggestions(intentPrompts.slice(0, 4));
      setActiveSuggestIdx(-1);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchPlaceSuggestions(input, controller.signal)
        .then((res) => {
          if (controller.signal.aborted) return;
          const placeItems = Array.isArray(res?.suggestions) ? res.suggestions : [];
          setSuggestReplaceStart(Number(res?.replace_start || 0));
          setSuggestReplaceEnd(null);
          // Mid-sentence place completion -> places first; starting an intent -> prompts first
          const merged = isTypingPlace
            ? [...placeItems.slice(0, 4), ...intentPrompts.slice(0, 2)]
            : [...intentPrompts.slice(0, 3), ...placeItems.slice(0, 3)];
          setSuggestions(merged);
          setActiveSuggestIdx(-1);
        })
        .catch(() => {
          if (!controller.signal.aborted) setSuggestions(intentPrompts.slice(0, 4));
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [input, cursorPos, loading, prompts]);

  const applySuggestion = (item, { fillOnly = false } = {}) => {
    if (!item) return;
    if (item.kind === "prompt") {
      suppressSuggestRef.current = true;
      setSuggestions([]);
      setIsAtTagSuggest(false);
      setActiveSuggestIdx(-1);
      if (fillOnly) {
        setInput(item.prompt || item.label);
        setTimeout(() => inputRef.current?.focus(), 0);
      } else {
        handleSend(item.prompt || item.label);
      }
      return;
    }
    const prefix = input.slice(0, suggestReplaceStart);
    const suffix =
      typeof suggestReplaceEnd === "number" ? input.slice(suggestReplaceEnd) : "";
    const inserted = item.insert_text || item.label;
    const sep = isAtTagSuggest && !suffix.startsWith(" ") ? " " : "";
    const nextCursor = `${prefix}${inserted}${sep}`.length;
    const nextVal = `${prefix}${inserted}${sep}${suffix}`;
    suppressSuggestRef.current = true;
    setInput(nextVal);
    setCursorPos(nextCursor);
    setSuggestions([]);
    setIsAtTagSuggest(false);
    setSuggestReplaceEnd(null);
    setActiveSuggestIdx(-1);
    if (suffix.length > 0) {
      setTimeout(() => {
        const el = inputRef.current;
        if (el && el.value === nextVal) {
          el.focus();
          try {
            el.setSelectionRange(nextCursor, nextCursor);
          } catch {
            // ignore
          }
        }
      }, 0);
    } else {
      inputRef.current?.focus();
    }
  };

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
    const lastUserPrompt =
      [...messages].reverse().find((m) => m.role === "user" && m.text)?.text || "";
    const lastAssistant = [...messages]
      .reverse()
      .find(
        (m) =>
          m.role === "assistant" &&
          m.data &&
          m.data.mcp_tool !== "explain_previous_result" &&
          m.data.mode_used !== "guardrail"
      )?.data;
    const clientCtx =
      lastAssistant || lastUserPrompt
        ? {
            last_prompt: lastUserPrompt,
            last_tool: lastAssistant?.mcp_tool || "",
            last_location:
              lastAssistant?.map_action?.origin?.name ||
              lastAssistant?.arguments?.location ||
              lastAssistant?.arguments?.origin ||
              lastAssistant?.cards?.[0]?.title ||
              "",
            last_reply: lastAssistant?.reply || "",
            last_metrics: lastAssistant?.metrics || [],
            last_details: lastAssistant?.details || [],
            last_chart_title: lastAssistant?.chart?.title || "",
            last_tools_executed: lastAssistant?.grounding?.tools_executed || [],
          }
        : null;
    setInput("");
    setSuggestions([]);
    setActiveSuggestIdx(-1);
    setMessages((prev) => [...prev, { role: "user", text }]);
    setLoading(true);
    try {
      // Unified pipeline: always deterministic first, followed by AI fallback/reasoning
      const res = await runSpatialChat(
        text,
        "auto",
        sessionId,
        memoryAllowed,
        clientCtx,
        weatherMode
      );
      if (res.session_id && res.session_id !== sessionId) setSessionId(res.session_id);
      if (memoryAllowed && res.user_preferences) setUserPrefs(res.user_preferences);

      // Clear previous prompt thread & stale map overlays when the new question is unrelated
      const shouldClearPrev = Boolean(res.clear_previous);
      if (shouldClearPrev) {
        if (map) clearMcpResultsFromMap(map);
        setMessages([
          { role: "user", text },
          { role: "assistant", data: res },
        ]);
      } else {
        setMessages((prev) => [...prev, { role: "assistant", data: res }]);
      }

      // Always sync/disable transit tap-in/tap-out animation (never linger on road traffic etc.)
      const nextFlows = res?.map_action?.transit_flows || null;
      if (onTransitFlows) {
        onTransitFlows(nextFlows);
      }

      if (map && res.map_action) {
        const hasFlows = Boolean(nextFlows);
        if (isMobile) {
          setMobileDetent(hasFlows ? "peek" : "half");
        }
        renderChatMapAction(map, res.map_action, {
          rightPadding: isMobile ? 24 : open ? paneWidth + 32 : 80,
          bottomPadding: isMobile
            ? hasFlows
              ? 300
              : Math.round(window.innerHeight * 0.48)
            : hasFlows
            ? 175
            : 84,
        });
      }
    } catch (err) {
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
    if (onTransitFlows) onTransitFlows(null);
  };

  const handleForgetMemory = async () => {
    await forgetUserMemory();
    setUserPrefs({});
    setSessionId(newSessionId());
  };

  const handleFlyTo = (lat, lon) => {
    if (!map || lat == null || lon == null) return;
    if (isMobile) setMobileDetent("peek");
    map.flyTo({
      center: [lon, lat],
      zoom: 16.6,
      padding: isMobile
        ? { top: 72, left: 24, bottom: 140, right: 24 }
        : { top: 80, left: 80, bottom: 80, right: open ? paneWidth + 32 : 80 },
      duration: 600,
    });
  };

  const toggleMobileCollapse = () => {
    setMobileDetent((d) => (d === "peek" ? "half" : "peek"));
  };

  const handleSheetTouchStart = (e) => {
    if (!isMobile) return;
    // Don't hijack taps on buttons/controls inside the header
    if (e.target?.closest?.("button, input, a")) return;
    touchStartYRef.current = e.touches?.[0]?.clientY ?? null;
    touchDraggedRef.current = false;
    setDragOffsetY(0);
  };

  const handleSheetTouchMove = (e) => {
    if (!isMobile || touchStartYRef.current == null) return;
    const curY = e.touches?.[0]?.clientY ?? touchStartYRef.current;
    const dy = curY - touchStartYRef.current;
    if (Math.abs(dy) > 6) touchDraggedRef.current = true;
    // Clamp live drag offset so sheet visibly tracks the user's thumb
    setDragOffsetY(Math.max(-220, Math.min(320, dy)));
  };

  const handleSheetTouchEnd = (e) => {
    if (!isMobile || touchStartYRef.current == null) return;
    const endY = e.changedTouches?.[0]?.clientY ?? touchStartYRef.current;
    const dy = endY - touchStartYRef.current;
    touchStartYRef.current = null;
    setDragOffsetY(0);
    if (Math.abs(dy) < 22) return;
    if (dy < 0) {
      // Swiped up -> expand
      setMobileDetent((d) => (d === "peek" ? "half" : "full"));
    } else {
      // Swiped down -> collapse smoothly (big swipe goes straight to peek)
      if (dy > 110) {
        setMobileDetent("peek");
      } else {
        setMobileDetent((d) => (d === "full" ? "half" : "peek"));
      }
    }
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
          top: 62,
          right: 14,
          zIndex: 1050,
          borderRadius: 999,
          textTransform: "none",
          fontWeight: 600,
          fontFamily: APPLE_FONT,
          px: 1.6,
          py: 0.7,
          gap: 0.7,
          bgcolor: palette.sheetBg,
          color: palette.textPrimary,
          border: "0.5px solid",
          borderColor: palette.hairline,
          backdropFilter: "blur(24px) saturate(180%)",
          boxShadow: "0 4px 16px rgba(0,0,0,0.12)",
          "&:hover": { bgcolor: palette.sheetBg, opacity: 0.96 },
        }}
      >
        <UiIcon name="search" size={15} color={palette.accent} />
        SG Co-Pilot
      </Button>
    );
  }

  const isMobilePeek = isMobile && mobileDetent === "peek";

  const suggestListEl = suggestions.length > 0 ? (
    <Box
      data-testid="sg-autosuggest-list"
      data-at-tag={isAtTagSuggest ? "true" : "false"}
      role="listbox"
      sx={{
        borderTop: isMobile ? "none" : "0.5px solid",
        borderBottom: "0.5px solid",
        borderColor: palette.hairline,
        bgcolor: isDark ? "rgba(38, 38, 42, 0.96)" : "rgba(255, 255, 255, 0.97)",
        maxHeight: isMobile ? 210 : 250,
        overflowY: "auto",
        flexShrink: 0,
      }}
    >
      {isAtTagSuggest && (
        <Box
          data-testid="sg-at-tag-header"
          sx={{
            px: 1.75,
            py: 0.45,
            borderBottom: "0.5px solid",
            borderColor: palette.hairline,
            bgcolor: palette.insetBg,
          }}
        >
          <Typography
            sx={{
              fontSize: "0.64rem",
              fontWeight: 700,
              letterSpacing: "0.02em",
              textTransform: "uppercase",
              color: palette.accent,
            }}
          >
            @ Tag Singapore Place, MRT, or Postcode
          </Typography>
        </Box>
      )}
      {suggestions.map((item, idx) => {
        const isActive = idx === activeSuggestIdx;
        const badgeKind =
          item.kind === "prompt"
            ? item.iconKind || "place"
            : item.kind === "mrt"
            ? "mrt"
            : item.kind === "postcode"
            ? "origin"
            : item.kind === "locality"
            ? "transit"
            : "place";
        return (
          <Box
            key={`${item.kind}-${item.label}-${idx}`}
            role="option"
            aria-selected={isActive}
            data-testid={`sg-autosuggest-item-${idx}`}
            data-kind={item.kind}
            onMouseDown={(e) => {
              e.preventDefault();
              applySuggestion(item);
            }}
            sx={{
              px: 1.75,
              py: isMobile ? 0.85 : 0.65,
              display: "flex",
              alignItems: "center",
              gap: 1.1,
              cursor: "pointer",
              bgcolor: isActive ? palette.hoverBg : "transparent",
              borderBottom: idx < suggestions.length - 1 ? "0.5px solid" : "none",
              borderColor: palette.hairline,
              "&:hover": { bgcolor: palette.hoverBg },
            }}
          >
            <AppleCircleIcon kind={badgeKind} size={22} />
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography
                noWrap={item.kind !== "prompt"}
                sx={{ fontSize: "0.78rem", fontWeight: 600, color: palette.textPrimary, lineHeight: 1.25 }}
              >
                {item.label}
              </Typography>
              {item.subtitle && (
                <Typography
                  noWrap
                  sx={{ fontSize: "0.66rem", color: item.kind === "prompt" ? palette.accent : palette.textSecondary, lineHeight: 1.2 }}
                >
                  {item.subtitle}
                </Typography>
              )}
            </Box>
          </Box>
        );
      })}
    </Box>
  ) : null;

  const searchCapsule = (
    <Box
      component="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (activeSuggestIdx >= 0 && suggestions[activeSuggestIdx]) {
          applySuggestion(suggestions[activeSuggestIdx]);
          return;
        }
        handleSend();
      }}
      sx={{
        px: 1.5,
        py: isMobile ? 0.8 : 1.05,
        pb: isMobile && isMobilePeek && suggestions.length === 0 ? "calc(10px + env(safe-area-inset-bottom, 0px))" : undefined,
        borderTop: isMobile ? "none" : "0.5px solid",
        borderBottom: isMobile && (!isMobilePeek || suggestions.length > 0) ? "0.5px solid" : "none",
        borderColor: palette.hairline,
        display: "flex",
        alignItems: "center",
        gap: 0.7,
        flexShrink: 0,
      }}
    >
      <Box
        sx={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          gap: 0.7,
          px: 1.25,
          py: isMobile ? 0.65 : 0.5,
          borderRadius: 999,
          bgcolor: palette.insetBg,
        }}
      >
        <UiIcon name="search" size={14} color={palette.textTertiary} />
        <InputBase
          fullWidth
          inputRef={inputRef}
          placeholder="Ask Singapore or type @ to tag a place..."
          value={input}
          onFocus={(e) => {
            if (isMobile && mobileDetent === "peek") setMobileDetent("half");
            setCursorPos(e.target.selectionStart ?? input.length);
          }}
          onClick={(e) => {
            setCursorPos(e.target.selectionStart ?? input.length);
          }}
          onKeyUp={(e) => {
            if (!["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(e.key)) {
              setCursorPos(e.target.selectionStart ?? input.length);
            }
          }}
          onBlur={() => {
            setTimeout(() => {
              setSuggestions([]);
              setIsAtTagSuggest(false);
            }, 120);
          }}
          onKeyDown={(e) => {
            if (suggestions.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveSuggestIdx((i) => (i + 1) % suggestions.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveSuggestIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
            } else if (
              e.key === "Enter" &&
              (isAtTagSuggest || activeSuggestIdx >= 0) &&
              suggestions[activeSuggestIdx >= 0 ? activeSuggestIdx : 0]
            ) {
              e.preventDefault();
              applySuggestion(suggestions[activeSuggestIdx >= 0 ? activeSuggestIdx : 0]);
            } else if (e.key === "Tab" && suggestions[activeSuggestIdx >= 0 ? activeSuggestIdx : 0]) {
              e.preventDefault();
              applySuggestion(suggestions[activeSuggestIdx >= 0 ? activeSuggestIdx : 0], { fillOnly: true });
            } else if (e.key === "Escape") {
              setSuggestions([]);
              setIsAtTagSuggest(false);
              setActiveSuggestIdx(-1);
            }
          }}
          onChange={(e) => {
            setInput(e.target.value);
            setCursorPos(e.target.selectionStart ?? e.target.value.length);
          }}
          disabled={loading}
          sx={{
            fontSize: isMobile ? "1rem" : "0.8rem",
            color: palette.textPrimary,
            "& input": { p: 0 },
          }}
        />
      </Box>
      <IconButton
        type="submit"
        size="small"
        disabled={loading || !input.trim()}
        aria-label="Send message"
        sx={{
          width: isMobile ? 34 : 30,
          height: isMobile ? 34 : 30,
          borderRadius: "50%",
          bgcolor: palette.accent,
          color: "#ffffff",
          "&:hover": { opacity: 0.9, bgcolor: palette.accent },
          "&.Mui-disabled": { bgcolor: palette.insetBg, color: palette.textTertiary },
        }}
      >
        <UiIcon name="send" size={15} color="currentColor" />
      </IconButton>
    </Box>
  );

  return (
    <Paper
      elevation={0}
      data-testid="sg-chat-pane"
      sx={{
        position: "fixed",
        top: isMobile ? "auto" : 60,
        left: isMobile ? 0 : "auto",
        right: isMobile ? 0 : 14,
        bottom: isMobile ? 0 : 14,
        width: isMobile ? "100%" : paneWidth,
        height: isMobile
          ? mobileDetent === "peek"
            ? "auto"
            : mobileDetent === "full"
            ? "85dvh"
            : "48dvh"
          : "auto",
        maxHeight: isMobile ? "88dvh" : "none",
        zIndex: 1050,
        display: "flex",
        flexDirection: "column",
        borderRadius: isMobile ? "20px 20px 0 0" : "18px",
        overflow: "hidden",
        pb: isMobile && !isMobilePeek ? "env(safe-area-inset-bottom, 0px)" : 0,
        fontFamily: APPLE_FONT,
        "& *": { fontFamily: APPLE_FONT },
        bgcolor: palette.sheetBg,
        color: palette.textPrimary,
        backdropFilter: "blur(36px) saturate(190%)",
        WebkitBackdropFilter: "blur(36px) saturate(190%)",
        border: "0.5px solid",
        borderColor: palette.border,
        boxShadow: isDark
          ? "0 18px 46px rgba(0, 0, 0, 0.45), 0 0 0 0.5px rgba(255,255,255,0.10)"
          : "0 -6px 28px rgba(0, 0, 0, 0.12), 0 12px 36px rgba(0, 0, 0, 0.10), 0 0 0 0.5px rgba(60, 60, 67, 0.08)",
        transform: isMobile && dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : "none",
        transition:
          resizing || dragOffsetY !== 0
            ? "none"
            : "width 0.18s cubic-bezier(0.25, 0.1, 0.25, 1), height 0.24s cubic-bezier(0.25, 0.1, 0.25, 1), transform 0.2s ease",
      }}
    >
      {/* Mobile iOS Bottom-Sheet Grab Handle + Header Drag Zone */}
      {isMobile && (
        <Box
          data-testid="sg-sheet-handle"
          onClick={() => {
            if (!touchDraggedRef.current) toggleMobileCollapse();
          }}
          onTouchStart={handleSheetTouchStart}
          onTouchMove={handleSheetTouchMove}
          onTouchEnd={handleSheetTouchEnd}
          sx={{
            pt: 1.0,
            pb: 0.45,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            cursor: "pointer",
            touchAction: "none",
            flexShrink: 0,
          }}
        >
          <Box
            sx={{
              width: 40,
              height: 4.5,
              borderRadius: 99,
              bgcolor: palette.textTertiary,
              opacity: 0.5,
            }}
          />
        </Box>
      )}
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
            "&:hover > div": { opacity: 0.9, bgcolor: palette.accent },
          }}
        >
          <Box
            sx={{
              width: 3,
              height: 32,
              borderRadius: 2,
              bgcolor: palette.textTertiary,
              opacity: resizing ? 1 : 0.25,
              transition: "opacity 0.15s, background-color 0.15s",
            }}
          />
        </Box>
      </Tooltip>

      {/* Clean Single-Surface Sheet Header (also touch-draggable on mobile!) */}
      <Box
        onTouchStart={handleSheetTouchStart}
        onTouchMove={handleSheetTouchMove}
        onTouchEnd={handleSheetTouchEnd}
        sx={{
          pl: 2,
          pr: 1.25,
          py: isMobile ? 0.75 : 1.05,
          touchAction: isMobile ? "none" : "auto",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "0.5px solid",
          borderColor: palette.hairline,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
          <Typography
            variant="subtitle2"
            noWrap
            sx={{ fontWeight: 600, fontSize: "0.92rem", letterSpacing: "-0.02em", color: palette.textPrimary }}
          >
            SG Co-Pilot
          </Typography>
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.15 }}>
          <Tooltip title="Report issue / Send feedback">
            <IconButton
              size="small"
              data-testid="sg-feedback-btn"
              onClick={() => setFeedbackOpen(true)}
              aria-label="Send feedback"
              sx={{ color: palette.textTertiary, "&:hover": { color: palette.accent } }}
            >
              <UiIcon name="feedback" size={14} />
            </IconButton>
          </Tooltip>
          {messages.length > 0 && (
            <Tooltip title="New search & clear map">
              <IconButton size="small" onClick={handleClear} aria-label="Reset chat" sx={{ color: palette.textTertiary }}>
                <UiIcon name="reset" size={14} />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip title={paneWidth >= 460 ? "Compact width" : "Expand width"}>
            <IconButton
              size="small"
              onClick={toggleExpand}
              aria-label="Toggle pane width"
              sx={{ color: palette.textTertiary, display: { xs: "none", sm: "inline-flex" } }}
            >
              <UiIcon name={paneWidth >= 460 ? "compact" : "expand"} size={14} />
            </IconButton>
          </Tooltip>
          <Tooltip title={isMobile ? (isMobilePeek ? "Expand sheet" : "Slide down") : "Hide"}>
            <IconButton
              size="small"
              data-testid="sg-sheet-collapse-btn"
              onClick={() => (isMobile ? toggleMobileCollapse() : setOpen(false))}
              aria-label={isMobile ? (isMobilePeek ? "Expand sheet" : "Collapse sheet down") : "Minimize chat"}
              sx={{
                color: palette.textTertiary,
                transform: isMobile ? (isMobilePeek ? "rotate(-90deg)" : "rotate(90deg)") : "none",
                transition: "transform 0.18s ease",
              }}
            >
              <UiIcon name="chevronRight" size={16} />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {/* Mobile puts Search Capsule right below header so Peek mode stays sleek & actionable */}
      {isMobile && searchCapsule}
      {isMobile && suggestListEl}

      {/* Ultra-Subtle Single-Line Cookie Consent (zero bulky boxes) */}
      {!isMobilePeek && cookieConsent === "" && (
        <Box
          data-testid="sg-cookie-consent"
          sx={{
            px: 2,
            py: 0.7,
            borderBottom: "0.5px solid",
            borderColor: palette.hairline,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Typography variant="caption" sx={{ fontSize: "0.68rem", lineHeight: 1.3, color: palette.textSecondary }}>
            Remember home area & context via cookie?
          </Typography>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.9, flexShrink: 0 }}>
            <Box
              component="button"
              type="button"
              data-testid="sg-cookie-allow"
              onClick={() => handleConsentChoice("accepted")}
              sx={{
                border: 0,
                background: "none",
                p: 0,
                cursor: "pointer",
                fontSize: "0.7rem",
                fontWeight: 600,
                color: palette.accent,
              }}
            >
              Allow
            </Box>
            <Box
              component="button"
              type="button"
              data-testid="sg-cookie-decline"
              onClick={() => handleConsentChoice("declined")}
              sx={{
                border: 0,
                background: "none",
                p: 0,
                cursor: "pointer",
                fontSize: "0.7rem",
                fontWeight: 500,
                color: palette.textTertiary,
              }}
            >
              Not Now
            </Box>
          </Box>
        </Box>
      )}

      {/* Compact Remembered Preferences Row */}
      {!isMobilePeek && memoryAllowed && (userPrefs?.home_location || userPrefs?.business_focus) && (
        <Box
          data-testid="sg-memory-bar"
          sx={{
            px: 2,
            py: 0.5,
            borderBottom: "0.5px solid",
            borderColor: palette.hairline,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 0.75,
          }}
        >
          <Typography variant="caption" noWrap sx={{ fontSize: "0.67rem", color: palette.textSecondary }}>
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
            sx={{ textTransform: "none", fontSize: "0.66rem", p: 0, minWidth: 0, color: palette.textTertiary }}
          >
            Forget
          </Button>
        </Box>
      )}

      {!isMobilePeek && cookieConsent === "declined" && (
        <Box
          sx={{
            px: 2,
            py: 0.45,
            borderBottom: "0.5px solid",
            borderColor: palette.hairline,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Typography variant="caption" sx={{ fontSize: "0.65rem", color: palette.textTertiary }}>
            Memory off (stateless)
          </Typography>
          <Button
            size="small"
            onClick={() => handleConsentChoice("accepted")}
            sx={{ textTransform: "none", fontSize: "0.65rem", p: 0, minWidth: 0, color: palette.accent }}
          >
            Enable
          </Button>
        </Box>
      )}

      {/* Main Unified Sheet Body — ZERO Nested Cards (collapsed in mobile Peek mode) */}
      {!isMobilePeek && (
      <Box
        ref={scrollRef}
        sx={{
          flex: 1,
          overflowY: "auto",
          WebkitOverflowScrolling: "touch",
          px: 2,
          py: 1.15,
          display: "flex",
          flexDirection: "column",
          gap: 0.75,
        }}
      >
        {messages.length === 0 ? (
          <Box>
            {/* Compact Apple Maps Category Strip */}
            <Box
              sx={{
                display: "flex",
                gap: 0.5,
                overflowX: "auto",
                pb: 1,
                mb: 0.5,
                scrollbarWidth: "none",
                "&::-webkit-scrollbar": { display: "none" },
              }}
            >
              {["All", "Commuter", "Car Rider", "Business Owner", "Climate / Urban", "Maritime"].map((p) => {
                const active = activePersona === p;
                const shortLabel =
                  p === "Business Owner" ? "Business" : p === "Climate / Urban" ? "Climate" : p;
                return (
                  <Box
                    key={p}
                    component="button"
                    type="button"
                    onClick={() => setActivePersona(p)}
                    sx={{
                      border: 0,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                      px: 1.15,
                      py: 0.4,
                      borderRadius: 999,
                      fontSize: "0.7rem",
                      fontWeight: active ? 600 : 500,
                      bgcolor: active ? palette.accent : palette.insetBg,
                      color: active ? "#FFFFFF" : palette.textSecondary,
                      transition: "all 0.12s ease",
                      "&:hover": { opacity: active ? 1 : 0.85 },
                    }}
                  >
                    {shortLabel}
                  </Box>
                );
              })}
            </Box>

            {/* Quiet Section Header */}
            <Typography
              variant="caption"
              sx={{
                display: "block",
                fontSize: "0.64rem",
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                color: palette.textTertiary,
                mb: 0.35,
              }}
            >
              Explore Singapore
            </Typography>

            {/* Flat Apple Maps Hairline-Separated Suggestion List (ZERO Cards!) */}
            <Box sx={{ display: "flex", flexDirection: "column" }}>
              {visiblePrompts.map((item, idx) => {
                const kind = inferPromptKind(item.persona, item.prompt);
                return (
                  <Box
                    key={idx}
                    onClick={() => handleSend(item.prompt)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && handleSend(item.prompt)}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 1.15,
                      py: 0.9,
                      px: 0.5,
                      mx: -0.5,
                      borderRadius: "10px",
                      cursor: "pointer",
                      position: "relative",
                      transition: "background-color 0.12s ease",
                      "&:hover": { bgcolor: palette.hoverBg },
                      "&:not(:last-of-type)::after": {
                        content: '""',
                        position: "absolute",
                        left: 39,
                        right: 4,
                        bottom: 0,
                        height: "0.5px",
                        bgcolor: palette.hairline,
                      },
                    }}
                  >
                    <AppleCircleIcon kind={kind} size={26} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography
                        variant="body2"
                        sx={{
                          fontSize: "0.8rem",
                          fontWeight: 500,
                          lineHeight: 1.32,
                          color: palette.textPrimary,
                          letterSpacing: "-0.01em",
                        }}
                      >
                        {item.prompt}
                      </Typography>
                      <Typography
                        variant="caption"
                        sx={{ fontSize: "0.66rem", color: palette.textTertiary, lineHeight: 1.2 }}
                      >
                        {item.persona}
                      </Typography>
                    </Box>
                    <UiIcon name="chevronRight" size={14} color={palette.textTertiary} />
                  </Box>
                );
              })}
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
                    maxWidth: "88%",
                    px: 1.35,
                    py: 0.65,
                    borderRadius: "16px 16px 4px 16px",
                    bgcolor: palette.userBubbleBg,
                    color: palette.userBubbleText,
                    fontSize: "0.79rem",
                    fontWeight: 500,
                    letterSpacing: "-0.01em",
                    lineHeight: 1.35,
                  }}
                >
                  {m.text}
                </Box>
              );
            }
            if (m.role === "error") {
              return (
                <Typography key={idx} variant="caption" sx={{ color: palette.tone.warn.text, fontSize: "0.75rem", py: 0.5 }}>
                  {m.text}
                </Typography>
              );
            }
            return (
              <AssistantMessage
                key={idx}
                data={m.data}
                palette={palette}
                onFlyTo={handleFlyTo}
                onPrompt={handleSend}
                isFirst={idx <= 1}
              />
            );
          })
        )}

        {loading && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.85, py: 0.5 }}>
            <CircularProgress size={13} sx={{ color: palette.accent }} />
            <Typography variant="caption" sx={{ color: palette.textSecondary, fontSize: "0.72rem" }}>
              Searching Singapore spatial data…
            </Typography>
          </Box>
        )}
      </Box>
      )}

      {/* Desktop puts autosuggest directly above the bottom Search Capsule */}
      {!isMobile && suggestListEl}
      {!isMobile && searchCapsule}

      <SgFeedbackModal
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        isDark={isDark}
        isMobile={isMobile}
        map={map}
        lastPrompt={[...messages].reverse().find((m) => m.role === "user")?.text || ""}
        lastReply={[...messages].reverse().find((m) => m.role === "assistant")?.data?.reply || ""}
        lastMcpTool={[...messages].reverse().find((m) => m.role === "assistant")?.data?.mcp_tool || ""}
        sessionId={sessionId}
      />
    </Paper>
  );
}

SgChatPane.propTypes = {
  mode: PropTypes.string,
  weatherMode: PropTypes.oneOf(["sunny", "rain"]),
  onTransitFlows: PropTypes.func,
};
