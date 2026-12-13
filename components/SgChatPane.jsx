"use client";

import { useState, useEffect, useRef } from "react";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import IconButton from "@mui/material/IconButton";
import InputBase from "@mui/material/InputBase";
import Chip from "@mui/material/Chip";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Tooltip from "@mui/material/Tooltip";
import PropTypes from "prop-types";
import { useMapInstance } from "@/lib/MapContext";
import {
  fetchChatPrompts,
  runSpatialChat,
  renderChatMapAction,
  clearMcpResultsFromMap,
} from "@/lib/sgMcpSearch";

const FALLBACK_PROMPTS = [
  { persona: "Commuter", prompt: "How busy is Orchard MRT & ION Orchard right now vs peak hours?" },
  { persona: "Commuter", prompt: "What's the driest sheltered walk to MRT from 520201 in rain?" },
  { persona: "Commuter", prompt: "Find coffee spots within 500m walk of 19 Balmoral Road" },
  { persona: "Car Rider", prompt: "What are my chances of finding parking near Suntec City right now?" },
  { persona: "Car Rider", prompt: "How fast is parking filling up near ION Orchard (238801)?" },
  { persona: "Business Owner", prompt: "Find top opportunities to open a coffee shop with high HDB residents" },
  { persona: "Business Owner", prompt: "Give me a full business site dossier for 520201 for a coffee shop" },
  { persona: "Business Owner", prompt: "Where is active construction and new business growth in Jurong East?" },
];

const PERSONA_COLORS = {
  Commuter: { bg: "rgba(56, 189, 248, 0.16)", border: "#38bdf8", text: "#7dd3fc" },
  "Car Rider": { bg: "rgba(250, 204, 21, 0.16)", border: "#facc15", text: "#fde047" },
  "Business Owner": { bg: "rgba(16, 185, 129, 0.16)", border: "#10b981", text: "#6ee7b7" },
};

const TONE_COLORS = {
  good: { bg: "rgba(16, 185, 129, 0.18)", text: "#34d399" },
  warn: { bg: "rgba(244, 63, 94, 0.18)", text: "#fb7185" },
  info: { bg: "rgba(56, 189, 248, 0.16)", text: "#7dd3fc" },
};

function renderSimpleMarkdown(text) {
  if (!text) return null;
  return text.split("\n").map((line, idx) => {
    if (!line.trim()) return <Box key={idx} sx={{ height: 6 }} />;
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <Typography
        key={idx}
        variant="body2"
        sx={{
          fontSize: "0.82rem",
          lineHeight: 1.48,
          mb: 0.35,
          pl: line.trim().startsWith("-") ? 1 : 0,
        }}
      >
        {parts.map((part, pIdx) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <strong key={pIdx}>{part.slice(2, -2)}</strong>
          ) : (
            <span key={pIdx}>{part}</span>
          )
        )}
      </Typography>
    );
  });
}

export default function SgChatPane({ mode }) {
  const isDark = mode === "theme-dark";
  const map = useMapInstance();
  const [open, setOpen] = useState(true);
  const [prompts, setPrompts] = useState(FALLBACK_PROMPTS);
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
      .catch(() => {
        // Use fallback prompts if API is momentarily unavailable
      });
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const handleSend = async (rawText) => {
    const text = (rawText ?? input).trim();
    if (!text || loading) return;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", text }]);
    setLoading(true);
    try {
      const res = await runSpatialChat(text);
      setMessages((prev) => [...prev, { role: "assistant", data: res }]);
      if (map && res.map_action) {
        renderChatMapAction(map, res.map_action, { rightPadding: open ? 400 : 90 });
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "error", text: err?.message || "Could not reach Singapore Spatial MCP server (:8080)." },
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
      padding: { top: 80, left: 80, bottom: 80, right: open ? 400 : 80 },
      duration: 650,
    });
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
          top: 76,
          right: 16,
          zIndex: 1050,
          borderRadius: 999,
          textTransform: "none",
          fontWeight: 600,
          px: 2,
          py: 1,
          bgcolor: isDark ? "rgba(15, 23, 42, 0.92)" : "rgba(255, 255, 255, 0.94)",
          color: isDark ? "#f8fafc" : "#0f172a",
          border: "1px solid",
          borderColor: isDark ? "rgba(148,163,184,0.35)" : "rgba(15,23,42,0.16)",
          backdropFilter: "blur(14px)",
          boxShadow: "0 8px 24px rgba(0,0,0,0.28)",
          "&:hover": {
            bgcolor: isDark ? "#1e293b" : "#f8fafc",
          },
        }}
      >
        <span className="material-symbols-outlined" style={{ fontSize: 18, marginRight: 6, color: "#10b981" }}>
          chat_spark
        </span>
        SG Spatial Co-Pilot
      </Button>
    );
  }

  return (
    <Paper
      elevation={8}
      data-testid="sg-chat-pane"
      sx={{
        position: "fixed",
        top: 68,
        right: 12,
        bottom: 12,
        width: { xs: "calc(100vw - 24px)", sm: 370 },
        zIndex: 1050,
        display: "flex",
        flexDirection: "column",
        borderRadius: 3,
        overflow: "hidden",
        bgcolor: isDark ? "rgba(15, 23, 42, 0.88)" : "rgba(255, 255, 255, 0.90)",
        color: isDark ? "#f1f5f9" : "#0f172a",
        backdropFilter: "blur(18px) saturate(1.2)",
        border: "1px solid",
        borderColor: isDark ? "rgba(148, 163, 184, 0.25)" : "rgba(15, 23, 42, 0.12)",
        boxShadow: "0 16px 40px rgba(0, 0, 0, 0.35)",
      }}
    >
      {/* Header */}
      <Box
        sx={{
          px: 2,
          py: 1.25,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "1px solid",
          borderColor: isDark ? "rgba(148,163,184,0.18)" : "rgba(15,23,42,0.08)",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Box
            sx={{
              width: 9,
              height: 9,
              borderRadius: "50%",
              bgcolor: "#10b981",
              boxShadow: "0 0 8px #10b981",
            }}
          />
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, lineHeight: 1.15 }}>
              SG Spatial Co-Pilot
            </Typography>
            <Typography variant="caption" sx={{ opacity: 0.72, fontSize: "0.7rem" }}>
              Live LTA · Overture · ACRA · HDB · Sentinel-2
            </Typography>
          </Box>
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.25 }}>
          {messages.length > 0 && (
            <Tooltip title="New chat & clear map">
              <IconButton size="small" onClick={handleClear} sx={{ color: "inherit", opacity: 0.8 }}>
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>restart_alt</span>
              </IconButton>
            </Tooltip>
          )}
          <Tooltip title="Minimize chat (full map)">
            <IconButton size="small" onClick={() => setOpen(false)} sx={{ color: "inherit", opacity: 0.8 }}>
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>chevron_right</span>
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {/* Scrollable Body */}
      <Box ref={scrollRef} sx={{ flex: 1, overflowY: "auto", px: 1.75, py: 1.5, display: "flex", flexDirection: "column", gap: 1.25 }}>
        {messages.length === 0 ? (
          <Box>
            <Typography variant="body2" sx={{ fontSize: "0.82rem", opacity: 0.86, mb: 1.25 }}>
              Ask anything about <strong>Singapore transit busyness</strong>,{" "}
              <strong>live parking chances</strong>, <strong>rain-sheltered walks</strong>, or{" "}
              <strong>business site opportunities</strong>. Click a prompt to see it live on the map:
            </Typography>

            {/* Persona Filter Pills */}
            <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap", mb: 1.25 }}>
              {["All", "Commuter", "Car Rider", "Business Owner"].map((p) => (
                <Chip
                  key={p}
                  label={p}
                  size="small"
                  onClick={() => setActivePersona(p)}
                  sx={{
                    fontSize: "0.72rem",
                    height: 24,
                    fontWeight: activePersona === p ? 700 : 500,
                    bgcolor:
                      activePersona === p
                        ? "#10b981"
                        : isDark
                        ? "rgba(255,255,255,0.08)"
                        : "rgba(15,23,42,0.06)",
                    color: activePersona === p ? "#022c22" : "inherit",
                  }}
                />
              ))}
            </Box>

            {/* Example Prompt Cards */}
            <Box sx={{ display: "flex", flexDirection: "column", gap: 0.85 }}>
              {visiblePrompts.map((item, idx) => {
                const pStyle = PERSONA_COLORS[item.persona] || PERSONA_COLORS.Commuter;
                return (
                  <Box
                    key={idx}
                    onClick={() => handleSend(item.prompt)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && handleSend(item.prompt)}
                    sx={{
                      p: 1.1,
                      borderRadius: 2,
                      cursor: "pointer",
                      border: "1px solid",
                      borderColor: isDark ? "rgba(148,163,184,0.2)" : "rgba(15,23,42,0.1)",
                      bgcolor: isDark ? "rgba(30,41,59,0.55)" : "rgba(248,250,252,0.85)",
                      transition: "all 0.15s ease",
                      "&:hover": {
                        borderColor: pStyle.border,
                        bgcolor: isDark ? "rgba(30,41,59,0.9)" : "#ffffff",
                        transform: "translateY(-1px)",
                      },
                    }}
                  >
                    <Typography
                      variant="caption"
                      sx={{
                        display: "inline-block",
                        fontSize: "0.66rem",
                        fontWeight: 700,
                        textTransform: "uppercase",
                        letterSpacing: 0.4,
                        px: 0.75,
                        py: 0.15,
                        mb: 0.45,
                        borderRadius: 1,
                        bgcolor: pStyle.bg,
                        color: isDark ? pStyle.text : "#0f172a",
                      }}
                    >
                      {item.persona}
                    </Typography>
                    <Typography variant="body2" sx={{ fontSize: "0.8rem", fontWeight: 500, lineHeight: 1.35 }}>
                      {item.prompt}
                    </Typography>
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
                    px: 1.5,
                    py: 0.9,
                    borderRadius: "14px 14px 4px 14px",
                    bgcolor: "#0ea5e9",
                    color: "#ffffff",
                    fontSize: "0.82rem",
                    fontWeight: 500,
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
                    p: 1.1,
                    borderRadius: 2,
                    bgcolor: "rgba(244,63,94,0.16)",
                    color: "#fb7185",
                    fontSize: "0.78rem",
                  }}
                >
                  {m.text}
                </Box>
              );
            }
            const d = m.data;
            return (
              <Box
                key={idx}
                sx={{
                  alignSelf: "flex-start",
                  width: "100%",
                  p: 1.25,
                  borderRadius: "4px 14px 14px 14px",
                  bgcolor: isDark ? "rgba(30,41,59,0.75)" : "rgba(241,245,249,0.92)",
                  border: "1px solid",
                  borderColor: isDark ? "rgba(148,163,184,0.18)" : "rgba(15,23,42,0.08)",
                }}
              >
                {/* MCP Provenance Header */}
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 0.75 }}>
                  <Typography
                    variant="caption"
                    sx={{ fontSize: "0.66rem", fontWeight: 700, color: "#10b981", letterSpacing: 0.3 }}
                  >
                    MCP · {d.mcp_tool}
                  </Typography>
                  <Typography variant="caption" sx={{ fontSize: "0.66rem", opacity: 0.65 }}>
                    {d.latency_ms}ms
                  </Typography>
                </Box>

                {/* KPI Metric Pills */}
                {d.metrics?.length > 0 && (
                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.6, mb: 1 }}>
                    {d.metrics.map((met, mIdx) => {
                      const tone = TONE_COLORS[met.tone] || TONE_COLORS.info;
                      return (
                        <Box
                          key={mIdx}
                          sx={{
                            px: 0.85,
                            py: 0.4,
                            borderRadius: 1.5,
                            bgcolor: tone.bg,
                          }}
                        >
                          <Typography variant="caption" sx={{ display: "block", fontSize: "0.62rem", opacity: 0.78, lineHeight: 1.1 }}>
                            {met.label}
                          </Typography>
                          <Typography
                            variant="caption"
                            sx={{ fontWeight: 700, fontSize: "0.74rem", color: isDark ? tone.text : "#0f172a" }}
                          >
                            {met.value}
                          </Typography>
                        </Box>
                      );
                    })}
                  </Box>
                )}

                {/* Answer Text */}
                {renderSimpleMarkdown(d.reply)}

                {/* Clickable Map Cards */}
                {d.cards?.length > 0 && (
                  <Box sx={{ mt: 1, display: "flex", flexDirection: "column", gap: 0.6 }}>
                    {d.cards.map((c, cIdx) => (
                      <Box
                        key={cIdx}
                        onClick={() => handleFlyTo(c.lat, c.lon)}
                        sx={{
                          p: 0.85,
                          borderRadius: 1.5,
                          cursor: "pointer",
                          bgcolor: isDark ? "rgba(15,23,42,0.6)" : "rgba(255,255,255,0.85)",
                          border: "1px solid",
                          borderColor: isDark ? "rgba(148,163,184,0.16)" : "rgba(15,23,42,0.08)",
                          "&:hover": { borderColor: "#38bdf8" },
                        }}
                      >
                        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1 }}>
                          <Typography variant="caption" sx={{ fontWeight: 700, fontSize: "0.75rem" }}>
                            {c.title}
                          </Typography>
                          <Typography
                            variant="caption"
                            sx={{ fontSize: "0.68rem", fontWeight: 700, color: "#38bdf8", whiteSpace: "nowrap" }}
                          >
                            {c.badge}
                          </Typography>
                        </Box>
                        <Typography variant="caption" sx={{ display: "block", fontSize: "0.7rem", opacity: 0.78 }}>
                          {c.subtitle}
                        </Typography>
                      </Box>
                    ))}
                  </Box>
                )}

                {/* Follow-up Suggestion Chips */}
                {d.follow_ups?.length > 0 && (
                  <Box sx={{ mt: 1, display: "flex", flexDirection: "column", gap: 0.45 }}>
                    {d.follow_ups.map((fu, fIdx) => (
                      <Button
                        key={fIdx}
                        size="small"
                        onClick={() => handleSend(fu)}
                        sx={{
                          justifyContent: "flex-start",
                          textAlign: "left",
                          textTransform: "none",
                          fontSize: "0.72rem",
                          py: 0.35,
                          px: 0.85,
                          borderRadius: 1.5,
                          color: isDark ? "#7dd3fc" : "#0369a1",
                          bgcolor: isDark ? "rgba(56,189,248,0.08)" : "rgba(14,165,233,0.08)",
                          "&:hover": { bgcolor: "rgba(56,189,248,0.18)" },
                        }}
                      >
                        ↳ {fu}
                      </Button>
                    ))}
                  </Box>
                )}
              </Box>
            );
          })
        )}

        {loading && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, px: 1 }}>
            <CircularProgress size={14} sx={{ color: "#10b981" }} />
            <Typography variant="caption" sx={{ opacity: 0.75 }}>
              Querying PostGIS & live LTA sensors...
            </Typography>
          </Box>
        )}
      </Box>

      {/* Bottom Input */}
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        sx={{
          p: 1.25,
          borderTop: "1px solid",
          borderColor: isDark ? "rgba(148,163,184,0.18)" : "rgba(15,23,42,0.08)",
          display: "flex",
          alignItems: "center",
          gap: 0.75,
        }}
      >
        <InputBase
          fullWidth
          placeholder="Ask about parking, MRT crowd, shelter, or sites..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          sx={{
            fontSize: "0.82rem",
            px: 1.25,
            py: 0.65,
            borderRadius: 2,
            color: "inherit",
            bgcolor: isDark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.06)",
          }}
        />
        <IconButton
          type="submit"
          size="small"
          disabled={loading || !input.trim()}
          aria-label="Send message"
          sx={{
            bgcolor: "#10b981",
            color: "#022c22",
            "&:hover": { bgcolor: "#34d399" },
            "&.Mui-disabled": { bgcolor: "rgba(148,163,184,0.2)", color: "rgba(148,163,184,0.5)" },
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 18 }}>arrow_upward</span>
        </IconButton>
      </Box>
    </Paper>
  );
}

SgChatPane.propTypes = {
  mode: PropTypes.string.isRequired,
};
