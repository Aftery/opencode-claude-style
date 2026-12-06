import { createEffect, onCleanup } from "solid-js"
import type { Prefs } from "./prefs"

/**
 * A miniature map of the conversation, docked to the edge of the chat panel.
 *
 * Every point is one user message, and the point count comes from the same
 * API call the metrics pill uses (`client.session.context()`, filtered to
 * `type === "user"`) — not from scanning the DOM. The host lazy-loads older
 * messages, so the DOM only ever contains the ones currently scrolled near;
 * counting DOM nodes undercounts a long conversation and loses points the
 * moment you scroll away. The API list is the full, stable truth; the DOM is
 * only consulted to find where a given message id currently renders (if at
 * all) so it can be scrolled into view.
 *
 * With more than WINDOW_THRESHOLD user messages the map keeps a fixed
 * window of WINDOW_SIZE points centred on the message currently in view (7
 * before, 7 after), so the strip never grows past a comfortable size.
 *
 * Clicking a point scrolls the conversation so that message sits flush at
 * the top of the viewport and flashes briefly. If the message is not in the
 * DOM yet (lazy-loaded, not reached), the strip scrolls the panel to the top
 * repeatedly to make the host load older messages, retrying until the
 * target appears or a retry budget runs out.
 */

type Ctx = any
type Persisted = { value: Prefs }

/** Below this many user messages, show every point (no windowing). */
const WINDOW_THRESHOLD = 15
/** Points shown around the current one once above the threshold: 7 before, the current one, 7 after. */
const WINDOW_SIZE = 15
const HOST_CLASS = "claude-style-minimap"
const DOT_CLASS = "claude-style-minimap-dot"
const FLASH_CLASS = "claude-style-minimap-flash"
const FLASH_MS = 1200
/** How long a click keeps ownership of the dot before scrolling takes over. */
const CLICK_HOLD_MS = 4000

/**
 * Candidate ways to find a user message's DOM node, most specific first.
 * The host names them inconsistently between builds, so each is tried in
 * order and the first one that actually matches an id we are looking for
 * wins. Unlike the old discovery pass, these are only used to locate a
 * specific known id — never to invent the point count.
 */
const CANDIDATE_SELECTORS = [
  '[data-component="user-message"]',
  '[data-slot="user-message-body"]',
  '[data-slot="user-message-text"]',
  '[data-timeline-part-id]',
]

type UserMessage = {
  id: string
  text: string
}

/** The message id carried by a node, e.g. "msg_abc:text:0" -> "msg_abc". */
function messageIdOf(el: Element): string | undefined {
  const part = el.getAttribute("data-timeline-part-id")
  if (part) {
    const id = part.split(":")[0]
    if (id) return id
  }
  const idAttr = el.getAttribute("id")
  if (idAttr) {
    const id = idAttr.split("-")[0]
    if (id) return id
  }
  return undefined
}

/**
 * Walk up from a matched node to the element that represents the whole
 * message, so scrolling lands on the message rather than on a text run.
 */
function resolveAnchor(node: HTMLElement): HTMLElement {
  let el: HTMLElement | null = node
  while (el) {
    if (el.hasAttribute("data-timeline-part-id")) return el
    const idAttr = el.getAttribute("id")
    if (idAttr && /^[a-z]+_/.test(idAttr)) return el
    el = el.parentElement
  }
  return node
}

/**
 * Scan the DOM once and build an id -> element map for every user message
 * node currently rendered, across all candidate selectors. Only entries
 * whose id is in `knownIds` are kept, so an assistant message or tool call
 * picked up by the generic selector can never be mistaken for a user one.
 */
function scanRenderedNodes(knownIds: Set<string>): Map<string, HTMLElement> {
  const found = new Map<string, HTMLElement>()
  for (const sel of CANDIDATE_SELECTORS) {
    const nodes = document.querySelectorAll<HTMLElement>(sel)
    for (const node of nodes) {
      const anchor = resolveAnchor(node)
      const id = messageIdOf(anchor)
      if (id && knownIds.has(id) && !found.has(id)) found.set(id, anchor)
    }
  }
  return found
}

/** The scrollable ancestor of the message list. */
function findScroller(start: Element | null): HTMLElement | null {
  let el = start
  while (el && el !== document.body) {
    if (el instanceof HTMLElement) {
      const style = getComputedStyle(el)
      const scrollable = style.overflowY === "auto" || style.overflowY === "scroll"
      if (scrollable && el.scrollHeight > el.clientHeight) return el
    }
    el = el.parentElement
  }
  return null
}

export function mountMinimap(ctx: Ctx, prefs: Persisted, isOurs: () => boolean) {
  let host: HTMLDivElement | null = null
  let track: HTMLDivElement | null = null
  let poll: ReturnType<typeof setInterval> | undefined
  let frame = 0
  let disposed = false

  let scroller: HTMLElement | null = null
  let scrollHandler: (() => void) | null = null
  let resizeHandler: (() => void) | null = null

  /** Full, API-sourced list of user messages for the current session — the
   *  single source of truth for the point count. */
  let userMessages: UserMessage[] = []
  /** id -> rendered DOM node, for whichever user messages are currently in
   *  the DOM (lazy-loaded; usually a subset of userMessages). */
  let rendered: Map<string, HTMLElement> = new Map()
  let currentId: string | undefined
  let clickedId: string | undefined
  let clickedAt = 0
  let renderedHtml = ""

  const destroyDom = () => {
    host?.remove()
    host = null
    track = null
    renderedHtml = ""
  }

  const ensureDom = (): boolean => {
    if (disposed) return false
    if (prefs.value.minimap === false || !isOurs()) {
      if (host) destroyDom()
      return false
    }
    const panel = document.querySelector('[data-slot="session-chat-panel"]')
    if (!panel) {
      if (host) destroyDom()
      return false
    }
    // The strip lives on document.body: a fixed-position element inside the
    // chat panel would be positioned against a transformed ancestor instead
    // of the viewport, and the panel's overflow would clip it.
    if (host?.isConnected && host.parentElement === document.body) return true

    destroyDom()
    host = document.createElement("div")
    host.className = HOST_CLASS
    track = document.createElement("div")
    track.className = `${HOST_CLASS}-track`
    host.append(track)
    document.body.appendChild(host)
    return true
  }

  /**
   * The message being read: the last user message whose rendered node is at
   * or above the top of the viewport (i.e. the turn currently in view).
   * Falls back to the last user message when nothing is resolved yet.
   */
  const currentIndex = (): number => {
    let best = -1
    for (let i = 0; i < userMessages.length; i++) {
      const el = rendered.get(userMessages[i].id)
      if (el && el.getBoundingClientRect().top <= 80) best = i
    }
    if (best >= 0) return best
    // Nothing rendered is above the fold (e.g. only earlier messages are on
    // screen): fall back to the topmost rendered message, else the last one.
    for (let i = 0; i < userMessages.length; i++) {
      if (rendered.has(userMessages[i].id)) return i
    }
    return userMessages.length - 1
  }

  /**
   * The visible window: at most WINDOW_SIZE points around the current one
   * (7 before, current, 7 after), once there are more than WINDOW_THRESHOLD
   * user messages. Below the threshold every point is shown.
   */
  const windowOf = (current: number): { start: number; end: number } => {
    const total = userMessages.length
    if (total <= WINDOW_THRESHOLD) return { start: 0, end: total }
    const focus = current >= 0 ? current : total - 1
    const half = Math.floor(WINDOW_SIZE / 2)
    let start = focus - half
    if (start < 0) start = 0
    if (start > total - WINDOW_SIZE) start = total - WINDOW_SIZE
    return { start, end: start + WINDOW_SIZE }
  }

  /** Position the strip just inside the left edge of the chat panel. */
  const position = () => {
    if (!host) return
    const panel = document.querySelector('[data-slot="session-chat-panel"]')
    if (!panel) return
    const rect = panel.getBoundingClientRect()

    // Sit just INSIDE the panel's own left edge, never outside it. Placing
    // the strip outside the panel (panel.left - offset) was tried twice —
    // first with a hardcoded 14px, then with the shell's real inline inset
    // (8px) — and both still landed on top of whatever sits to the left of
    // the panel (the sidebar), because that space belongs to the sidebar,
    // not to this panel, and its width is not something this code controls
    // or can predict. Staying inside the panel's own box is the only
    // placement that cannot collide with a neighboring container.
    const top = Math.max(8, rect.top + 8)
    const bottom = Math.min(window.innerHeight - 8, rect.bottom - 8)
    if (bottom <= top) {
      host.style.display = "none"
      return
    }
    host.style.display = ""
    host.style.left = `${Math.round(rect.left + 6)}px`
    host.style.top = `${Math.round(top)}px`
    host.style.height = `${Math.round(bottom - top)}px`
  }

  const render = () => {
    if (!host || !track) return
    // Diagnostics: lets the strip be inspected from devtools without guessing.
    host.dataset.count = String(userMessages.length)
    host.dataset.renderedCount = String(rendered.size)
    if (userMessages.length === 0) {
      track.innerHTML = ""
      renderedHtml = ""
      host.style.display = "none"
      return
    }

    const curIdx = currentIndex()
    if (curIdx >= 0) {
      // A click owns the dot until the user scrolls to a different message.
      const clickedIdx = clickedId ? userMessages.findIndex((m) => m.id === clickedId) : -1
      if (clickedIdx < 0 || Date.now() - clickedAt > CLICK_HOLD_MS) {
        clickedId = undefined
        currentId = userMessages[curIdx]?.id
      } else {
        currentId = clickedId
      }
    }
    const focusIdx = currentId ? userMessages.findIndex((m) => m.id === currentId) : curIdx

    const { start, end } = windowOf(focusIdx)
    const slice = userMessages.slice(start, end)

    const html: string[] = []
    for (const msg of slice) {
      const isCurrent = msg.id === currentId
      const label = msg.text || msg.id
      html.push(
        `<button type="button" class="${DOT_CLASS}" data-id="${escapeAttr(msg.id)}"` +
          `${isCurrent ? ' data-current="true"' : ""} aria-label="${escapeAttr(label)}"` +
          ` title="${escapeAttr(label)}"></button>`,
      )
    }
    const next = html.join("")
    // Only touch the DOM when the markup actually changed: rebuilding it on
    // every poll would drop hover states and make the strip flicker.
    if (next !== renderedHtml) {
      renderedHtml = next
      track.innerHTML = next
      for (const dot of Array.from(track.querySelectorAll<HTMLElement>(`.${DOT_CLASS}`))) {
        dot.addEventListener("click", () => jumpTo(dot.getAttribute("data-id") ?? ""))
      }
    }
    position()
  }

  const flash = (node: HTMLElement) => {
    // Flash the message body rather than the full-width wrapper so the
    // highlight stays tight around the text.
    const target = node.querySelector<HTMLElement>('[data-slot="user-message-body"]') ?? node
    target.classList.remove(FLASH_CLASS)
    // Force a reflow so the animation restarts on a repeated click.
    void target.offsetHeight
    target.classList.add(FLASH_CLASS)
    window.setTimeout(() => target.classList.remove(FLASH_CLASS), FLASH_MS)
  }

  let previewEl: HTMLDivElement | null = null
  let previewHideTimer: number | undefined

  const hidePreview = () => {
    if (previewHideTimer) {
      window.clearTimeout(previewHideTimer)
      previewHideTimer = undefined
    }
    previewEl?.remove()
    previewEl = null
  }

  /**
   * The target message is not in the DOM (lazy-loaded, scrolled away from).
   * Measured directly: nudging a DOM node into view with scrollIntoView does
   * not make the host's virtualized list load older messages (confirmed by
   * probing it — before/after counts stayed identical), so there is no DOM
   * trick to reach it. Show its text instead of pretending to jump to it.
   */
  const showPreview = (msg: UserMessage) => {
    hidePreview()
    previewEl = document.createElement("div")
    previewEl.className = `${HOST_CLASS}-preview`
    const text = msg.text || msg.id
    previewEl.innerHTML =
      `<div class="${HOST_CLASS}-preview-label">未加载到视图的消息</div>` +
      `<div class="${HOST_CLASS}-preview-text">${escapeAttr(text)}</div>`
    document.body.append(previewEl)
    if (host) {
      const hostRect = host.getBoundingClientRect()
      previewEl.style.left = `${Math.round(hostRect.right + 10)}px`
      previewEl.style.top = `${Math.round(hostRect.top)}px`
    }
    previewHideTimer = window.setTimeout(hidePreview, 3200)
  }

  const jumpTo = (id: string) => {
    if (!id) return
    const el = rendered.get(id)
    if (el) {
      hidePreview()
      clickedId = id
      clickedAt = Date.now()
      currentId = id
      el.scrollIntoView({ block: "start", behavior: "smooth" })
      flash(el)
      render()
      return
    }
    // Not rendered yet: the host's lazy-loaded list has no DOM-level hook to
    // force it to load this message (see showPreview's note above), so there
    // is nothing to scroll to. Show what the message said instead.
    const msg = userMessages.find((m) => m.id === id)
    if (msg) showPreview(msg)
  }

  const refresh = () => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      if (disposed) return
      if (!ensureDom()) return
      rendered = scanRenderedNodes(new Set(userMessages.map((m) => m.id)))
      render()
    })
  }

  /** Read the full message list from the API — the single source of truth
   *  for which messages exist and how many of them are the user's, exactly
   *  as the metrics pill's "turn N" counter does (same endpoint, same
   *  `type === "user"` filter), so the two numbers always agree. */
  const readUserMessages = async () => {
    try {
      const session = ctx.sessions.current()
      const client = session?.server?.client ?? ctx.client
      if (!session?.id || !client) return
      const ctxRes = await client.session.context({ sessionID: session.id })
      const raw: any = ctxRes
      const msgs: any[] = (Array.isArray(raw) ? raw : (raw?.data ?? raw?.messages ?? [])) as any[]
      const next: UserMessage[] = []
      for (const m of msgs) {
        if (m?.type !== "user" || typeof m.id !== "string") continue
        const text = typeof m?.metadata?.displayText === "string" ? m.metadata.displayText : typeof m?.text === "string" ? m.text : ""
        next.push({ id: m.id, text: text.trim().replace(/\s+/g, " ").slice(0, 80) })
      }
      const changed = next.length !== userMessages.length || next.some((m, i) => m.id !== userMessages[i]?.id)
      if (changed) {
        userMessages = next
        // The list arrived after the first paint (or changed, e.g. a new
        // message sent): redraw without waiting for the next poll.
        refresh()
      }
    } catch {
      // The API is optional here: without it the strip simply stays empty
      // until the next poll succeeds — there is no DOM-only fallback left,
      // because the DOM alone cannot tell a user message from an assistant
      // one reliably (see history: that ambiguity is what caused dots to
      // jump to assistant replies).
    }
  }

  /** Follow the scroll so the filled dot tracks what the user is reading. */
  const watchScroll = () => {
    const panel = document.querySelector('[data-slot="session-chat-panel"]')
    const next = findScroller(panel)
    if (next === scroller) return
    if (scrollHandler && scroller) scroller.removeEventListener("scroll", scrollHandler)
    scroller = next
    scrollHandler = null
    if (!scroller) return
    scrollHandler = () => {
      if (clickedId && Date.now() - clickedAt > CLICK_HOLD_MS) clickedId = undefined
      refresh()
    }
    scroller.addEventListener("scroll", scrollHandler, { passive: true })
  }

  const detach = () => {
    if (scrollHandler && scroller) scroller.removeEventListener("scroll", scrollHandler)
    scrollHandler = null
    scroller = null
    if (resizeHandler) window.removeEventListener("resize", resizeHandler)
    resizeHandler = null
    hidePreview()
  }

  createEffect(() => {
    const session = ctx.sessions.current()
    const on = prefs.value.minimap !== false && isOurs()
    if (disposed) return
    if (!on || !session?.id) {
      detach()
      destroyDom()
      if (poll) {
        clearInterval(poll)
        poll = undefined
      }
      return
    }
    if (!ensureDom()) return
    watchScroll()
    if (!resizeHandler) {
      resizeHandler = () => position()
      window.addEventListener("resize", resizeHandler)
    }
    void readUserMessages()
    refresh()
    if (!poll) poll = setInterval(() => { void readUserMessages(); refresh() }, 1500)
    onCleanup(() => {
      if (poll) {
        clearInterval(poll)
        poll = undefined
      }
    })
  })

  const destroy = () => {
    disposed = true
    if (poll) clearInterval(poll)
    poll = undefined
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    detach()
    destroyDom()
  }

  onCleanup(destroy)

  return { destroy }
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}
