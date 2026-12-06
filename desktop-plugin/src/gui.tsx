import { createEffect, createSignal } from "solid-js"
import { Command, Plugin, SettingsPage, Store, Style, Theme } from "@opencode/plugin/gui"
import { Prefs, initial } from "./prefs"
import { SettingsView } from "./settings"
import { mountMetrics } from "./metrics"
import { mountMinimap } from "./minimap"
import { mountSidebarGroups } from "./sidebar-groups"
import themesJson from "./themes.generated.json"
import skin from "../../src/style.css?inline"
import mascots from "./mascots.generated.css?inline"

type ThemeDefinition = Parameters<typeof Theme>[0]
type Scheme = "system" | "light" | "dark"

const themes = themesJson as ThemeDefinition[]
const themeIds = new Set(themes.map((theme) => theme.id))

function isOurs(theme: string | undefined) {
  if (!theme) return false
  return theme.startsWith("claude-style-desktop:") || themeIds.has(theme)
}

// setup() can run more than once (theme reload / dev HMR). Keep the running
// turn's timer state at module scope so only one chip and one interval ever
// exist, regardless of how many plugin instances are alive.
type ElapsedState = {
  el: HTMLElement | null
  started: number
  interval: number | undefined
  endTimeout: number | undefined
  frame: number
}
const elapsed: ElapsedState = { el: null, started: 0, interval: undefined, endTimeout: undefined, frame: 0 }

// Tear down the previously installed instance before a new one starts.
let disposeActive: (() => void) | null = null

function applyPrefs(prefs: Prefs) {
  const root = document.documentElement

  root.dataset.claudeTypeface = prefs.typeface
  root.dataset.claudeHome = prefs.homeLayout
  root.dataset.claudeWordmark = prefs.wordmark ? "on" : "off"
  root.dataset.claudeRipple = prefs.ripple ? "on" : "off"
  root.dataset.claudeMascot = prefs.mascot
  root.dataset.claudeMascotStyle = prefs.mascotStyle
  root.dataset.claudeMascotWhere = prefs.mascotWhere
  root.dataset.claudeWidth = prefs.width
  root.dataset.claudeActions = prefs.actions ? "on" : "off"
  root.dataset.claudeProcess = prefs.process
  root.dataset.claudeSidebar = prefs.sidebar
  root.dataset.claudeSidebarProjects = prefs.sidebarProjects ? "on" : "off"
  root.dataset.claudeSidebarGroups = prefs.sidebarGroups ? "on" : "off"
  root.dataset.claudeSidebarTime = prefs.sidebarTime ? "on" : "off"
  root.dataset.claudeSelectedBar = prefs.selectedBar ? "on" : "off"
  root.dataset.claudeMotion = prefs.motion
  root.dataset.claudeFade = prefs.fade ? "on" : "off"
  root.dataset.claudeBubble = prefs.bubble
  root.dataset.claudeOngoing = prefs.ongoing

  root.style.setProperty("--container-session", "min(1120px, 100%)")
  root.style.setProperty("--claude-ui-scale", String(prefs.uiScale / 100))
  root.style.setProperty("--claude-bg-opacity", String(prefs.backgroundOpacity / 100))

  const greeting = prefs.greeting.trim() || (prefs.username.trim() ? prefs.username.trim() : "OpenCode")
  root.style.setProperty("--claude-greeting", JSON.stringify(greeting))

  document.body.style.zoom = prefs.pageZoom === 100 ? "" : String(prefs.pageZoom / 100)

  if (prefs.accent) {
    root.style.setProperty("--v2-text-text-accent", prefs.accent)
    root.style.setProperty("--v2-border-border-focus", prefs.accent)
    root.style.setProperty("--v2-icon-icon-accent", prefs.accent)
  } else {
    root.style.removeProperty("--v2-text-text-accent")
    root.style.removeProperty("--v2-border-border-focus")
    root.style.removeProperty("--v2-icon-icon-accent")
  }
}

export default Plugin.define({
  stores: {
    prefs: Store.global(Prefs, initial),
  },
  i18n: {
    en: {
      "command.theme": "Claude Style: open settings",
    },
  },
  setup(ctx) {
    // Prevent duplicate instances from stacking chips/timers/cards.
    disposeActive?.()
    disposeActive = null
    for (const theme of themes) ctx.add(Theme, theme)
    const withdrawStyle = ctx.add(Style, `${skin}\n${mascots}`)

    const [theme, setTheme] = createSignal(document.documentElement.dataset.theme ?? "")
    const [scheme, setSchemeSignal] = createSignal<Scheme>(
      (localStorage.getItem("opencode-color-scheme") as Scheme | null) ?? "system",
    )

    const root = document.documentElement
    const sync = () => {
      setTheme(root.dataset.theme ?? "")
      if (isOurs(root.dataset.theme)) root.setAttribute("data-claude-style", "")
      else root.removeAttribute("data-claude-style")
    }
    sync()

    const observer = new MutationObserver(sync)
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] })

    const onStorage = (event: StorageEvent) => {
      if (event.key === "opencode-theme-id" && event.newValue) setTheme(event.newValue)
      if (event.key === "opencode-color-scheme") setSchemeSignal((event.newValue as Scheme | null) ?? "system")
    }
    window.addEventListener("storage", onStorage)

    const selectTheme = (id: string) => {
      localStorage.setItem("opencode-theme-id", id)
      setTheme(id)
      window.dispatchEvent(new StorageEvent("storage", { key: "opencode-theme-id", newValue: id }))
    }

    const selectScheme = (next: Scheme) => {
      localStorage.setItem("opencode-color-scheme", next)
      setSchemeSignal(next)
      window.dispatchEvent(new StorageEvent("storage", { key: "opencode-color-scheme", newValue: next }))
    }

    const apply = () => {
      if (!isOurs(theme())) {
        root.style.removeProperty("--container-session")
        root.style.removeProperty("--claude-ui-scale")
        root.style.removeProperty("--claude-bg-opacity")
        root.style.removeProperty("--claude-greeting")
        root.style.removeProperty("--v2-text-text-accent")
        root.style.removeProperty("--v2-border-border-focus")
        root.style.removeProperty("--v2-icon-icon-accent")
        document.body.style.zoom = ""
        return
      }
      applyPrefs(ctx.stores.prefs.value)
    }

    mountMetrics(ctx, ctx.stores.prefs, () => isOurs(theme()))
    const minimap = mountMinimap(ctx, ctx.stores.prefs, () => isOurs(theme()))
    const sidebarGroups = mountSidebarGroups(ctx, () => ctx.stores.prefs.value, () => isOurs(theme()))

    createEffect(() => {
      theme()
      apply()
      sidebarGroups.refresh()
    })

    // "In progress" elapsed timer — a running turn shows how long it has been
    // going for, appended to the status line (e.g. "… 8秒"). State is the
    // module-level `elapsed` singleton (see top of file), so a second setup()
    // can never leave a stale chip showing the previous turn's seconds.
    const clearElapsed = () => {
      if (elapsed.interval !== undefined) {
        window.clearInterval(elapsed.interval)
        elapsed.interval = undefined
      }
      if (elapsed.endTimeout !== undefined) {
        window.clearTimeout(elapsed.endTimeout)
        elapsed.endTimeout = undefined
      }
      // Also remove chips left behind by any older plugin instance.
      document.querySelectorAll("[data-claude-elapsed]").forEach((n) => n.remove())
      elapsed.el = null
      elapsed.started = 0
    }

    const renderElapsed = () => {
      if (!elapsed.el) return
      const s = Math.max(0, Math.floor((Date.now() - elapsed.started) / 1000))
      elapsed.el.textContent = `· ${s}秒`
    }

    const endTurn = () => {
      if (elapsed.endTimeout !== undefined) {
        window.clearTimeout(elapsed.endTimeout)
        elapsed.endTimeout = undefined
      }
      if (elapsed.interval !== undefined) {
        window.clearInterval(elapsed.interval)
        elapsed.interval = undefined
      }
      elapsed.el?.remove()
      elapsed.el = null
    }

    // The app marks the streaming status text with data-component="text-shimmer"
    // and data-active="true" while the session runs; spinner-dots covers the rest.
    const workingHost = (): HTMLElement | null => {
      const shimmers = document.querySelectorAll<HTMLElement>(
        '[data-component="text-shimmer"][data-active="true"]',
      )
      if (shimmers.length) return shimmers[shimmers.length - 1].parentElement
      return document.querySelector<HTMLElement>('[data-slot="spinner-dots"]')?.parentElement ?? null
    }

    const syncElapsed = () => {
      elapsed.frame = 0
      if (!root.hasAttribute("data-claude-style")) {
        clearElapsed()
        return
      }
      // Defensive: drop any stray chips from older instances so only one
      // "· N秒" is ever attached to the status line.
      document.querySelectorAll<HTMLElement>("[data-claude-elapsed]").forEach((n) => {
        if (n !== elapsed.el) n.remove()
      })
      const host = workingHost()
      if (host) {
        if (elapsed.endTimeout !== undefined) {
          window.clearTimeout(elapsed.endTimeout)
          elapsed.endTimeout = undefined
        }
        if (!elapsed.el) {
          elapsed.el = document.createElement("span")
          elapsed.el.setAttribute("data-claude-elapsed", "")
          host.appendChild(elapsed.el)
          // Always start from zero for this turn.
          elapsed.started = Date.now()
          renderElapsed()
          elapsed.interval = window.setInterval(renderElapsed, 1000)
        } else if (elapsed.el.parentElement !== host) {
          // The status row re-rendered; appendChild moves the chip along.
          host.appendChild(elapsed.el)
        }
        return
      }
      // The working mark flickers off between steps; only end after a pause.
      if (elapsed.el && elapsed.endTimeout === undefined) {
        elapsed.endTimeout = window.setTimeout(endTurn, 2000)
      }
    }

    const queueElapsedSync = () => {
      if (elapsed.frame) return
      elapsed.frame = window.requestAnimationFrame(syncElapsed)
    }

    // Opening or switching sessions must never inherit a previous turn's
    // timer — that is what produced "工作中 · 648秒" on a brand-new chat.
    createEffect(() => {
      const session = (ctx as any).sessions?.current?.()
      void session?.id
      endTurn()
    })

    const elapsedObserver = new MutationObserver(queueElapsedSync)
    elapsedObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-active", "data-visible"],
    })

    ctx.add(Command, () => ({
      id: "settings",
      title: "Claude Style: open settings",
      keywords: "claude style theme appearance skin settings",
      group: "Claude Style",
      run: () => ctx.layout?.settings?.("claude-style"),
    }))

    ctx.add(SettingsPage, {
      id: "claude-style",
      title: "Claude Style",
      entries: [
        { id: "claude-style-brand", title: "主题风格", keywords: "brand claude deepseek" },
        { id: "claude-style-scheme", title: "配色方案", keywords: "scheme light dark system" },
        { id: "claude-style-username", title: "用户名", keywords: "username greeting" },
        { id: "claude-style-greeting", title: "首页标题", keywords: "greeting wordmark home" },
        { id: "claude-style-zoom", title: "页面缩放", keywords: "zoom scale" },
        { id: "claude-style-ui-scale", title: "界面字号", keywords: "font size" },
        { id: "claude-style-accent", title: "自定义强调色", keywords: "accent colour" },
        { id: "claude-style-typeface", title: "字体", keywords: "typeface serif sans" },
        { id: "claude-style-wordmark", title: "品牌标志", keywords: "wordmark brand" },
        { id: "claude-style-home", title: "首页版面", keywords: "home layout" },
        { id: "claude-style-ripple", title: "水波纹字符背景", keywords: "ripple background" },
        { id: "claude-style-bg-opacity", title: "背景不透明度", keywords: "opacity background" },
        { id: "claude-style-mascot", title: "吉祥物", keywords: "mascot clawd deepy whale" },
        { id: "claude-style-mascot-where", title: "出现位置", keywords: "mascot placement" },
        { id: "claude-style-mascot-style", title: "吉祥物样式", keywords: "mascot pixel svg emoji" },
        { id: "claude-style-palettes", title: "颜色卡", keywords: "palette colour cards" },
        { id: "claude-style-width", title: "对话宽度", keywords: "conversation width" },
        { id: "claude-style-actions", title: "消息操作行", keywords: "message actions metadata" },
        { id: "claude-style-process", title: "过程行", keywords: "process rows cards timeline" },
        { id: "claude-style-metrics", title: "指标胶囊", keywords: "metrics tokens ttft speed pill" },
        { id: "claude-style-sidebar", title: "左侧栏布局", keywords: "sidebar layout" },
        { id: "claude-style-sidebar-groups", title: "按项目分组", keywords: "sidebar group project" },
        { id: "claude-style-sidebar-time", title: "会话相对时间", keywords: "sidebar time relative" },
        { id: "claude-style-sidebar-projects", title: "显示项目名", keywords: "sidebar project" },
        { id: "claude-style-selected-bar", title: "选中强调条", keywords: "selection bar" },
        { id: "claude-style-motion", title: "动画效果", keywords: "motion animation" },
        { id: "claude-style-fade", title: "新文字淡入", keywords: "fade text" },
        { id: "claude-style-bubble", title: "消息气泡动画", keywords: "bubble animation" },
        { id: "claude-style-ongoing", title: "进行中对话的动效", keywords: "ongoing indicator" },
      ],
      render: () => (
        <SettingsView
          ctx={ctx}
          prefs={ctx.stores.prefs}
          theme={theme}
          setTheme={selectTheme}
          scheme={scheme}
          setScheme={selectScheme}
        />
      ),
    })

    const dispose = () => {
      window.removeEventListener("storage", onStorage)
      observer.disconnect()
      elapsedObserver.disconnect()
      clearElapsed()
      if (elapsed.frame) window.cancelAnimationFrame(elapsed.frame)
      elapsed.frame = 0
      minimap.destroy()
      sidebarGroups.destroy()
      root.removeAttribute("data-claude-style")
      root.removeAttribute("data-claude-typeface")
      root.removeAttribute("data-claude-home")
      root.removeAttribute("data-claude-wordmark")
      root.removeAttribute("data-claude-ripple")
      root.removeAttribute("data-claude-mascot")
      root.removeAttribute("data-claude-mascot-style")
      root.removeAttribute("data-claude-mascot-where")
      root.removeAttribute("data-claude-width")
      root.removeAttribute("data-claude-actions")
      root.removeAttribute("data-claude-process")
      root.removeAttribute("data-claude-sidebar")
      root.removeAttribute("data-claude-sidebar-projects")
      root.removeAttribute("data-claude-sidebar-groups")
      root.removeAttribute("data-claude-sidebar-time")
      root.removeAttribute("data-claude-selected-bar")
      root.removeAttribute("data-claude-motion")
      root.removeAttribute("data-claude-fade")
      root.removeAttribute("data-claude-bubble")
      root.removeAttribute("data-claude-ongoing")
      document.body.style.zoom = ""
      for (const name of ["--container-session", "--claude-ui-scale", "--claude-bg-opacity", "--claude-greeting", "--v2-text-text-accent", "--v2-border-border-focus", "--v2-icon-icon-accent"]) root.style.removeProperty(name)
      withdrawStyle()
      if (disposeActive === dispose) disposeActive = null
    }
    disposeActive = dispose
    return dispose
  },
})
