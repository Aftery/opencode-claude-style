/**
 * Generate the desktop theme definitions used by the GUI plugin. The plugin
 * itself is built from `desktop-plugin/src` with Vite (`npm run build`).
 */
import { mkdir, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { dirname, join } from "node:path"
import { presets } from "./src/palettes.mjs"

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, "desktop-plugin")

function rgb(hex) {
  const h = hex.replace("#", "")
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
function hex(c) {
  return "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")
}
const mix = (a, b, t) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t))
const lighten = (c, t) => mix(c, "#ffffff", t)
const darken = (c, t) => mix(c, "#000000", t)

function v2Overrides(p, mode) {
  const v = p[mode]
  const light = mode === "light"
  const layer = (t) => mix(v.canvas, v.ink, t)
  const hover = light ? "rgba(31, 30, 27, 0.05)" : "rgba(255, 255, 255, 0.06)"
  const pressed = light ? "rgba(31, 30, 27, 0.09)" : "rgba(255, 255, 255, 0.1)"
  const ink = light ? "rgba(31, 30, 27, 0.1)" : "rgba(255, 255, 255, 0.1)"
  const shadow = light ? "rgba(60, 50, 35, 0.08)" : "rgba(0, 0, 0, 0.45)"
  const accentText = light ? darken(p.accent, 0.16) : lighten(p.accent, 0.22)
  const tint = (c) => (light ? lighten(c, 0.88) : darken(c, 0.78))
  const edge = (c) => (light ? lighten(c, 0.62) : darken(c, 0.5))
  return {
    "v2-background-bg-deep": v.canvas,
    "v2-background-bg-base": v.surface1,
    "v2-background-bg-layer-01": v.sidebar,
    "v2-background-bg-layer-02": layer(0.055),
    "v2-background-bg-layer-03": layer(0.085),
    "v2-background-bg-layer-04": layer(0.12),
    "v2-background-bg-accent": p.accent,
    "v2-background-bg-contrast": v.ink,
    "v2-background-bg-inverse": v.ink,
    "v2-background-bg-button-neutral": layer(0.06),
    "v2-background-bg-code-path": layer(0.055),
    "v2-background-bg-icon-button-contrast": v.ink,
    "v2-text-text-base": v.ink,
    "v2-text-text-muted": v.ink2,
    "v2-text-text-faint": v.ink3,
    "v2-text-text-accent": accentText,
    "v2-text-text-accent-hover": light ? darken(p.accent, 0.24) : lighten(p.accent, 0.34),
    "v2-text-text-inverse": light ? "#ffffff" : v.canvas,
    "v2-text-text-contrast": light ? "#ffffff" : v.canvas,
    "v2-text-text-code-accent": light ? darken(v.red, 0.08) : v.red,
    "v2-text-text-code-path": v.link,
    "v2-border-border-base": v.border1,
    "v2-border-border-muted": layer(0.08),
    "v2-border-border-strong": v.border3,
    "v2-border-border-focus": p.accent,
    "v2-border-border-inverse": v.ink,
    "v2-icon-icon-base": v.ink2,
    "v2-icon-icon-muted": v.ink3,
    "v2-icon-icon-faint": v.ink4,
    "v2-icon-icon-accent": p.accent,
    "v2-icon-icon-accent-hover": v.accentHover,
    "v2-icon-icon-contrast": v.ink,
    "v2-icon-icon-inverse": light ? "#ffffff" : v.canvas,
    "v2-state-fg-success": light ? darken(v.green, 0.18) : lighten(v.green, 0.18),
    "v2-state-fg-warning": light ? darken(v.orange, 0.22) : lighten(v.orange, 0.18),
    "v2-state-fg-danger": light ? darken(v.red, 0.16) : lighten(v.red, 0.16),
    "v2-state-fg-info": light ? darken(v.link, 0.12) : lighten(v.link, 0.12),
    "v2-state-bg-success": tint(v.green),
    "v2-state-bg-warning": tint(v.orange),
    "v2-state-bg-danger": tint(v.red),
    "v2-state-bg-info": tint(v.link),
    "v2-state-border-success": edge(v.green),
    "v2-state-border-warning": edge(v.orange),
    "v2-state-border-danger": edge(v.red),
    "v2-state-border-info": edge(v.link),
    "v2-overlay-simple-overlay-hover": hover,
    "v2-overlay-simple-overlay-pressed": pressed,
    "v2-overlay-simple-overlay-contrast-hover": pressed,
    "v2-overlay-simple-overlay-contrast-pressed": pressed,
    "v2-overlay-simple-overlay-scrim": light ? "rgba(31, 30, 27, 0.28)" : "rgba(0, 0, 0, 0.55)",
    "v2-overlay-simple-tab-scrim": light ? "rgba(31, 30, 27, 0.04)" : "rgba(255, 255, 255, 0.05)",
    "v2-overlay-simple-tab-hover-scrim": hover,
    "v2-overlay-simple-tab-active-scrim": pressed,
    "v2-overlay-gradient-depth-overlay-depth-top": light
      ? "linear-gradient(to bottom, rgba(250, 249, 245, 0.92), rgba(250, 249, 245, 0))"
      : "linear-gradient(to bottom, rgba(25, 25, 25, 0.92), rgba(25, 25, 25, 0))",
    "v2-overlay-gradient-depth-overlay-depth-bot": light
      ? "linear-gradient(to top, rgba(250, 249, 245, 0.92), rgba(250, 249, 245, 0))"
      : "linear-gradient(to top, rgba(25, 25, 25, 0.92), rgba(25, 25, 25, 0))",
    "v2-elevation-elements": `0 1px 2px ${shadow}`,
    "v2-elevation-raised": `0 1px 2px ${shadow}, 0 12px 32px -18px ${shadow}`,
    "v2-elevation-overlay": `0 4px 16px -6px ${shadow}`,
    "v2-elevation-floating": `0 8px 36px -14px ${shadow}`,
    "v2-elevation-input": `0 0 0 1px ${v.border1}`,
    "v2-elevation-button-neutral": `0 1px 2px ${shadow}`,
    "v2-elevation-button-contrast": `0 1px 2px ${shadow}`,
    "v2-elevation-switch-off": `0 0 0 1px ${v.border2}`,
    "v2-elevation-switch-on": `0 0 0 1px ${p.accent}`,
    "v2-document-surface-gutter": v.canvas,
    "v2-menu-v2-hover": hover,
    "v2-menu-v2-badge-bg": layer(0.06),
    "v2-menu-v2-badge-border": ink,
    "v2-menu-v2-fg": v.ink,
    "v2-menu-v2-fg-muted": v.ink2,
    "v2-menu-v2-fg-subtle": v.ink3,
    "v2-menu-v2-icon": v.ink2,
    "v2-search-list-surface": v.surface1,
    "v2-home-row-background": "transparent",
    "v2-home-row-surface": layer(0.04),
    "v2-home-row-opacity": "1",
  }
}

function variant(p, mode) {
  const v = p[mode]
  const keyword = mode === "light" ? darken(v.accentHover, 0.04) : v.accentHover
  return {
    palette: {
      neutral: v.canvas,
      ink: v.ink,
      primary: p.accent,
      accent: p.accent,
      interactive: p.accent,
      success: v.green,
      warning: v.orange,
      error: v.red,
      info: v.link,
      diffAdd: v.green,
      diffDelete: v.red,
    },
    overrides: {
      "syntax-comment": v.ink3,
      "syntax-keyword": keyword,
      "syntax-string": v.green,
      "syntax-primitive": v.purple,
      "syntax-property": v.blue,
      "syntax-type": v.purple,
      "syntax-constant": v.orange,
      "syntax-variable": v.ink,
      "syntax-operator": v.ink2,
      "syntax-punctuation": v.ink2,
      "text-interactive-base": v.link,
    },
    v2Overrides: v2Overrides(p, mode),
  }
}

const themes = presets.map((p) => ({
  $schema: "https://opencode.ai/desktop-theme.json",
  id: p.id,
  name: p.name,
  light: variant(p, "light"),
  dark: variant(p, "dark"),
}))

await mkdir(join(out, "src"), { recursive: true })
for (const t of themes) {
  await writeFile(join(out, `${t.id}.desktop.json`), JSON.stringify(t, null, 2) + "\n")
}
await writeFile(join(out, "src", "themes.generated.json"), JSON.stringify(themes, null, 2) + "\n")
console.log("wrote", join(out, "src", "themes.generated.json"))
