import { createEffect, onCleanup } from "solid-js"
import type { Prefs } from "./prefs"

type Ctx = any
type Persisted = { value: Prefs }

type Msg = {
  type: string
  time?: { created?: number; firstToken?: number; streamed?: number; completed?: number }
  tokens?: { input?: number; output?: number; reasoning?: number; cache?: { read?: number; write?: number } }
  cost?: number
  model?: { providerID?: string; id?: string }
  content?: { type: string }[]
}

export function mountMetrics(ctx: Ctx, prefs: Persisted, isOurs: () => boolean) {
  let host: HTMLDivElement | null = null
  let pillEl: HTMLDivElement | null = null
  let cardEl: HTMLDivElement | null = null
  let anchorEl: Element | null = null
  let poll: ReturnType<typeof setInterval> | undefined
  let hideTimer: number | undefined
  let disposed = false
  const limitCache = new Map<string, { value: number | undefined; at: number }>()

  const fmtK = (n: number) => {
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "m"
    if (n >= 1000) return (n / 1000).toFixed(n >= 100_000 ? 0 : 1) + "k"
    return String(Math.round(n))
  }
  const fmtS = (s: number) => (s >= 10 ? Math.round(s) + "s" : s.toFixed(1) + "s")
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;")

  function destroyDom() {
    host?.remove()
    // The card is appended to document.body (not to host), so removing host
    // alone leaves orphaned cards behind. On every re-mount those stale cards
    // stack up and overlap the fresh one (bug: "card overlap").
    cardEl?.remove()
    host = null
    pillEl = null
    cardEl = null
    anchorEl = null
  }

  function ensureDom(): boolean {
    if (disposed) return false
    const morph = document.querySelector('[data-slot="composer-morph"]')
    const inSession = document.querySelector('[data-slot="session-chat-panel"]')
    if (!morph || !inSession) {
      if (host) destroyDom()
      return false
    }
    if (anchorEl === morph && host?.isConnected) return true
    destroyDom()
    host = document.createElement("div")
    host.className = "claude-style-metrics"
    pillEl = document.createElement("div")
    pillEl.className = "claude-style-metrics-pill"
    pillEl.innerHTML = `<span class="claude-style-metrics-ring"></span><span class="claude-style-metrics-text">—</span>`
    cardEl = document.createElement("div")
    cardEl.className = "claude-style-metrics-card"
    cardEl.style.display = "none"
    document.body.append(cardEl)
    host.append(pillEl)
    morph.append(host)
    anchorEl = morph
    pillEl.addEventListener("mouseenter", showCard)
    pillEl.addEventListener("mouseleave", scheduleHide)
    cardEl.addEventListener("mouseenter", () => window.clearTimeout(hideTimer))
    cardEl.addEventListener("mouseleave", scheduleHide)
    return true
  }

  function scheduleHide() {
    window.clearTimeout(hideTimer)
    hideTimer = window.setTimeout(hideCard, 280)
  }

  function hideCard() {
    if (cardEl) cardEl.style.display = "none"
  }

  function showCard() {
    if (!cardEl || !pillEl) return
    cardEl.style.display = "block"
    const pr = pillEl.getBoundingClientRect()
    const cr = cardEl.getBoundingClientRect()
    let left = pr.left + pr.width / 2 - cr.width / 2
    left = Math.max(12, Math.min(left, window.innerWidth - cr.width - 12))
    let top = pr.top - cr.height - 10
    if (top < 12) top = pr.bottom + 10
    cardEl.style.left = `${Math.round(left)}px`
    cardEl.style.top = `${Math.round(top)}px`
  }

  // While a turn is generating there may be no assistant message yet (or it
  // has zero output tokens). Instead of leaving the hover card empty/collapsed,
  // render a full skeleton so hovering always shows the complete layout with
  // placeholders. Later refreshes replace it with real values.
  function renderSkeleton() {
    if (!cardEl || cardEl.style.display === "none") return
    const d = "—"
    cardEl.innerHTML = `
      <div class="csm-hdr"><b>当前轮次</b><span>${esc("生成中，等待数据…")}</span></div>
      <div class="csm-sec">${esc("生成速度")}</div>
      <div class="csm-row"><span>${esc("流式")}</span><b>${d}</b></div>
      <div class="csm-row"><span>${esc("端到端")}</span><b>${d}</b></div>
      <div class="csm-sec">${esc("响应耗时")}</div>
      <div class="csm-row"><span>TTFT</span><b>${d}</b></div>
      <div class="csm-row"><span>${esc("流式")}</span><b>${d}</b></div>
      <div class="csm-row"><span>${esc("总计")}</span><b>${d}</b></div>
      <div class="csm-sec">${esc("本轮净增")}</div>
      <div class="csm-row"><span>+0 tokens</span><b></b></div>
      <div class="csm-sec">${esc("输出比例")}</div>
      <div class="csm-ratio">
        <span class="csm-ratio-left">${esc("思考链")} —%</span>
        <span class="csm-bar"><span class="csm-bar-think" style="width:0%"></span></span>
        <span class="csm-ratio-right">${esc("正文/工具")} —%</span>
      </div>
      <div class="csm-hdr csm-hdr-2"><b>${esc("会话总计")}</b><span>${d}</span></div>
      <div class="csm-ctx">
        <div class="csm-ctx-bar"><span style="width:0%"></span></div>
        <div class="csm-ctx-meta"><b>${d}</b></div>
      </div>
    `
    showCard()
  }

  function setPill(text: string, working: boolean) {
    if (!pillEl) return
    const textEl = pillEl.querySelector(".claude-style-metrics-text")
    if (textEl) textEl.textContent = text
    pillEl.dataset.working = working ? "true" : "false"
  }

  async function modelLimit(client: any, directory: string, ref: { providerID?: string; id?: string } | undefined) {
    const key = `${directory}/${ref?.providerID ?? ""}/${ref?.id ?? ""}`
    const hit = limitCache.get(key)
    if (hit && Date.now() - hit.at < 60_000) return hit.value
    try {
      const res = await client.model.list({ location: directory })
      const rawList: any = res
      const items: any[] = (Array.isArray(rawList) ? rawList : (rawList?.data ?? [])) as any[]
      const found = items.find(
        (item: any) =>
          (item.modelID ?? item.id) === (ref?.id ?? "") && (item.providerID ?? "") === (ref?.providerID ?? ""),
      )
      const info = found?.model ?? found
      const limit = info?.limit?.context
      const value = typeof limit === "number" && limit > 0 ? limit : undefined
      limitCache.set(key, { value, at: Date.now() })
      return value
    } catch {
      limitCache.set(key, { value: undefined, at: Date.now() })
      return undefined
    }
  }

  async function refresh() {
    if (disposed) return
    if (!prefs.value.metricsPill || !isOurs()) {
      destroyDom()
      return
    }
    if (!ensureDom()) return
    const session = ctx.sessions.current()
    const client = session?.server?.client ?? ctx.client
    if (!session?.id || !client) {
      setPill("—", false)
      if (cardEl) cardEl.style.display = "none"
      return
    }
    try {
      const ctxRes = await client.session.context({ sessionID: session.id })
      const raw: any = ctxRes
      const msgs: Msg[] = (Array.isArray(raw) ? raw : (raw?.data ?? raw?.messages ?? [])) as Msg[]
      const assistants = msgs.filter((m) => m.type === "assistant")
      const users = msgs.filter((m) => m.type === "user")
      let calls = 0
      for (const a of assistants) for (const part of a.content ?? []) if (part.type === "tool") calls++

      const last = assistants.at(-1)
      if (!last) {
        setPill(users.length > 0 ? "生成中…" : "—", users.length > 0)
        renderSkeleton()
        return
      }

      const t = last.tokens ?? {}
      const input = t.input ?? 0
      const output = t.output ?? 0
      const reasoning = t.reasoning ?? 0
      const read = t.cache?.read ?? 0
      const write = t.cache?.write ?? 0

      const now = Date.now()
      const created = last.time?.created ?? now
      const completed = last.time?.completed
      const working = completed === undefined
      if (working && output === 0 && reasoning === 0) {
        setPill("生成中…", true)
        renderSkeleton()
        return
      }
      const end = completed ?? now
      const durTotal = Math.max(0, (end - created) / 1000)
      const ttft = last.time?.firstToken ? (last.time.firstToken - created) / 1000 : undefined
      const streamEnd = last.time?.streamed ?? end
      const durStream = last.time?.firstToken ? Math.max(0, (streamEnd - last.time.firstToken) / 1000) : durTotal
      // A near-zero stream window (e.g. a provider that stamps firstToken and
      // streamed at the same instant) makes output/durStream explode — the
      // reported 11285 tok/s case. Require a minimum window and a sane ceiling,
      // otherwise fall back to end-to-end speed in the pill.
      const saneTps = (n: number) => (Number.isFinite(n) && n < 5000 ? n : undefined)
      const streamWindowOk = durStream >= 0.5
      const tpsStream = streamWindowOk ? saneTps(output / durStream) : undefined
      const tpsE2E = durTotal > 0 ? saneTps(output / durTotal) : undefined
      const cacheRate = input + read > 0 ? read / (input + read) : undefined
      const ctxTokens = input + read + write
      const netGain = output + reasoning
      const thinkRatio = output + reasoning > 0 ? reasoning / (output + reasoning) : undefined

      const totalDur =
        assistants.reduce((sum, a) => sum + ((a.time?.completed ?? Date.now()) - (a.time?.created ?? 0)), 0) / 1000

      const cacheRates: number[] = []
      for (const a of assistants) {
        const at = a.tokens ?? {}
        const ain = at.input ?? 0
        const aread = at.cache?.read ?? 0
        if (ain + aread > 0) cacheRates.push(aread / (ain + aread))
      }
      const avgCache = cacheRates.length
        ? cacheRates.reduce((s, v) => s + v, 0) / cacheRates.length
        : undefined

      const limit = working ? undefined : await modelLimit(client, session.directory, last.model)

      const speed = tpsStream !== undefined ? `${tpsStream.toFixed(1)} tok/s` : tpsE2E !== undefined ? `${tpsE2E.toFixed(1)} tok/s` : "—"
      const ttftText = ttft !== undefined ? `TTFT ${fmtS(ttft)}` : "TTFT —"
      setPill(`${speed} · ${ttftText}`, working)

      if (cardEl && cardEl.style.display !== "none") {
        const ctxPct = limit ? Math.min(100, Math.round((ctxTokens / limit) * 100)) : undefined
        const thinkPct = thinkRatio !== undefined ? Math.round(thinkRatio * 100) : undefined
        const thinkWidth = thinkPct ?? 0
        cardEl.innerHTML = `
          <div class="csm-hdr">
            <b>当前轮次</b>
            <span>第${users.length}轮 · 总${assistants.length}步 · 共耗时${fmtS(totalDur)}</span>
          </div>
          <div class="csm-sec">${esc("生成速度")}</div>
          <div class="csm-row"><span>${esc("流式")}</span><b>${tpsStream !== undefined ? tpsStream.toFixed(1) + " tok/s" : "—"}</b></div>
          <div class="csm-row"><span>${esc("端到端")}</span><b>${tpsE2E !== undefined ? tpsE2E.toFixed(1) + " tok/s" : "—"}</b></div>
          <div class="csm-sec">${esc("响应耗时")}</div>
          <div class="csm-row"><span>TTFT</span><b>${ttft !== undefined ? fmtS(ttft) : "—"}</b></div>
          <div class="csm-row"><span>${esc("流式")}</span><b>${streamWindowOk ? fmtS(durStream) : "—"}</b></div>
          <div class="csm-row"><span>${esc("总计")}</span><b>${fmtS(durTotal)}</b></div>
          <div class="csm-sec">${esc("本轮净增")}</div>
          <div class="csm-row"><span>+${fmtK(netGain)} tokens</span><b>${cacheRate !== undefined ? `${esc("缓存率")} ${(cacheRate * 100).toFixed(1)}%` : ""}</b></div>
          <div class="csm-sec">${esc("输出比例")}</div>
          <div class="csm-ratio">
            <span class="csm-ratio-left">${esc("思考链")} ${thinkPct ?? "—"}%</span>
            <span class="csm-bar"><span class="csm-bar-think" style="width:${thinkWidth}%"></span></span>
            <span class="csm-ratio-right">${esc("正文/工具")} ${thinkPct !== undefined ? 100 - thinkPct : "—"}%</span>
          </div>
          <div class="csm-hdr csm-hdr-2">
            <b>${esc("会话总计")}</b>
            <span>${users.length} ${esc("轮提问")} / ${calls} ${esc("次调用")}</span>
          </div>
          <div class="csm-ctx">
            <div class="csm-ctx-bar"><span style="width:${ctxPct ?? 0}%"></span></div>
            <div class="csm-ctx-meta">
              <b>${fmtK(ctxTokens)}${limit ? "/" + fmtK(limit) : ""}${ctxPct !== undefined ? ` (${ctxPct}%)` : ""}</b>
              ${avgCache !== undefined ? `<span>${esc("全轮次平均缓存")} ${(avgCache * 100).toFixed(1)}%</span>` : ""}
            </div>
          </div>
        `
        showCard()
      }
    } catch {
      setPill("—", false)
    }
  }

  createEffect(() => {
    const session = ctx.sessions.current()
    const on = prefs.value.metricsPill && isOurs()
    if (disposed) return
    if (!on || !session?.id) {
      destroyDom()
      if (poll) {
        clearInterval(poll)
        poll = undefined
      }
      return
    }
    ensureDom()
    void refresh()
    if (!poll) poll = setInterval(() => void refresh(), 2000)
    onCleanup(() => {
      if (poll) {
        clearInterval(poll)
        poll = undefined
      }
    })
  })

  onCleanup(() => {
    disposed = true
    if (poll) clearInterval(poll)
    destroyDom()
  })
}
