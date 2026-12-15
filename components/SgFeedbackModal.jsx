"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Dialog from "@mui/material/Dialog";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import CircularProgress from "@mui/material/CircularProgress";
import PropTypes from "prop-types";
import { submitUserFeedback } from "@/lib/sgMcpSearch";

const CATEGORIES = [
  { id: "wrong_answer", label: "Wrong Answer" },
  { id: "bug", label: "Bug" },
  { id: "ui", label: "UI / Map" },
  { id: "feature", label: "Idea" },
  { id: "general", label: "General" },
];

const MAX_DIM = 1600;
const TARGET_JPEG_QUALITY = 0.84;

function dataUrlByteSize(dataUrl) {
  if (!dataUrl || typeof dataUrl !== "string") return 0;
  const idx = dataUrl.indexOf(",");
  if (idx < 0) return 0;
  return Math.floor(((dataUrl.length - idx - 1) * 3) / 4);
}

function formatKb(bytes) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Resize and compress any user-uploaded or pasted image Blob/File to a clean JPEG/PNG data URL
 * well under the 3 MB API limit (critical for iPhone/Android high-DPI screenshots).
 */
function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const rawUrl = String(reader.result || "");
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported or corrupted image file."));
      img.onload = () => {
        try {
          const scale = Math.min(1, MAX_DIM / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || 800) * scale));
          const h = Math.max(1, Math.round((img.height || 600) * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const outUrl = canvas.toDataURL("image/jpeg", TARGET_JPEG_QUALITY);
          resolve({
            dataUrl: outUrl,
            filename: (file.name || "screenshot.jpg").replace(/\.[^.]+$/, "") + ".jpg",
            bytes: dataUrlByteSize(outUrl),
          });
        } catch (err) {
          reject(err);
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Capture the live MapLibre WebGL canvas on demand (without needing preserveDrawingBuffer)
 * and overlay a clean footer ribbon containing the latest SG Co-Pilot prompt & reply.
 */
function captureMapAndContextScreenshot(map, { lastPrompt, lastReply, isDark }) {
  return new Promise((resolve, reject) => {
    const buildComposite = (mapCanvas) => {
      try {
        const srcW = mapCanvas?.width || Math.min(window.innerWidth || 1200, MAX_DIM);
        const srcH = mapCanvas?.height || Math.min(window.innerHeight || 720, 900);
        const scale = Math.min(1, MAX_DIM / Math.max(srcW, srcH));
        const w = Math.max(360, Math.round(srcW * scale));
        const h = Math.max(240, Math.round(srcH * scale));
        const footerH = lastPrompt || lastReply ? 84 : 36;

        const out = document.createElement("canvas");
        out.width = w;
        out.height = h + footerH;
        const ctx = out.getContext("2d");

        ctx.fillStyle = isDark ? "#1c1c1e" : "#f2f2f7";
        ctx.fillRect(0, 0, out.width, out.height);

        if (mapCanvas && mapCanvas.width > 0 && mapCanvas.height > 0) {
          ctx.drawImage(mapCanvas, 0, 0, w, h);
        }

        // Crisp metadata footer bar so bug screenshots immediately show what was asked
        ctx.fillStyle = isDark ? "rgba(28, 28, 30, 0.96)" : "rgba(255, 255, 255, 0.96)";
        ctx.fillRect(0, h, w, footerH);
        ctx.fillStyle = isDark ? "rgba(255,255,255,0.12)" : "rgba(60,60,67,0.14)";
        ctx.fillRect(0, h, w, 1);

        ctx.fillStyle = isDark ? "#f5f5f7" : "#1d1d1f";
        ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif';
        const headerLine = `SG Spatial Co-Pilot · ${window.innerWidth}x${window.innerHeight} · ${new Date().toISOString().slice(0, 19).replace("T", " ")} UTC`;
        ctx.fillText(headerLine.slice(0, 110), 14, h + 22);

        if (lastPrompt) {
          ctx.fillStyle = "#007aff";
          ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif';
          ctx.fillText(`Prompt: ${lastPrompt}`.slice(0, 118), 14, h + 44);
        }
        if (lastReply) {
          ctx.fillStyle = isDark ? "#aeaeb2" : "#6e6e73";
          ctx.font = '400 12px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif';
          const cleanReply = String(lastReply).replace(/\*\*/g, "").replace(/\s+/g, " ");
          ctx.fillText(`Reply: ${cleanReply}`.slice(0, 122), 14, h + 65);
        }

        const dataUrl = out.toDataURL("image/jpeg", TARGET_JPEG_QUALITY);
        resolve({
          dataUrl,
          filename: `sg-page-${Date.now()}.jpg`,
          bytes: dataUrlByteSize(dataUrl),
        });
      } catch (err) {
        reject(err);
      }
    };

    if (map && typeof map.getCanvas === "function" && typeof map.once === "function") {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          buildComposite(map.getCanvas());
        }
      }, 600);
      map.once("render", () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          buildComposite(map.getCanvas());
        }
      });
      if (typeof map.triggerRepaint === "function") {
        map.triggerRepaint();
      }
    } else {
      buildComposite(null);
    }
  });
}

export default function SgFeedbackModal({
  open,
  onClose,
  isDark = false,
  isMobile = false,
  map = null,
  lastPrompt = "",
  lastReply = "",
  lastMcpTool = "",
  sessionId = "",
}) {
  const [category, setCategory] = useState("wrong_answer");
  const [text, setText] = useState("");
  const [screenshot, setScreenshot] = useState(null); // { dataUrl, filename, bytes }
  const [capturing, setCapturing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [savedResult, setSavedResult] = useState(null);
  const fileInputRef = useRef(null);

  const resetAndClose = useCallback(() => {
    setError("");
    setSavedResult(null);
    onClose();
  }, [onClose]);

  const handleCapturePage = useCallback(async () => {
    setError("");
    setCapturing(true);
    try {
      const shot = await captureMapAndContextScreenshot(map, {
        lastPrompt,
        lastReply,
        isDark,
      });
      setScreenshot(shot);
    } catch (err) {
      setError(err?.message || "Could not capture page screenshot. You can upload one instead.");
    } finally {
      setCapturing(false);
    }
  }, [map, lastPrompt, lastReply, isDark]);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    try {
      const compressed = await compressImageFile(file);
      setScreenshot(compressed);
    } catch (err) {
      setError(err?.message || "Could not attach image.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Support Cmd+V / Ctrl+V image paste directly while feedback modal is open
  useEffect(() => {
    if (!open) return undefined;
    const onPaste = async (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type && item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            setError("");
            try {
              const compressed = await compressImageFile(blob);
              setScreenshot(compressed);
            } catch (err) {
              setError(err?.message || "Could not attach pasted screenshot.");
            }
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const clean = text.trim();
    if (clean.length < 3) {
      setError("Please enter at least a short description of your feedback.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await submitUserFeedback({
        feedback_text: clean,
        category,
        page_url: typeof window !== "undefined" ? window.location.href : "",
        viewport:
          typeof window !== "undefined"
            ? `${window.innerWidth}x${window.innerHeight}`
            : "",
        last_prompt: lastPrompt || null,
        last_mcp_tool: lastMcpTool || null,
        session_id: sessionId || null,
        screenshot_data_url: screenshot?.dataUrl || null,
        screenshot_filename: screenshot?.filename || null,
      });
      setSavedResult(res);
      setText("");
      setScreenshot(null);
    } catch (err) {
      setError(err?.message || "Failed to submit feedback. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const bg = isDark ? "rgba(38, 38, 42, 0.96)" : "rgba(255, 255, 255, 0.97)";
  const textPrimary = isDark ? "#F5F5F7" : "#1D1D1F";
  const textSecondary = isDark ? "#AEAEB2" : "#6E6E73";
  const hairline = isDark ? "rgba(255,255,255,0.12)" : "rgba(60,60,67,0.12)";
  const insetBg = isDark ? "rgba(255,255,255,0.08)" : "rgba(118,118,128,0.10)";
  const accent = isDark ? "#0A84FF" : "#007AFF";

  return (
    <Dialog
      open={open}
      onClose={resetAndClose}
      fullWidth
      maxWidth="xs"
      slotProps={{
        paper: {
          "data-testid": "sg-feedback-modal",
          sx: {
            borderRadius: "18px",
            bgcolor: bg,
            color: textPrimary,
            backdropFilter: "blur(30px) saturate(180%)",
            border: "0.5px solid",
            borderColor: hairline,
            boxShadow: "0 20px 50px rgba(0,0,0,0.28)",
            m: isMobile ? 1.5 : 3,
            overflow: "hidden",
          },
        },
      }}
    >
      {/* Header */}
      <Box
        sx={{
          px: 2,
          py: 1.4,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "0.5px solid",
          borderColor: hairline,
        }}
      >
        <Typography sx={{ fontWeight: 600, fontSize: "0.95rem", letterSpacing: "-0.02em" }}>
          Send Feedback
        </Typography>
        <IconButton
          size="small"
          onClick={resetAndClose}
          aria-label="Close feedback"
          sx={{ color: textSecondary, fontSize: "0.85rem", width: 28, height: 28 }}
        >
          ✕
        </IconButton>
      </Box>

      {savedResult ? (
        <Box sx={{ p: 2.5, textAlign: "center" }} data-testid="sg-feedback-success">
          <Typography sx={{ fontSize: "1.6rem", mb: 0.5 }}>✓</Typography>
          <Typography sx={{ fontWeight: 600, fontSize: "0.95rem", mb: 0.5 }}>
            Feedback #{savedResult.feedback_id} saved
          </Typography>
          <Typography sx={{ fontSize: "0.78rem", color: textSecondary, mb: 2 }}>
            Thank you!{" "}
            {savedResult.has_screenshot
              ? "Your note and attached screenshot were saved."
              : "Your note was saved."}
          </Typography>
          <Button
            variant="contained"
            size="small"
            onClick={resetAndClose}
            sx={{
              textTransform: "none",
              borderRadius: "10px",
              bgcolor: accent,
              px: 3,
              fontWeight: 600,
              boxShadow: "none",
            }}
          >
            Done
          </Button>
        </Box>
      ) : (
        <Box component="form" onSubmit={handleSubmit} sx={{ p: 2, display: "flex", flexDirection: "column", gap: 1.4 }}>
          {/* Category pills */}
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.6 }}>
            {CATEGORIES.map((c) => {
              const active = category === c.id;
              return (
                <Box
                  key={c.id}
                  component="button"
                  type="button"
                  onClick={() => setCategory(c.id)}
                  sx={{
                    border: "0.5px solid",
                    borderColor: active ? accent : hairline,
                    bgcolor: active ? accent : insetBg,
                    color: active ? "#ffffff" : textPrimary,
                    borderRadius: "999px",
                    px: 1.15,
                    py: 0.35,
                    fontSize: "0.72rem",
                    fontWeight: active ? 600 : 500,
                    cursor: "pointer",
                  }}
                >
                  {c.label}
                </Box>
              );
            })}
          </Box>

          {/* Textbox */}
          <Box
            component="textarea"
            data-testid="sg-feedback-textarea"
            rows={4}
            maxLength={4000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Describe what didn't work, what you expected, or an idea..."
            sx={{
              width: "100%",
              boxSizing: "border-box",
              resize: "vertical",
              borderRadius: "12px",
              border: "0.5px solid",
              borderColor: hairline,
              bgcolor: insetBg,
              color: textPrimary,
              p: 1.25,
              fontFamily: "inherit",
              fontSize: isMobile ? "1rem" : "0.82rem",
              lineHeight: 1.45,
              outline: "none",
              "&:focus": { borderColor: accent },
            }}
          />

          {/* Screenshot actions */}
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.8, flexWrap: "wrap" }}>
            <Button
              type="button"
              size="small"
              variant="outlined"
              data-testid="sg-feedback-capture-btn"
              disabled={capturing || submitting}
              onClick={handleCapturePage}
              sx={{
                textTransform: "none",
                borderRadius: "10px",
                fontSize: "0.74rem",
                fontWeight: 600,
                borderColor: hairline,
                color: accent,
                py: 0.45,
                px: 1.25,
              }}
            >
              {capturing ? "Capturing..." : "Capture Page"}
            </Button>

            <Button
              type="button"
              size="small"
              variant="outlined"
              data-testid="sg-feedback-upload-btn"
              disabled={submitting}
              onClick={() => fileInputRef.current?.click()}
              sx={{
                textTransform: "none",
                borderRadius: "10px",
                fontSize: "0.74rem",
                fontWeight: 500,
                borderColor: hairline,
                color: textPrimary,
                py: 0.45,
                px: 1.25,
              }}
            >
              Upload Image
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              style={{ display: "none" }}
              data-testid="sg-feedback-file-input"
            />
            {!isMobile && (
              <Typography sx={{ fontSize: "0.68rem", color: textSecondary }}>
                or Paste (⌘V)
              </Typography>
            )}
          </Box>

          {/* Screenshot preview */}
          {screenshot && (
            <Box
              data-testid="sg-feedback-screenshot-preview"
              sx={{
                borderRadius: "10px",
                border: "0.5px solid",
                borderColor: hairline,
                overflow: "hidden",
                bgcolor: insetBg,
              }}
            >
              <Box
                component="img"
                src={screenshot.dataUrl}
                alt="Attached screenshot preview"
                sx={{
                  display: "block",
                  width: "100%",
                  maxHeight: 150,
                  objectFit: "cover",
                }}
              />
              <Box
                sx={{
                  px: 1.1,
                  py: 0.5,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Typography noWrap sx={{ fontSize: "0.68rem", color: textSecondary }}>
                  {screenshot.filename} · {formatKb(screenshot.bytes)}
                </Typography>
                <Button
                  type="button"
                  size="small"
                  onClick={() => setScreenshot(null)}
                  sx={{
                    minWidth: 0,
                    px: 0.7,
                    py: 0.1,
                    fontSize: "0.68rem",
                    textTransform: "none",
                    color: "#FF3B30",
                  }}
                >
                  Remove
                </Button>
              </Box>
            </Box>
          )}

          {lastPrompt && (
            <Typography noWrap sx={{ fontSize: "0.68rem", color: textSecondary }}>
              Context attached: “{lastPrompt}”
            </Typography>
          )}

          {error && (
            <Typography sx={{ fontSize: "0.75rem", color: "#FF3B30", fontWeight: 500 }}>
              {error}
            </Typography>
          )}

          <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1, pt: 0.5 }}>
            <Button
              type="button"
              size="small"
              onClick={resetAndClose}
              disabled={submitting}
              sx={{ textTransform: "none", color: textSecondary, borderRadius: "10px" }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="small"
              variant="contained"
              data-testid="sg-feedback-submit-btn"
              disabled={submitting || text.trim().length < 3}
              sx={{
                textTransform: "none",
                borderRadius: "10px",
                bgcolor: accent,
                fontWeight: 600,
                px: 2.2,
                boxShadow: "none",
                "&:hover": { bgcolor: accent, opacity: 0.92, boxShadow: "none" },
              }}
            >
              {submitting ? <CircularProgress size={14} color="inherit" /> : "Submit"}
            </Button>
          </Box>
        </Box>
      )}
    </Dialog>
  );
}

SgFeedbackModal.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  isDark: PropTypes.bool,
  isMobile: PropTypes.bool,
  map: PropTypes.object,
  lastPrompt: PropTypes.string,
  lastReply: PropTypes.string,
  lastMcpTool: PropTypes.string,
  sessionId: PropTypes.string,
};
