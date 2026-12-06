import type { Prefs } from "./prefs"

/**
 * Groups the desktop sidebar's flat session list by project and adds a trailing
 * relative-time label to each session row.
 *
 * The host renders every row as `[data-slot="titlebar-tab-item"]` inside a flex
 * column. We do not move nodes (the host owns drag ordering and its own
 * renderer): each row gets a flex `order`, and a group header is inserted as a
 * sibling with an order just before its rows. A MutationObserver recomputes the
 * mapping whenever the host adds, removes or reorders rows; a minute timer keeps
 * the relative labels fresh.
 */

type Ctx = any

const GROUP_CLASS = "claude-sidebar-group"
const GROUP_NAME_CLASS = "claude-sidebar-group-name"
const ROW_CLASS = "claude-sidebar-grouped"
const TIME_CLASS = "claude-sidebar-time"
const ORDER_STEP = 10
const COLLAPSED_KEY = "claude-style-sidebar-collapsed-groups"

const CHEVRON_ICON =
  '<svg class="claude-sidebar-group-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
  '<path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'

const FOLDER_ICON =
  '<svg class="claude-sidebar-group-folder" viewBox="0 0 20 20" fill="none" aria-hidden="true">' +
  '<path d="M2.75 5.75c0-.97.78-1.75 1.75-1.75h2.96c.57 0 1.11.27 1.45.73l.71.96h6.63c.97 0 1.75.78 1.75 1.75v6.81c0 .97-.78 1.75-1.75 1.75H4.5c-.97 0-1.75-.78-1.75-1.75V5.75Z" ' +
  'fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/></svg>'

export function loadCollapsed(): Set<string> {
  try {
    const raw = localStorage.getItem(COLLAPSED_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return new Set(Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === "string") : [])
  } catch {
    return new Set()
  }
}

export function saveCollapsed(collapsed: Set<string>) {
  try {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(Array.from(collapsed)))
  } catch {
    // Storage can be unavailable (private mode); folding still works in memory.
  }
}

function basename(path: string | undefined): string {
  if (!path) return ""
  const clean = path.replace(/[\\/]+$/, "")
  const parts = clean.split(/[\\/]/)
  return parts[parts.length - 1] || clean
}

function sessionIdOf(row: HTMLElement): string | undefined {
  const href = row.querySelector('a[href*="/session/"]')?.getAttribute("href") ?? ""
  const match = href.match(/\/session\/([^/?#]+)/)
  return match ? decodeURIComponent(match[1]) : undefined
}

/**
 * Last real conversation activity. `time.updated` also moves on passive events
 * (opening a session, renaming, archiving), so it must not drive this label.
 * `busy` is the start of the current run, `idle` the end of the last one.
 */
export function sessionActivityTime(info: any): number | undefined {
  const time = info?.time
  if (!time) return undefined
  return Math.max(time.created ?? 0, time.idle ?? 0, time.busy ?? 0) || undefined
}

/** Newest real conversation first; equal timestamps keep the host's original order. */
export function byRecentActivity(a: { activity: number; index: number }, b: { activity: number; index: number }) {
  return b.activity - a.activity || a.index - b.index
}

export function relativeTime(updated: number): string {
  const diff = Date.now() - updated
  if (!Number.isFinite(diff) || diff < 60_000) return "刚刚"
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 60) return `${minutes}分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}小时前`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}天前`
  const date = new Date(updated)
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

type Group = {
  key: string
  label: string
  rows: HTMLElement[]
  index: number
  activity: number
}

export function mountSidebarGroups(ctx: Ctx, prefs: () => Prefs, active: () => boolean) {
  let observer: MutationObserver | null = null
  let frame = 0
  const collapsed = loadCollapsed()

  const restoreGroups = () => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(`.${GROUP_CLASS}`))) el.remove()
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(`.${ROW_CLASS}`))) el.classList.remove(ROW_CLASS)
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("[data-claude-order]"))) {
      el.style.removeProperty("order")
      el.removeAttribute("data-claude-order")
    }
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("[data-claude-collapsed]"))) {
      el.removeAttribute("data-claude-collapsed")
    }
  }

  const restoreTimes = () => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(`.${TIME_CLASS}`))) el.remove()
  }

  const restore = () => {
    restoreGroups()
    restoreTimes()
  }

  const collect = () => {
    const sessionInfo = new Map<string, any>()
    const projectInfo = new Map<string, any>()
    for (const id of ctx.servers.list()) {
      const server = ctx.servers.get(id)
      if (!server) continue
      try {
        for (const info of server.data.session.list()) sessionInfo.set(info.id, info)
        for (const project of server.data.project.list()) projectInfo.set(project.id, project)
      } catch {
        // A server that is still connecting: the next pass picks its data up.
      }
    }
    return { sessionInfo, projectInfo }
  }

  const applyTimes = (rows: HTMLElement[], sessionInfo: Map<string, any>, enabled: boolean) => {
    for (const row of rows) {
      const timeEl = row.querySelector<HTMLElement>(`.${TIME_CLASS}`)
      const id = sessionIdOf(row)
      const info = id ? sessionInfo.get(id) : undefined
      const activity = sessionActivityTime(info)
      const text = enabled && activity ? relativeTime(activity) : ""

      // The host can render its own label (e.g. a server tag). Never double up.
      if (!text || row.querySelector('[data-slot="tab-label"]')) {
        timeEl?.remove()
        continue
      }

      const el = timeEl ?? document.createElement("span")
      if (!timeEl) el.className = TIME_CLASS
      if (el.textContent !== text) el.textContent = text
      const title = new Date(activity).toLocaleString()
      if (el.title !== title) el.title = title
      if (!timeEl) {
        // Mirror the host's tab label position: after the link, before actions.
        const link = row.querySelector<HTMLElement>('a[data-slot="tab-link"]')
        if (link?.nextElementSibling) link.nextElementSibling.before(el)
        else row.appendChild(el)
      }
    }
  }

  const apply = () => {
    if (!active()) {
      restore()
      return
    }

    const scroller = document.querySelector<HTMLElement>('[data-slot="vertical-tabs-scroll"]')
    if (!scroller) {
      restore()
      return
    }

    const rows = Array.from(scroller.querySelectorAll<HTMLElement>('[data-slot="titlebar-tab-item"]'))
    if (rows.length === 0) {
      restore()
      return
    }

    const { sessionInfo, projectInfo } = collect()
    applyTimes(rows, sessionInfo, prefs().sidebarTime)

    if (!prefs().sidebarGroups) {
      restoreGroups()
      return
    }

    // Rows sit in per-row wrappers, and the wrappers are the flex children we
    // can order. Walk up until the ancestor holds exactly one wrapper per row.
    const containsRow = (el: Element) => !!el.querySelector('[data-slot="titlebar-tab-item"]')
    let holder: HTMLElement | null = rows[0].parentElement
    while (holder && holder !== scroller) {
      if (Array.from(holder.children).filter(containsRow).length === rows.length) break
      holder = holder.parentElement
    }
    if (!holder || holder === scroller) {
      restore()
      return
    }
    const holderEl = holder
    const wrapperOf = (row: HTMLElement) => {
      let el: HTMLElement = row
      while (el.parentElement && el.parentElement !== holderEl) el = el.parentElement
      return el
    }

    const groups = new Map<string, Group>()
    const activityByRow = new Map<HTMLElement, number>()
    const indexByRow = new Map<HTMLElement, number>()

    rows.forEach((row, index) => {
      const sessionId = sessionIdOf(row)
      const info = sessionId ? sessionInfo.get(sessionId) : undefined
      const activity = sessionActivityTime(info) ?? 0
      activityByRow.set(row, activity)
      indexByRow.set(row, index)
      const project = info?.projectID ? projectInfo.get(info.projectID) : undefined
      const directory = info?.location?.directory ?? project?.worktree ?? project?.canonical
      const label = project?.name || basename(directory) || "Sessions"
      const key = info?.projectID || directory || sessionId || "sessions"
      const group = groups.get(key) ?? { key, label, rows: [], index, activity }
      group.rows.push(row)
      group.activity = Math.max(group.activity, activity)
      groups.set(key, group)
    })

    // The host keeps open tabs in chronological order (oldest first), so sort
    // both rows and groups by the last real conversation instead.
    const compareRows = (a: HTMLElement, b: HTMLElement) =>
      byRecentActivity(
        { activity: activityByRow.get(a) ?? 0, index: indexByRow.get(a) ?? 0 },
        { activity: activityByRow.get(b) ?? 0, index: indexByRow.get(b) ?? 0 },
      )
    for (const group of groups.values()) group.rows.sort(compareRows)
    const ordered = Array.from(groups.values()).sort(byRecentActivity)

    observer?.disconnect()
    try {
      for (const old of Array.from(scroller.querySelectorAll<HTMLElement>(`.${GROUP_CLASS}`))) old.remove()

      const toggleGroup = (key: string) => {
        if (collapsed.has(key)) collapsed.delete(key)
        else collapsed.add(key)
        saveCollapsed(collapsed)
        refresh()
      }

      let slot = 0
      for (const group of ordered) {
        if (ordered.length > 1) {
          const isCollapsed = collapsed.has(group.key)
          const header = document.createElement("div")
          header.className = GROUP_CLASS
          header.dataset.claudeGroup = group.key
          header.dataset.claudeExpanded = isCollapsed ? "false" : "true"
          header.setAttribute("role", "button")
          header.setAttribute("tabindex", "0")
          header.setAttribute("aria-expanded", String(!isCollapsed))
          header.innerHTML = CHEVRON_ICON + FOLDER_ICON + `<span class="${GROUP_NAME_CLASS}"></span>`
          const name = header.querySelector<HTMLElement>(`.${GROUP_NAME_CLASS}`)
          if (name) name.textContent = group.label
          header.title = isCollapsed ? `${group.label}（展开）` : `${group.label}（折叠）`
          header.style.order = String(slot * ORDER_STEP - Math.floor(ORDER_STEP / 2))
          header.addEventListener("click", (event) => {
            event.preventDefault()
            event.stopPropagation()
            toggleGroup(group.key)
          })
          header.addEventListener("keydown", (event) => {
            if (event.key !== "Enter" && event.key !== " ") return
            event.preventDefault()
            event.stopPropagation()
            toggleGroup(group.key)
          })
          holderEl.appendChild(header)
        }
        for (const row of group.rows) {
          const wrapper = wrapperOf(row)
          row.classList.add(ROW_CLASS)
          wrapper.dataset.claudeOrder = ""
          wrapper.style.order = String(slot * ORDER_STEP)
          if (collapsed.has(group.key)) wrapper.dataset.claudeCollapsed = ""
          else delete wrapper.dataset.claudeCollapsed
          slot++
        }
      }
    } finally {
      observer?.observe(document.body, { childList: true, subtree: true })
    }
  }

  const refresh = () => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      apply()
    })
  }

  const isSidebarNode = (node: Node) => {
    const el = node instanceof Element ? node : node.parentElement
    if (!el) return false
    if (el.closest('[data-slot="vertical-tabs-sidebar"]')) return true
    return !!el.querySelector?.('[data-slot="vertical-tabs-sidebar"]')
  }

  observer = new MutationObserver((mutations) => {
    if (mutations.some((mutation) => isSidebarNode(mutation.target))) refresh()
  })
  observer.observe(document.body, { childList: true, subtree: true })
  const clock = window.setInterval(() => refresh(), 60_000)

  // The sidebar can mount after the plugin; try once now and again on the next
  // frame, then let the observer take over.
  apply()
  refresh()

  return {
    refresh,
    destroy: () => {
      window.clearInterval(clock)
      observer?.disconnect()
      observer = null
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      restore()
    },
  }
}
