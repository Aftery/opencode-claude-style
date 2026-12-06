/**
 * Expand the palette seeds into complete OpenCode V2 theme files.
 * Run: node build.mjs
 */
import { mkdir, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { dirname, join } from "node:path"
import { presets } from "./src/palettes.mjs"

const here = dirname(fileURLToPath(import.meta.url))

function rgb(hex) {
  const h = hex.replace("#", "")
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
function hex(c) {
  return "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")
}
function mix(a, b, t) {
  const x = rgb(a), y = rgb(b)
  return hex(x.map((v, i) => v + (y[i] - v) * t))
}
const lighten = (c, t) => mix(c, "#ffffff", t)
const darken = (c, t) => mix(c, "#000000", t)

const steps = ["100", "200", "300", "400", "500", "600", "700", "800", "900"]

function simpleScale(seed, mode) {
  if (mode === "light") {
    return Object.fromEntries(steps.map((s, i) => [s, [
      darken(seed, 0.5), darken(seed, 0.34), darken(seed, 0.17), seed,
      lighten(seed, 0.32), lighten(seed, 0.54), lighten(seed, 0.72),
      lighten(seed, 0.86), lighten(seed, 0.94),
    ][i]]))
  }
  return Object.fromEntries(steps.map((s, i) => [s, [
    lighten(seed, 0.62), lighten(seed, 0.42), lighten(seed, 0.22), seed,
    darken(seed, 0.22), darken(seed, 0.4), darken(seed, 0.58),
    darken(seed, 0.72), darken(seed, 0.84),
  ][i]]))
}

function hue(p, mode) {
  const v = p[mode]
  const neutral = mode === "light"
    ? [v.ink, v.ink2, v.ink3, v.ink4, v.border3, v.border2, v.border1, v.tableHead, v.canvas]
    : [v.ink, v.ink2, v.ink3, v.ink4, v.border3, v.border2, v.border1, v.surface2, v.canvas]
  const accent = mode === "light"
    ? [darken(p.accent, 0.45), v.accentHover, darken(p.accent, 0.12), p.accent,
       lighten(p.accent, 0.35), mix(p.accent, "#ffffff", 0.62), v.accentTint,
       lighten(v.accentTint, 0.6), lighten(v.accentTint, 0.86)]
    : [lighten(p.accent, 0.65), lighten(p.accent, 0.45), v.accentHover, p.accent,
       darken(p.accent, 0.2), darken(p.accent, 0.4), v.accentTint,
       darken(p.accent, 0.7), darken(p.accent, 0.83)]
  const interactive = mode === "light"
    ? [darken(v.link, 0.4), darken(v.link, 0.22), darken(v.link, 0.08), v.link,
       v.blue, lighten(v.blue, 0.35), lighten(v.blue, 0.6), lighten(v.blue, 0.8), lighten(v.blue, 0.93)]
    : [lighten(v.link, 0.55), lighten(v.link, 0.3), v.link, v.blue,
       darken(v.blue, 0.25), darken(v.blue, 0.45), darken(v.blue, 0.62),
       darken(v.blue, 0.78), darken(v.blue, 0.88)]

  return {
    neutral: Object.fromEntries(steps.map((s, i) => [s, neutral[i]])),
    accent: Object.fromEntries(steps.map((s, i) => [s, accent[i]])),
    interactive: Object.fromEntries(steps.map((s, i) => [s, interactive[i]])),
    purple: simpleScale(v.purple, mode),
    green: simpleScale(v.green, mode),
    orange: simpleScale(v.orange, mode),
    red: simpleScale(v.red, mode),
  }
}

function modeTokens(p, mode) {
  const v = p[mode]
  const syntax = mode === "light" ? {
    comment: v.ink3, keyword: darken(v.accentHover, 0.05), function: v.link,
    variable: v.ink, string: v.green, number: darken(p.accent, 0.14),
    type: v.purple, operator: v.ink2, punctuation: v.ink2,
  } : {
    comment: v.ink3, keyword: v.accentHover, function: v.link,
    variable: v.ink, string: v.green, number: v.accentHover,
    type: v.purple, operator: v.ink2, punctuation: v.ink2,
  }
  const markdown = {
    text: v.ink, heading: p.accent, link: v.link, linkText: v.blue, code: v.ink,
    blockQuote: v.ink2, emphasis: v.ink2, strong: v.ink, horizontalRule: v.border3,
    listItem: p.accent, listEnumeration: v.link, image: v.link, imageText: v.ink2,
    codeBlock: v.ink,
  }
  const diff = mode === "light" ? {
    text: { added: v.green, removed: v.red, context: v.ink2, hunkHeader: v.link },
    background: { added: lighten(v.green, 0.89), removed: lighten(v.red, 0.89), context: v.surface1 },
    highlight: { added: v.green, removed: v.red },
    lineNumber: { text: v.ink3, background: { added: lighten(v.green, 0.82), removed: lighten(v.red, 0.82) } },
  } : {
    text: { added: v.green, removed: v.red, context: v.ink2, hunkHeader: v.link },
    background: { added: darken(v.green, 0.8), removed: darken(v.red, 0.8), context: v.surface2 },
    highlight: { added: lighten(v.green, 0.22), removed: lighten(v.red, 0.22) },
    lineNumber: { text: v.ink3, background: { added: darken(v.green, 0.86), removed: darken(v.red, 0.86) } },
  }
  return {
    hue: hue(p, mode),
    syntax,
    markdown,
    diff,
    "@dialog": mode === "light" ? {
      background: {
        base: "$hue.neutral.800",
        raised: { high: "$hue.neutral.700" },
        action: {
          primary: { $hovered: "$hue.accent.700" },
          secondary: { $hovered: "$hue.neutral.600" },
        },
      },
    } : {
      background: {
        base: "$background.raised.base",
        action: {
          primary: { $hovered: "$hue.accent.700" },
          secondary: { $hovered: "$hue.neutral.600" },
        },
      },
    },
  }
}

function theme(p) {
  return {
    $schema: "https://opencode.ai/theme.json",
    base: {
      categorical: ["accent", "interactive", "purple", "green", "orange", "red"],
      text: {
        base: "$hue.neutral.100",
        muted: "$hue.neutral.200",
        faint: "$hue.neutral.300",
        action: {
          primary: {
            base: "$text.base",
            $hovered: "$hue.accent.400",
            $focused: "$hue.accent.400",
            $selected: "$hue.accent.400",
            $disabled: "$hue.neutral.400",
          },
          secondary: {
            base: "$text.muted",
            $hovered: "$text.base",
            $focused: "$hue.interactive.400",
          },
          destructive: {
            base: "$hue.red.400",
            $disabled: "$hue.neutral.400",
          },
        },
        formfield: {
          base: "$text.base",
          $hovered: "$hue.interactive.400",
          $focused: "$hue.interactive.400",
          $pressed: "$hue.interactive.400",
          $disabled: "$hue.neutral.400",
          $selected: "$hue.interactive.400",
        },
        feedback: {
          error: { base: "$hue.red.400" },
          warning: { base: "$hue.orange.400" },
          success: { base: "$hue.green.400" },
          info: { base: "$hue.interactive.400" },
        },
      },
      background: {
        base: "$hue.neutral.900",
        raised: {
          base: "$hue.neutral.800",
          high: "$hue.neutral.700",
          max: "$hue.neutral.600",
        },
        action: {
          primary: {
            base: "transparent",
            $hovered: "$hue.accent.700",
            $focused: "$hue.accent.600",
            $pressed: "$hue.accent.600",
            $selected: "$hue.accent.700",
          },
          secondary: {
            base: "transparent",
            $hovered: "$hue.neutral.800",
            $focused: "$hue.neutral.700",
          },
          destructive: {
            base: "$hue.red.400",
            $hovered: "$hue.red.300",
          },
        },
        formfield: {
          base: "$background.base",
          $focused: "$hue.accent.700",
        },
        feedback: {
          error: { base: "$hue.neutral.800" },
          warning: { base: "$hue.neutral.800" },
          success: { base: "$hue.neutral.800" },
          info: { base: "$hue.neutral.800" },
        },
      },
      border: { base: "$hue.neutral.700" },
      scrollbar: { base: "$hue.neutral.500" },
      diff: modeTokens(p, "dark").diff,
      syntax: modeTokens(p, "dark").syntax,
      markdown: modeTokens(p, "dark").markdown,
      "@dialog": {
        background: {
          base: "$background.raised.base",
          action: {
            primary: { $hovered: "$hue.accent.700" },
            secondary: { $hovered: "$hue.neutral.600" },
          },
        },
      },
    },
    light: modeTokens(p, "light"),
    dark: modeTokens(p, "dark"),
  }
}

const out = join(here, "themes")
await mkdir(out, { recursive: true })
for (const p of presets) {
  const file = join(out, `${p.id}.json`)
  await writeFile(file, JSON.stringify(theme(p), null, 2) + "\n")
  console.log("wrote", file)
}
