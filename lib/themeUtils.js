import { createTheme } from "@mui/material";

const BACKGROUND_DARK = "#1c1c1e";
const BACKGROUND_LIGHT = "#f5f5f7";
const THEME_STORAGE_KEY = "sg-spatial-theme";

export const getTheme = () => {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === "theme-light" || saved === "theme-dark") {
    return saved;
  }
  // Default to Apple Maps bright light theme (user can still toggle dark mode explicitly)
  return "theme-light";
};

function applyThemeDom(themeName, setClassName) {
  setClassName(themeName);
  const isLight = themeName === "theme-light";
  document.documentElement.setAttribute("data-theme", isLight ? "light" : "dark");
  document.documentElement.style.backgroundColor =
    isLight ? BACKGROUND_LIGHT : BACKGROUND_DARK;
}

export function setTheme(themeName, setClassName) {
  localStorage.setItem(THEME_STORAGE_KEY, themeName);
  applyThemeDom(themeName, setClassName);
}

export function keepTheme(setClassName) {
  applyThemeDom(getTheme(), setClassName);
}

export const darkTheme = createTheme({
  palette: {
    mode: "dark",
  },
});

export const lightTheme = createTheme({
  palette: {
    mode: "light",
  },
});
