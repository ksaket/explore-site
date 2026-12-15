import PropTypes from "prop-types";
import { Drawer, Tabs, Tab, Box, IconButton } from "@mui/material";
import LayersIcon from "@mui/icons-material/Layers";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import LayerTree from "@/components/LayerTree";
import InspectorPanel from "@/components/inspector_panel/InspectorPanel";

const DRAWER_WIDTH = 340;

export default function SidePanel({
  mode,
  drawerOpen,
  setDrawerOpen,
  activeTab,
  setActiveTab,
  visibleTypes,
  setVisibleTypes,
  defaultVisibleTypes,
  inspectVisibleTypes,
  setInspectVisibleTypes,
  defaultInspectVisibleTypes,
  zoom,
  features,
  setFeatures,
  activeFeature,
  setActiveFeature,
}) {
  const isDark = mode === "theme-dark";

  return (
    <>
      {/* Discreet, low-prominence basemap layer toggle — tucked away from accidental taps */}
      {!drawerOpen && (
        <IconButton
          aria-label="Open basemap layers"
          title="Overture basemap layers"
          onClick={() => setDrawerOpen(true)}
          sx={{
            position: "fixed",
            left: { xs: "auto", md: 142 },
            right: { xs: 6, md: "auto" },
            top: { xs: 196, md: "auto" },
            bottom: { xs: "auto", md: 10 },
            zIndex: 14,
            bgcolor: isDark ? "rgba(32, 32, 36, 0.72)" : "rgba(255, 255, 255, 0.76)",
            color: isDark ? "rgba(245, 245, 247, 0.65)" : "rgba(29, 29, 31, 0.55)",
            border: isDark
              ? "0.5px solid rgba(255, 255, 255, 0.14)"
              : "0.5px solid rgba(60, 60, 67, 0.14)",
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
            boxShadow: "none",
            opacity: 0.72,
            "&:hover": {
              opacity: 1,
              bgcolor: isDark ? "rgba(44, 44, 48, 0.92)" : "rgba(255, 255, 255, 0.95)",
              color: isDark ? "#F5F5F7" : "#1D1D1F",
            },
            width: 28,
            height: 28,
          }}
        >
          <LayersIcon sx={{ fontSize: 15 }} />
        </IconButton>
      )}

      <Drawer
        variant="persistent"
        anchor="left"
        open={drawerOpen}
        sx={{
          zIndex: 1060,
          "& .MuiDrawer-paper": {
            width: { xs: "min(320px, 88vw)", sm: DRAWER_WIDTH },
            top: "50px !important",
            height: "calc(100dvh - 50px)",
            zIndex: 1060,
            bgcolor: isDark ? "#121212" : "#fff",
            color: isDark ? "#fff" : "#000",
            borderRight: isDark
              ? "1px solid rgba(255,255,255,0.12)"
              : "1px solid rgba(0,0,0,0.12)",
          },
        }}
      >
        {/* Header with close button */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            px: 1,
            minHeight: 40,
          }}
        >
          <IconButton
            aria-label="Close layers panel"
            onClick={() => setDrawerOpen(false)}
            sx={{ color: isDark ? "white" : "#333" }}
          >
            <ChevronLeftIcon />
          </IconButton>
        </Box>

        {/* Tabs — Explore-only (Inspect view disabled) */}
        <Tabs
          value={activeTab === "inspect" ? "layers" : activeTab}
          onChange={(_, v) => setActiveTab(v)}
          variant="fullWidth"
          sx={{
            minHeight: 36,
            borderBottom: 1,
            borderColor: "divider",
            "& .MuiTabs-indicator": {
              backgroundColor: isDark ? "#fff" : "#000",
            },
            "& .MuiTab-root": {
              minHeight: 36,
              textTransform: "none",
              fontFamily: "Montserrat, sans-serif",
              fontSize: 13,
              fontWeight: 500,
              color: isDark ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.6)",
              "&.Mui-selected": {
                color: isDark ? "#fff" : "#000",
              },
            },
          }}
        >
          <Tab label="Explore" value="layers" />
          <Tab label="Features" value="features" />
        </Tabs>

        {/* Tab content */}
        <Box sx={{ overflow: "auto", flex: 1 }}>
          {(activeTab === "layers" || activeTab === "inspect") && (
            <LayerTree
              visibleTypes={visibleTypes}
              setVisibleTypes={setVisibleTypes}
              defaultVisibleTypes={defaultVisibleTypes}
              zoom={zoom}
            />
          )}
          {activeTab === "features" && (
            <Box sx={{ p: 1 }}>
              {features.length > 0 ? (
                <InspectorPanel
                  mode={mode}
                  activeFeature={activeFeature}
                  setActiveFeature={setActiveFeature}
                  features={features}
                  setFeatures={setFeatures}
                />
              ) : (
                <Box
                  sx={{
                    p: 2,
                    textAlign: "center",
                    color: isDark
                      ? "rgba(255,255,255,0.5)"
                      : "rgba(0,0,0,0.4)",
                    fontFamily: "Montserrat, sans-serif",
                    fontSize: 13,
                  }}
                >
                  Click a feature on the map to inspect it.
                </Box>
              )}
            </Box>
          )}
        </Box>
      </Drawer>
    </>
  );
}

SidePanel.propTypes = {
  mode: PropTypes.string.isRequired,
  drawerOpen: PropTypes.bool.isRequired,
  setDrawerOpen: PropTypes.func.isRequired,
  activeTab: PropTypes.string.isRequired,
  setActiveTab: PropTypes.func.isRequired,
  visibleTypes: PropTypes.array.isRequired,
  setVisibleTypes: PropTypes.func.isRequired,
  defaultVisibleTypes: PropTypes.array,
  inspectVisibleTypes: PropTypes.array.isRequired,
  setInspectVisibleTypes: PropTypes.func.isRequired,
  defaultInspectVisibleTypes: PropTypes.array,
  zoom: PropTypes.number.isRequired,
  features: PropTypes.array.isRequired,
  setFeatures: PropTypes.func.isRequired,
  activeFeature: PropTypes.object,
  setActiveFeature: PropTypes.func.isRequired,
};
