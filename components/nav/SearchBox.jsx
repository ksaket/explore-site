"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Box from "@mui/material/Box";
import InputBase from "@mui/material/InputBase";
import Paper from "@mui/material/Paper";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import ClickAwayListener from "@mui/material/ClickAwayListener";
import { useMapInstance } from "@/lib/MapContext";
import {
  isMcpSpatialQuery,
  runSgMcpQuery,
  renderMcpResultsOnMap,
  clearMcpResultsFromMap,
} from "@/lib/sgMcpSearch";
import PropTypes from "prop-types";

const GEOCODER_BASE = "https://geocoder.bradr.dev";

const TYPE_LABELS = {
  locality: "City",
  localadmin: "Local Admin",
  county: "County",
  region: "Region",
  country: "Country",
  neighbourhood: "Neighborhood",
};

const SEARCH_MODES = [
  { value: "locality", label: "Locality" },
  { value: "country", label: "Country" },
  { value: "gers", label: "GERS" },
  { value: "sg-mcp", label: "SG MCP" },
];

const PLACEHOLDER = {
  locality: "Search places or SG MCP (e.g. 19 balmoral road, coffee, 500m)…",
  country: "Search countries…",
  gers: "Enter GERS ID…",
  "sg-mcp": "SG MCP: 19 balmoral road, coffee, 500m | footfall ...",
};

// GERS IDs are UUIDs. Matched loosely (no version/variant nibble check) so
// every flavour of ID in the data is recognized.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function SearchBox({ mode, onGersSelect }) {
  const isDark = mode === "theme-dark";
  const map = useMapInstance();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [mcpBanner, setMcpBanner] = useState(null);
  const [mcpError, setMcpError] = useState(null);
  const [searchMode, setSearchMode] = useState("locality");
  const [menuAnchor, setMenuAnchor] = useState(null);
  const menuOpen = Boolean(menuAnchor);
  const debounceRef = useRef(null);
  const abortRef = useRef(null);
  // Mode the user had chosen before a pasted UUID switched them to GERS, so
  // editing the ID back into ordinary text restores it.
  const modeBeforeAutoRef = useRef(null);

  const currentLabel = SEARCH_MODES.find((m) => m.value === searchMode)?.label;
  const buttonLabel = searchMode === "locality" ? "Search / MCP" : currentLabel;

  // Move the map to a result. Split out of handleSelect so an exact GERS ID
  // lookup can navigate without going through the dropdown.
  const navigateTo = useCallback((result, sMode) => {
    if (!map) return;

    if (sMode === "gers" && result.bbox && result.bbox.length === 4) {
      const bboxWidth = Math.abs(result.bbox[2] - result.bbox[0]);
      const bboxHeight = Math.abs(result.bbox[3] - result.bbox[1]);
      const center = [
        (result.bbox[0] + result.bbox[2]) / 2,
        (result.bbox[1] + result.bbox[3]) / 2,
      ];
      if (bboxWidth > 0.001 && bboxHeight > 0.001) {
        map.fitBounds(
          [[result.bbox[0], result.bbox[1]], [result.bbox[2], result.bbox[3]]],
          { padding: 60, maxZoom: 14.5, animate: false }
        );
      } else {
        map.jumpTo({ center, zoom: 16 });
      }
      if (onGersSelect) {
        onGersSelect({ gersId: result.gers_id, center });
      }
    } else if (sMode === "country" && result.lat != null && result.lon != null) {
      map.jumpTo({ center: [result.lon, result.lat], zoom: 4 });
    } else if (result.bbox && result.bbox.length === 4 &&
      Math.abs(result.bbox[2] - result.bbox[0]) > 0.001 &&
      Math.abs(result.bbox[3] - result.bbox[1]) > 0.001) {
      map.fitBounds(
        [[result.bbox[0], result.bbox[1]], [result.bbox[2], result.bbox[3]]],
        { padding: 60, maxZoom: 14.5, animate: false }
      );
    } else if (result.lat != null && result.lon != null) {
      map.jumpTo({ center: [result.lon, result.lat], zoom: 14.5 });
    }
  }, [map, onGersSelect]);

  const search = useCallback(async (q, sMode) => {
    if (abortRef.current) abortRef.current.abort();
    if (!q || q.length < 2) {
      setResults([]);
      setOpen(false);
      setNotFound(false);
      setMcpBanner(null);
      setMcpError(null);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const useMcp = sMode === "sg-mcp" || (sMode === "locality" && isMcpSpatialQuery(q));
      if (useMcp) {
        setMcpError(null);
        const mcpRes = await runSgMcpQuery(q, controller.signal);
        setMcpBanner(mcpRes.summaryBanner);
        setResults(mcpRes.items);
        setNotFound(mcpRes.items.length === 0);
        setOpen(true);
        renderMcpResultsOnMap(map, mcpRes.origin, mcpRes.items);
        return;
      }

      setMcpBanner(null);
      setMcpError(null);

      if (sMode === "gers") {
        const res = await fetch(
          `${GEOCODER_BASE}/id/${encodeURIComponent(q.trim())}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          setResults([]);
          setNotFound(true);
          setOpen(true);
          return;
        }
        const data = await res.json();
        if (data.bbox) {
          // An ID lookup has exactly one answer — go there instead of making
          // the user pick it out of a one-row dropdown.
          setResults([]);
          setNotFound(false);
          setOpen(false);
          navigateTo(
            {
              gers_id: data.id,
              bbox: [data.bbox.xmin, data.bbox.ymin, data.bbox.xmax, data.bbox.ymax],
            },
            "gers"
          );
        } else {
          setResults([]);
          setNotFound(true);
          setOpen(true);
        }
      } else {
        const res = await fetch(
          `${GEOCODER_BASE}/search?q=${encodeURIComponent(q)}&limit=6&autocomplete=true`,
          { signal: controller.signal }
        );
        const data = await res.json();
        let items = data.results || [];
        if (sMode === "country") {
          items = items.filter((r) => r.type === "country");
        }
        setResults(items);
        setNotFound(items.length === 0);
        setOpen(items.length > 0 || items.length === 0);
      }
    } catch (err) {
      if (err.name !== "AbortError") {
        if (sMode === "sg-mcp" || isMcpSpatialQuery(q)) {
          setMcpBanner("SG MCP");
          setMcpError(err.message || "Could not reach local SG MCP bridge (:8080)");
          setResults([]);
          setNotFound(false);
          setOpen(true);
        } else {
          console.error("Geocoder search failed:", err);
        }
      }
    }
  }, [navigateTo, map]);

  const handleInput = (e) => {
    const val = e.target.value;
    setQuery(val);

    // A UUID is unmistakably a GERS ID — switch modes for the user instead of
    // making them pick "GERS" from the menu first.
    let nextMode = searchMode;
    if (UUID_RE.test(val.trim())) {
      if (searchMode !== "gers") {
        modeBeforeAutoRef.current = searchMode;
        nextMode = "gers";
      }
    } else if (modeBeforeAutoRef.current) {
      nextMode = modeBeforeAutoRef.current;
      modeBeforeAutoRef.current = null;
    }
    if (nextMode !== searchMode) {
      setSearchMode(nextMode);
      setResults([]);
      setNotFound(false);
      setOpen(false);
    }

    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => search(val, nextMode), nextMode === "gers" ? 500 : 200);
  };

  const handleModeChange = (newMode) => {
    // An explicit choice wins — don't undo it on the next keystroke.
    modeBeforeAutoRef.current = null;
    setSearchMode(newMode);
    setMenuAnchor(null);
    setResults([]);
    setOpen(false);
    setNotFound(false);
    if (query.length >= 2) {
      clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => search(query, newMode), 200);
    }
  };

  const handleSelect = (result) => {
    setQuery(result.name);
    setOpen(false);
    setResults([]);
    setNotFound(false);
    if (result.isMcp && result.lat != null && result.lon != null && map) {
      map.flyTo({ center: [result.lon, result.lat], zoom: 16.5, duration: 700 });
      return;
    }
    navigateTo(result, searchMode);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "Enter" && query.trim().length >= 2) {
      e.preventDefault();
      clearTimeout(debounceRef.current);
      search(query, searchMode);
    }
  };

  useEffect(() => {
    return () => {
      clearTimeout(debounceRef.current);
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  return (
    <ClickAwayListener onClickAway={() => setOpen(false)}>
      <Box sx={{ position: "relative", ml: 1.5, display: "flex", alignItems: "center", gap: 0.75, flexShrink: 1, minWidth: 0 }}>
        <Button
          onClick={(e) => setMenuAnchor(e.currentTarget)}
          aria-controls={menuOpen ? "search-type-menu" : undefined}
          aria-haspopup="true"
          aria-expanded={menuOpen ? "true" : undefined}
          size="small"
          sx={{
            color: "inherit",
            fontSize: "0.8rem",
            textTransform: "none",
            padding: "4px 10px",
            minWidth: "auto",
            whiteSpace: "nowrap",
          }}
        >
          {buttonLabel}
          <span style={{
            display: "inline-block",
            width: 0,
            height: 0,
            marginLeft: 6,
            verticalAlign: "middle",
            borderTop: "4px solid",
            borderRight: "4px solid transparent",
            borderLeft: "4px solid transparent",
          }} />
        </Button>
        <Menu
          id="search-type-menu"
          anchorEl={menuAnchor}
          open={menuOpen}
          onClose={() => setMenuAnchor(null)}
          slotProps={{ list: { dense: true } }}
        >
          {SEARCH_MODES.map((m) => (
            <MenuItem
              key={m.value}
              selected={m.value === searchMode}
              disabled={m.disabled}
              onClick={() => handleModeChange(m.value)}
            >
              {m.label}
            </MenuItem>
          ))}
        </Menu>

        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            bgcolor: isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
            borderRadius: 1,
            px: 1.5,
            py: 0.25,
          }}
        >
          <span
            className="material-symbols-outlined"
            style={{ fontSize: 18, color: isDark ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.6)", marginRight: 6 }}
          >
            find_replace
          </span>
          <InputBase
            placeholder={PLACEHOLDER[searchMode]}
            value={query}
            onChange={handleInput}
            onFocus={() => results.length > 0 && setOpen(true)}
            onKeyDown={handleKeyDown}
            sx={{
              fontSize: 14,
              color: "inherit",
              "& .MuiInputBase-input": {
                padding: "4px 0",
                width: { xs: 150, sm: 210, md: 270 },
              },
            }}
          />
        </Box>

        {open && (results.length > 0 || notFound || mcpError || mcpBanner) && (
          <Paper
            elevation={6}
            sx={{
              position: "absolute",
              top: "100%",
              left: 0,
              width: { xs: 300, sm: 390 },
              mt: 0.5,
              zIndex: 1300,
              maxHeight: 380,
              overflow: "auto",
              bgcolor: isDark ? "#1e293b" : "#fff",
            }}
          >
            {mcpBanner && (
              <Box
                sx={{
                  px: 1.5,
                  py: 0.75,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 1,
                  bgcolor: isDark ? "rgba(16, 185, 129, 0.16)" : "rgba(16, 185, 129, 0.12)",
                  borderBottom: isDark
                    ? "1px solid rgba(148,163,184,0.22)"
                    : "1px solid rgba(15,23,42,0.1)",
                }}
              >
                <Typography
                  variant="caption"
                  sx={{
                    color: isDark ? "#34d399" : "#047857",
                    fontWeight: 700,
                    fontSize: 11,
                  }}
                >
                  {mcpBanner}
                </Typography>
                <Button
                  size="small"
                  onClick={() => {
                    clearMcpResultsFromMap(map);
                    setOpen(false);
                  }}
                  sx={{
                    minWidth: "auto",
                    p: "1px 6px",
                    fontSize: 10,
                    textTransform: "none",
                    color: isDark ? "#cbd5e1" : "#334155",
                  }}
                >
                  Clear pins
                </Button>
              </Box>
            )}
            {mcpError ? (
              <Typography
                variant="body2"
                sx={{
                  px: 2,
                  py: 1.5,
                  color: "#f87171",
                  fontSize: 12,
                }}
              >
                {mcpError}
              </Typography>
            ) : notFound && results.length === 0 ? (
              <Typography
                variant="body2"
                sx={{
                  px: 2,
                  py: 1.5,
                  color: isDark ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.5)",
                  fontStyle: "italic",
                }}
              >
                No results found
              </Typography>
            ) : (
              <List dense disablePadding>
              {results.map((r, i) => (
                <ListItemButton
                  key={r.gers_id || i}
                  onClick={() => handleSelect(r)}
                  sx={{
                    "&:hover": {
                      bgcolor: isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.04)",
                    },
                  }}
                >
                  <ListItemText
                    primary={r.name}
                    secondary={
                      <Typography
                        variant="caption"
                        sx={{ color: isDark ? "rgba(226,232,240,0.72)" : "rgba(0,0,0,0.6)" }}
                      >
                        {r.isMcp
                          ? r.subtitle
                          : `${TYPE_LABELS[r.type] || r.type}${r.region ? `, ${r.region}` : ""}${r.country ? ` · ${r.country}` : ""}`}
                      </Typography>
                    }
                    primaryTypographyProps={{
                      fontSize: 13.5,
                      fontWeight: r.isMcp ? 600 : 400,
                      color: isDark ? "#fff" : "#000",
                    }}
                  />
                </ListItemButton>
              ))}
              </List>
            )}
          </Paper>
        )}
      </Box>
    </ClickAwayListener>
  );
}

SearchBox.propTypes = {
  mode: PropTypes.string.isRequired,
  onGersSelect: PropTypes.func,
};
