import AppBar from "@mui/material/AppBar";
import Toolbar from "@mui/material/Toolbar";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import DownloadButton from "@/components/nav/DownloadButton";
import DarkModeToggle from "@/components/nav/DarkModeToggle";
import LanguageSwitcher from "@/components/nav/LanguageSwitcher";
import ShareButton from "@/components/nav/ShareButton";
import PropTypes from "prop-types";

export default function Header({ zoom, mode, setMode, setZoom, visibleTypes, language, setLanguage, globeMode, setGlobeMode, activeFeature }) {
  const isDark = mode === "theme-dark";

  return (
    <AppBar
      position="fixed"
      elevation={3}
      sx={{
        bgcolor: isDark ? "#1e1e1e" : "#ffffff",
        color: isDark ? "#fff" : "#213547",
        zIndex: 1100,
      }}
    >
      <Toolbar variant="dense" sx={{ minHeight: 60, gap: 0.75 }}>
        {/* Independent App Brand (avoids implying Overture Maps Foundation endorsement) */}
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, pl: 0.5, userSelect: "none" }}>
          <Box
            sx={{
              width: 30,
              height: 30,
              borderRadius: 1.75,
              bgcolor: isDark ? "rgba(51, 181, 229, 0.16)" : "rgba(2, 132, 199, 0.12)",
              border: "1px solid",
              borderColor: isDark ? "rgba(51, 181, 229, 0.45)" : "rgba(2, 132, 199, 0.35)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={isDark ? "#33b5e5" : "#0284c7"} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
              <circle cx="12" cy="10" r="2.7" />
            </svg>
          </Box>
          <Box sx={{ display: "flex", alignItems: "baseline", gap: 0.75 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, fontSize: "0.98rem", letterSpacing: -0.2 }}>
              SG Spatial
            </Typography>
            <Typography
              variant="caption"
              sx={{
                fontSize: "0.66rem",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: 0.6,
                px: 0.7,
                py: 0.15,
                borderRadius: 1,
                bgcolor: isDark ? "rgba(51, 181, 229, 0.14)" : "rgba(2, 132, 199, 0.10)",
                color: isDark ? "#7dd3fc" : "#0369a1",
              }}
            >
              Explore
            </Typography>
          </Box>
        </Box>
        <Box sx={{ flexGrow: 1 }} />
        <DownloadButton zoom={zoom} mode={mode} setZoom={setZoom} visibleTypes={visibleTypes} />
        <ShareButton visibleTypes={visibleTypes} activeFeature={activeFeature} />
        <Tooltip title="Toggle globe view">
          <span>
            <IconButton
              onClick={() => setGlobeMode(!globeMode)}
              disabled={zoom >= 6}
              aria-label="Toggle globe view"
              sx={{
                color: globeMode && zoom < 6 ? "primary.contrastText" : "inherit",
                bgcolor: globeMode && zoom < 6 ? "primary.main" : "transparent",
                "&:hover": {
                  bgcolor: globeMode && zoom < 6 ? "primary.dark" : (isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)"),
                },
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 24 }}>globe_asia</span>
            </IconButton>
          </span>
        </Tooltip>
        <DarkModeToggle mode={mode} setMode={setMode} />
        <LanguageSwitcher language={language} setLanguage={setLanguage} zoom={zoom} />
      </Toolbar>
    </AppBar>
  );
}

Header.propTypes = {
  zoom: PropTypes.number.isRequired,
  mode: PropTypes.string.isRequired,
  setMode: PropTypes.func.isRequired,
  setZoom: PropTypes.func.isRequired,
  visibleTypes: PropTypes.array.isRequired,
  language: PropTypes.string.isRequired,
  setLanguage: PropTypes.func.isRequired,
  globeMode: PropTypes.bool.isRequired,
  setGlobeMode: PropTypes.func.isRequired,
  activeFeature: PropTypes.object,
  onGersSelect: PropTypes.func,
};
