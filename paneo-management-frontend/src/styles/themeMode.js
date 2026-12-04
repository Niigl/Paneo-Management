// src/styles/themeMode.js
// Light/Dark-Umschaltung über data-theme auf <html>, gespeichert in localStorage.
const KEY = "paneo-theme";

export function getTheme() {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") return saved;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
}

export function setTheme(theme) {
    localStorage.setItem(KEY, theme);
    applyTheme(theme);
}
