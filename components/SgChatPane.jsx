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
  runSpatialChat,
  renderChatMapAction,
  clearMcpResultsFromMap,
} from "@/lib/sgMcpSearch";

const MIN_WIDTH = 300;
const DEFAULT_WIDTH = 340;
const EXPANDED_WIDTH = 520;
const MAX_WIDTH = 680;

const FALLBACK_PROMPTS = [
  { persona: "Commuter", prompt: "How busy is Orchard MRT & ION Orchard right now vs peak hours?" },
  { persona: "Commuter", prompt: "What's the driest sheltered walk to MRT from 520201 in rain?" },
  { persona: "Commuter", prompt: "Find coffee spots within 500m walk of 19 Balmoral Road" },
  { persona: "Car Rider", prompt: "What are my chances of finding parking near Suntec City right now?" },
  { persona: "Car Rider", prompt: "How fast is parking filling up near ION Orchard (238801)?" },
  { persona: "Business Owner", prompt: "Find top opportunities to open a coffee shop with high HDB residents" },
  { persona: "Business Owner", prompt: "Give me a full business site dossier for 520201 for a coffee shop" },
  { persona: "Business Owner", prompt: "Compare Tampines vs Punggol for opening a weekend bakery" },
  { persona: "Business Owner", prompt: "Where is active construction and new business growth in Jurong East?" },
];

// Overture-matched palette with crisp subtle contrast over the map canvas
function getPalette(isDark) {
  if (isDark) {
    return {
      panelBg: "rgba(24, 27, 32, 0.94)",
      headerBg: "rgba(30, 34, 41, 0.98)",
      surfaceBg: "#22262e",
      surfaceHover: "#2a303a",
      border: "rgba(255, 255, 255, 0.14)",
      borderSubtle: "rgba(255, 255, 255, 0.08)",
      textPrimary: "#f3f4f6",
      textSecondary: "#9ca3af",
      accent: "#33b5e5",
      accentSoft: "rgba(51, 181, 229, 0.14)",
      userBubbleBg: "#2563eb",
      userBubbleText: "#ffffff",
      tone: {
        good: { dot: "#10b981", text: "#6ee7b7", bg: "rgba(16, 185, 129, 0.12)" },
        warn: { dot: "#f43f5e", text: "#fda4af", bg: "rgba(244, 63, 94, 0.13)" },
        info: { dot: "#33b5e5", text: "#7dd3fc", bg: "rgba(51, 181, 229, 0.12)" },
      },
    };
  }
  return {
    panelBg: "rgba(247, 249, 251, 0.96)",
    headerBg: "rgba(255, 255, 255, 0.98)",
    surfaceBg: "#ffffff",
    surfaceHover: "#f1f5f9",
    border: "rgba(33, 53, 71, 0.18)",
    borderSubtle: "rgba(33, 53, 71, 0.10)",
    textPrimary: "#213547",
    textSecondary: "#5c6f82",
    accent: "#0284c7",
    accentSoft: "rgba(2, 132, 199, 0.10)",
    userBubbleBg: "#213547",
    userBubbleText: "#ffffff",
    tone: {
      good: { dot: "#059669", text: "#047857", bg: "rgba(5, 150, 105, 0.10)" },
      warn: { dot: "#e11d48", text: "#be123c", bg: "rgba(225, 29, 72, 0.09)" },
      info: { dot: "#0284c7", text: "#0369a1", bg: "rgba(2, 132, 199, 0.09)" },
    },
  };
}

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

  return (
    <Box
      sx={{
        width: "100%",
        p: 1.25,
        borderRadius: 2,
        bgcolor: palette.surfaceBg,
        border: "1px solid",
        borderColor: palette.borderSubtle,
      }}
    >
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

      {/* Single Crisp Headline */}
      <InlineBold text={data.reply} color={palette.textPrimary} />

      {/* Top 3 Compact Clickable Rows */}
      {visibleCards.length > 0 && (
        <Box sx={{ mt: 1, display: "flex", flexDirection: "column", gap: 0.5 }}>
          {visibleCards.map((c, cIdx) => (
            <Box
              key={cIdx}
              onClick={() => onFlyTo(c.lat, c.lon)}
              sx={{
                px: 0.9,
                py: 0.6,
                borderRadius: 1.5,
                cursor: "pointer",
                border: "1px solid",
                borderColor: palette.borderSubtle,
                bgcolor: "transparent",
                transition: "background-color 0.12s, border-color 0.12s",
                "&:hover": {
                  bgcolor: palette.surfaceHover,
                  borderColor: palette.accent,
                },
              }}
            >
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1 }}>
                <Typography
                  variant="caption"
                  noWrap
                  sx={{ fontWeight: 600, fontSize: "0.76rem", color: palette.textPrimary }}
                >
                  {c.title}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    fontSize: "0.68rem",
                    fontWeight: 700,
                    color: palette.accent,
                    bgcolor: palette.accentSoft,
                    px: 0.65,
                    py: 0.1,
                    borderRadius: 1,
                    whiteSpace: "nowrap",
                  }}
                >
                  {c.badge}
                </Typography>
              </Box>
              <Typography
                variant="caption"
                noWrap
                sx={{ display: "block", fontSize: "0.69rem", color: palette.textSecondary }}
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
        {(details.length > 0 || followUps.length > 0) && (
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
            {showDetails ? "Hide details" : "Details & next"}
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
  const [activePersona, setActivePersona] = useState("All");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    fetchChatPrompts()
      .then((list) => {
        if (list.length > 0) setPrompts(list);
      })
      .catch(() => {});
    fetchChatStatus()
      .then((st) => setLlmStatus(st))
      .catch(() => {});
  }, []);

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
    setInput("");
    setMessages((prev) => [...prev, { role: "user", text }]);
    setLoading(true);
    try {
      const res = await runSpatialChat(text, chatMode);
      setMessages((prev) => [...prev, { role: "assistant", data: res }]);
      if (map && res.map_action) {
        renderChatMapAction(map, res.map_action, { rightPadding: open ? paneWidth + 32 : 80 });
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
    if (map) clearMcpResultsFromMap(map);
  };

  const handleFlyTo = (lat, lon) => {
    if (!map || lat == null || lon == null) return;
    map.flyTo({
      center: [lon, lat],
      zoom: 16.4,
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
          px: 1.75,
          py: 0.85,
          bgcolor: palette.headerBg,
          color: palette.textPrimary,
          border: "1px solid",
          borderColor: palette.border,
          backdropFilter: "blur(14px)",
          boxShadow: "0 6px 20px rgba(0,0,0,0.22)",
          "&:hover": { bgcolor: palette.surfaceHover },
        }}
      >
        <span className="material-symbols-outlined" style={{ fontSize: 18, marginRight: 6, color: palette.accent }}>
          chat_spark
        </span>
        SG Co-Pilot
      </Button>
    );
  }

  return (
    <Paper
      elevation={6}
      data-testid="sg-chat-pane"
      sx={{
        position: "fixed",
        top: 68,
        right: 12,
        bottom: 12,
        width: { xs: "calc(100vw - 24px)", sm: paneWidth },
        zIndex: 1050,
        display: "flex",
        flexDirection: "column",
        borderRadius: 2.5,
        overflow: "hidden",
        bgcolor: palette.panelBg,
        color: palette.textPrimary,
        backdropFilter: "blur(16px)",
        border: "1px solid",
        borderColor: palette.border,
        boxShadow: isDark ? "0 12px 32px rgba(0,0,0,0.45)" : "0 10px 28px rgba(33,53,71,0.16)",
        transition: resizing ? "none" : "width 0.16s ease",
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

      {/* Header */}
      <Box
        sx={{
          pl: 2,
          pr: 1,
          py: 1,
          bgcolor: palette.headerBg,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "1px solid",
          borderColor: palette.borderSubtle,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}>
          <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: palette.accent, flexShrink: 0 }} />
          <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700, fontSize: "0.82rem" }}>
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
                borderRadius: 1.25,
                bgcolor: palette.surfaceBg,
                border: "1px solid",
                borderColor: palette.borderSubtle,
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
                    px: 0.65,
                    py: 0.15,
                    borderRadius: 1,
                    fontSize: "0.64rem",
                    fontWeight: chatMode === opt.id ? 700 : 500,
                    bgcolor: chatMode === opt.id ? palette.accent : "transparent",
                    color: chatMode === opt.id ? "#ffffff" : palette.textSecondary,
                    lineHeight: 1.2,
                  }}
                >
                  {opt.label}
                </Box>
              ))}
            </Box>
          </Tooltip>
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.25 }}>
          {messages.length > 0 && (
            <Tooltip title="New chat & clear map">
              <IconButton size="small" onClick={handleClear} sx={{ color: palette.textSecondary }}>
                <span className="material-symbols-outlined" style={{ fontSize: 17 }}>restart_alt</span>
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
              <span className="material-symbols-outlined" style={{ fontSize: 17 }}>
                {paneWidth >= 460 ? "close_fullscreen" : "open_in_full"}
              </span>
            </IconButton>
          </Tooltip>
          <Tooltip title="Minimize">
            <IconButton size="small" onClick={() => setOpen(false)} sx={{ color: palette.textSecondary }}>
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>chevron_right</span>
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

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
              {["All", "Commuter", "Car Rider", "Business Owner"].map((p) => (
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
                    px: 1.15,
                    py: 0.85,
                    borderRadius: 1.75,
                    cursor: "pointer",
                    bgcolor: palette.surfaceBg,
                    border: "1px solid",
                    borderColor: palette.borderSubtle,
                    transition: "border-color 0.14s, background-color 0.14s",
                    "&:hover": {
                      borderColor: palette.accent,
                      bgcolor: palette.surfaceHover,
                    },
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{
                      display: "block",
                      fontSize: "0.64rem",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: 0.45,
                      color: palette.accent,
                      mb: 0.25,
                    }}
                  >
                    {item.persona}
                  </Typography>
                  <Typography variant="body2" sx={{ fontSize: "0.78rem", lineHeight: 1.35, color: palette.textPrimary }}>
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
                    maxWidth: "88%",
                    px: 1.25,
                    py: 0.7,
                    borderRadius: "12px 12px 3px 12px",
                    bgcolor: palette.userBubbleBg,
                    color: palette.userBubbleText,
                    fontSize: "0.78rem",
                    lineHeight: 1.35,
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

      {/* Input */}
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        sx={{
          pl: 1.75,
          pr: 1.25,
          py: 1,
          bgcolor: palette.headerBg,
          borderTop: "1px solid",
          borderColor: palette.borderSubtle,
          display: "flex",
          alignItems: "center",
          gap: 0.75,
        }}
      >
        <InputBase
          fullWidth
          placeholder="Ask about parking, MRT crowd, shelter, sites..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          sx={{
            fontSize: "0.8rem",
            px: 1.15,
            py: 0.55,
            borderRadius: 1.75,
            color: palette.textPrimary,
            bgcolor: palette.surfaceBg,
            border: "1px solid",
            borderColor: palette.borderSubtle,
          }}
        />
        <IconButton
          type="submit"
          size="small"
          disabled={loading || !input.trim()}
          aria-label="Send message"
          sx={{
            bgcolor: palette.accent,
            color: "#ffffff",
            "&:hover": { opacity: 0.9, bgcolor: palette.accent },
            "&.Mui-disabled": { bgcolor: palette.borderSubtle, color: palette.textSecondary },
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 17 }}>arrow_upward</span>
        </IconButton>
      </Box>
    </Paper>
  );
}

SgChatPane.propTypes = {
  mode: PropTypes.string.isRequired,
};
