/**
 * Install the theme files into the global OpenCode theme directory and select
 * one in cli.json. Existing settings are preserved.
 *
 *   node install.mjs                       # install + select claude-style
 *   node install.mjs --theme deepseek-style
 *   node install.mjs --mode dark
 *   node install.mjs --no-select           # only copy files
 */
import { mkdir, copyFile, readFile, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { dirname, join } from "node:path"
import { homedir } from "node:os"

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const value = (flag, fallback) => {
  const i = args.indexOf(flag)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const name = value("--theme", "claude-style")
const mode = value("--mode", "system")
const select = !args.includes("--no-select")

const globalDir = process.env.XDG_CONFIG_HOME
  ? join(process.env.XDG_CONFIG_HOME, "opencode")
  : join(homedir(), ".config", "opencode")
const themeDir = join(globalDir, "themes")
await mkdir(themeDir, { recursive: true })

const { presets } = await import("./src/palettes.mjs")
for (const preset of presets) {
  const src = join(here, "themes", `${preset.id}.json`)
  await copyFile(src, join(themeDir, `${preset.id}.json`))
  console.log(`installed theme: ${preset.id}`)
}

if (select) {
  if (!presets.some((p) => p.id === name)) throw new Error(`unknown theme: ${name}`)
  if (!["system", "dark", "light"].includes(mode)) throw new Error(`unknown mode: ${mode}`)
  const cliPath = join(globalDir, "cli.json")
  let cli = {}
  try {
    cli = JSON.parse(await readFile(cliPath, "utf8"))
  } catch (error) {
    if (error.code !== "ENOENT") throw error
  }
  cli.theme = { name, mode }
  await writeFile(cliPath, JSON.stringify(cli, null, 2) + "\n")
  console.log(`selected theme: ${name} (${mode}) in ${cliPath}`)
}

// Register the desktop GUI plugin so the same palettes appear in
// Settings > Appearance > Theme in OpenCode Desktop.
const configPath = join(globalDir, "opencode.json")
let config = {}
try {
  config = JSON.parse(await readFile(configPath, "utf8"))
} catch (error) {
  if (error.code !== "ENOENT") throw error
}
const pluginPath = join(here, "desktop-plugin")
config.plugins = Array.isArray(config.plugins) ? config.plugins : []
if (!config.plugins.includes(pluginPath)) config.plugins.push(pluginPath)
await writeFile(configPath, JSON.stringify(config, null, 2) + "\n")
console.log(`registered desktop plugin in ${configPath}`)
