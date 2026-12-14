import AppBar from "@mui/material/AppBar";
import Toolbar from "@mui/material/Toolbar";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import PropTypes from "prop-types";

const APPLE_FONT =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, sans-serif';

export default function Header({ mode }) {
  const isDark = mode === "theme-dark";

  return (
    <AppBar
      position="fixed"
      elevation={0}
      sx={{
        bgcolor: isDark ? "rgba(28, 28, 30, 0.78)" : "rgba(255, 255, 255, 0.80)",
        color: isDark ? "#F5F5F7" : "#1D1D1F",
        backdropFilter: "blur(24px) saturate(180%)",
        WebkitBackdropFilter: "blur(24px) saturate(180%)",
        borderBottom: "0.5px solid",
        borderColor: isDark ? "rgba(255, 255, 255, 0.12)" : "rgba(60, 60, 67, 0.12)",
        fontFamily: APPLE_FONT,
        "& *": { fontFamily: APPLE_FONT },
        zIndex: 1100,
      }}
    >
      <Toolbar variant="dense" sx={{ minHeight: 50, gap: 0.5 }}>
        {/* Independent App Brand */}
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.9, pl: 0.5, userSelect: "none" }}>
          <Box
            sx={{
              width: 26,
              height: 26,
              borderRadius: "50%",
              bgcolor: isDark ? "#0A84FF" : "#007AFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
              <circle cx="12" cy="10" r="2.7" />
            </svg>
          </Box>
          <Box sx={{ display: "flex", alignItems: "baseline", gap: 0.65 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 600, fontSize: "0.94rem", letterSpacing: "-0.02em" }}>
              SG Spatial
            </Typography>
            <Typography
              variant="caption"
              sx={{
                fontSize: "0.64rem",
                fontWeight: 500,
                color: isDark ? "#98989D" : "#8E8E93",
                letterSpacing: "0.02em",
              }}
            >
              Singapore
            </Typography>
          </Box>
        </Box>
      </Toolbar>
    </AppBar>
  );
}

Header.propTypes = {
  mode: PropTypes.string.isRequired,
};
