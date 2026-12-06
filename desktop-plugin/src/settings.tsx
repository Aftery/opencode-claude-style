import { For, Show, createMemo, createSignal } from "solid-js"
import type { JSX } from "solid-js"
import type { Prefs } from "./prefs"
import themesJson from "./themes.generated.json"

type Theme = {
  id: string
  name: string
  light?: { v2Overrides?: Record<string, string> }
  dark?: { v2Overrides?: Record<string, string> }
}

type Persisted = {
  value: Prefs
  update(mutate: (draft: Prefs) => void): void
  set(next: Prefs): void
}

type Ctx = any

const themes = themesJson as Theme[]
const isZh = () => (document.documentElement.lang || "").toLowerCase().startsWith("zh")
const L = (zh: string, en: string) => (isZh() ? zh : en)

function swatch(id: string, key: string) {
  const theme = themes.find((t) => t.id === id)
  return theme?.light?.v2Overrides?.[key] ?? theme?.dark?.v2Overrides?.[key] ?? "#999999"
}

function Segment<T extends string>(props: {
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div class="claude-style-segment" role="group">
      <For each={props.options}>
        {(option) => (
          <button
            type="button"
            class="claude-style-segment-item"
            data-active={props.value === option.value}
            onClick={() => props.onChange(option.value)}
          >
            {option.label}
          </button>
        )}
      </For>
    </div>
  )
}

function PreviewCard(props: {
  active: boolean
  label: string
  description?: string
  onClick: () => void
  children?: JSX.Element
}) {
  return (
    <button
      type="button"
      class="claude-style-preview-card"
      data-active={props.active}
      onClick={props.onClick}
    >
      <span class="claude-style-preview-art">{props.children}</span>
      <span class="claude-style-preview-label">{props.label}</span>
      <Show when={props.description}>
        <span class="claude-style-preview-note">{props.description}</span>
      </Show>
    </button>
  )
}

function PaletteCard(props: {
  ctx: Ctx
  id: string
  name: string
  active: boolean
  onSelect: (id: string) => void
}) {
  return (
    <button
      type="button"
      class="claude-style-palette-card"
      data-active={props.active}
      onClick={() => props.onSelect(props.id)}
    >
      <span class="claude-style-swatches">
        <span style={{ background: swatch(props.id, "v2-text-text-accent") }} />
        <span style={{ background: swatch(props.id, "v2-background-bg-deep") }} />
        <span style={{ background: swatch(props.id, "v2-text-text-base") }} />
        <span style={{ background: swatch(props.id, "v2-text-text-code-accent") }} />
        <span style={{ background: swatch(props.id, "v2-text-text-code-path") }} />
      </span>
      <span class="claude-style-preview-label">{props.name}</span>
    </button>
  )
}

export function SettingsView(props: {
  ctx: Ctx
  prefs: Persisted
  theme: () => string
  setTheme: (id: string) => void
  scheme: () => string
  setScheme: (scheme: "system" | "light" | "dark") => void
}) {
  const ctx = props.ctx
  const prefs = props.prefs
  const [tab, setTab] = createSignal<"general" | "appearance" | "main" | "sidebar" | "motion">("general")

  const tabs = [
    { id: "general" as const, label: L("通用", "General") },
    { id: "appearance" as const, label: L("外观", "Appearance") },
    { id: "main" as const, label: L("主窗口", "Main window") },
    { id: "sidebar" as const, label: L("侧栏", "Sidebar") },
    { id: "motion" as const, label: L("动效", "Motion") },
  ]

  const themeId = (id: string) => `${ctx.id}:${id}`
  const isTheme = (id: string) => props.theme() === themeId(id)

  const brandCards = [
    { id: "claude-style", name: "Claude" },
    { id: "deepseek-style", name: "DeepSeek" },
  ]

  const mascots = [
    { value: "none" as const, glyph: "—", label: L("关闭", "Off") },
    { value: "clawd" as const, glyph: "🦀", label: "Clawd" },
    { value: "deepy" as const, glyph: "🐋", label: "Deepy" },
    { value: "whale" as const, glyph: "🧜", label: L("鲸娘", "Whale girl") },
  ]

  const write = (mutate: (draft: Prefs) => void) => prefs.update(mutate)

  return (
    <ctx.ui.SettingsLayout
      title="Claude Style"
      description={L(
        "Claude Code Desktop 风格主题、排版与动效。",
        "Claude Code Desktop styling for OpenCode: colour, type, layout and motion.",
      )}
    >
      <div class="claude-style-tabs" role="tablist">
        <For each={tabs}>
          {(item) => (
            <button
              type="button"
              role="tab"
              aria-selected={tab() === item.id}
              class="claude-style-tab"
              data-active={tab() === item.id}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          )}
        </For>
      </div>

      <Show when={tab() === "general"}>
        <ctx.ui.SettingsSection title={L("主题风格", "Theme style")}>
          <ctx.ui.SettingsRow
            id="claude-style-brand"
            title={L("品牌与默认配色", "Brand and default colours")}
            description={L("选择 Claude 或 DeepSeek 品牌色系。", "Pick the Claude or DeepSeek colour family.")}
          >
            <div class="claude-style-brand-grid">
              <For each={brandCards}>
                {(brand) => (
                  <button
                    type="button"
                    class="claude-style-brand-card"
                    data-active={isTheme(brand.id)}
                    onClick={() => props.setTheme(themeId(brand.id))}
                  >
                    <span class="claude-style-brand-name">{brand.name}</span>
                    <span class="claude-style-swatches">
                      <span style={{ background: swatch(brand.id, "v2-text-text-accent") }} />
                      <span style={{ background: swatch(brand.id, "v2-background-bg-deep") }} />
                      <span style={{ background: swatch(brand.id, "v2-text-text-base") }} />
                      <span style={{ background: swatch(brand.id, "v2-text-text-code-path") }} />
                    </span>
                  </button>
                )}
              </For>
            </div>
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-scheme"
            title={L("配色方案", "Colour scheme")}
            description={L("浅色、深色或跟随系统。", "Light, dark, or follow the system.")}
          >
            <Segment
              value={props.scheme()}
              options={[
                { value: "system", label: L("系统", "System") },
                { value: "light", label: L("浅色", "Light") },
                { value: "dark", label: L("深色", "Dark") },
              ]}
              onChange={props.setScheme}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-username"
            title={L("用户名", "Username")}
            description={L("显示在首页欢迎语中。", "Shown in the home greeting.")}
          >
            <ctx.ui.TextInput
              label={L("用户名", "Username")}
              value={prefs.value.username}
              placeholder={L("自动获取", "Auto-detect")}
              onInput={(value: string) => write((draft) => { draft.username = value })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-greeting"
            title={L("首页标题", "Home title")}
            description={L("新会话页的字标或问候语。", "The wordmark or greeting on the new-session page.")}
          >
            <ctx.ui.TextInput
              label={L("首页标题", "Home title")}
              value={prefs.value.greeting}
              placeholder="OpenCode"
              onInput={(value: string) => write((draft) => { draft.greeting = value })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-zoom"
            title={L("页面缩放", "Page zoom")}
            description={L("控制整个窗口的显示比例。", "Scale the whole window.")}
          >
            <div class="claude-style-range">
              <input
                type="range"
                min="80"
                max="125"
                step="5"
                value={prefs.value.pageZoom}
                onInput={(event) => write((draft) => { draft.pageZoom = Number(event.currentTarget.value) })}
              />
              <span>{prefs.value.pageZoom}%</span>
            </div>
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-ui-scale"
            title={L("界面字号", "Interface font size")}
            description={L("调整侧栏、设置与输入区的文字大小。", "Resize sidebar, settings and composer text.")}
          >
            <div class="claude-style-range">
              <input
                type="range"
                min="85"
                max="115"
                step="5"
                value={prefs.value.uiScale}
                onInput={(event) => write((draft) => { draft.uiScale = Number(event.currentTarget.value) })}
              />
              <span>{prefs.value.uiScale}%</span>
            </div>
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-accent"
            title={L("自定义强调色", "Custom accent")}
            description={L("覆盖主题自带的强调色。", "Override the theme accent colour.")}
          >
            <div class="claude-style-accent-row">
              <input
                type="color"
                value={prefs.value.accent || swatch(isTheme("claude-style") ? "claude-style" : "deepseek-style", "v2-text-text-accent")}
                onInput={(event) => write((draft) => { draft.accent = event.currentTarget.value })}
              />
              <Show when={prefs.value.accent}>
                <ctx.ui.Button onClick={() => write((draft) => { draft.accent = "" })}>
                  {L("跟随主题", "Use theme")}
                </ctx.ui.Button>
              </Show>
            </div>
          </ctx.ui.SettingsRow>
        </ctx.ui.SettingsSection>
      </Show>

      <Show when={tab() === "appearance"}>
        <ctx.ui.SettingsSection title={L("字体与版面", "Type and layout")}>
          <ctx.ui.SettingsRow
            id="claude-style-typeface"
            title={L("字体", "Typeface")}
            description={L("对话正文使用 Claude 衬线、系统无衬线或宿主字体。", "Conversation type: Claude serif, system sans, or the host's.")}
          >
            <Segment
              value={prefs.value.typeface}
              options={[
                { value: "claude", label: "Claude" },
                { value: "system", label: L("系统无衬线", "System sans") },
                { value: "host", label: L("跟随宿主", "Host") },
              ]}
              onChange={(value) => write((draft) => { draft.typeface = value })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-wordmark"
            title={L("品牌标志", "Brand mark")}
            description={L("控制新会话页的字标。", "Show the new-session wordmark.")}
          >
            <ctx.ui.Switch
              label={L("品牌标志", "Brand mark")}
              hideLabel
              checked={prefs.value.wordmark}
              onChange={(checked) => write((draft) => { draft.wordmark = checked })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-home"
            title={L("首页版面", "Home layout")}
            description={L("新会话页的排布方式。", "How the new-session page opens.")}
          >
            <div class="claude-style-preview-grid">
              <PreviewCard
                active={prefs.value.homeLayout === "plain"}
                label={L("关闭", "Off")}
                onClick={() => write((draft) => { draft.homeLayout = "plain" })}
              >
                <span class="claude-style-mock-line" />
                <span class="claude-style-mock-box" />
              </PreviewCard>
              <PreviewCard
                active={prefs.value.homeLayout === "dialog"}
                label={L("对话", "Dialog")}
                onClick={() => write((draft) => { draft.homeLayout = "dialog" })}
              >
                <span class="claude-style-mock-word">OpenCode</span>
                <span class="claude-style-mock-box" />
              </PreviewCard>
              <PreviewCard
                active={prefs.value.homeLayout === "programming"}
                label={L("编程", "Programming")}
                onClick={() => write((draft) => { draft.homeLayout = "programming" })}
              >
                <span class="claude-style-mock-grid" />
                <span class="claude-style-mock-box" />
              </PreviewCard>
            </div>
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-ripple"
            title={L("水波纹字符背景", "Ripple background")}
            description={L("新会话页的暖色波纹背景。", "A warm ripple behind the new-session page.")}
          >
            <ctx.ui.Switch
              label={L("水波纹字符背景", "Ripple background")}
              hideLabel
              checked={prefs.value.ripple}
              onChange={(checked) => write((draft) => { draft.ripple = checked })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-bg-opacity"
            title={L("背景不透明度", "Background opacity")}
            description={L("首页底色与光晕的强度。", "Strength of the home canvas and glow.")}
          >
            <div class="claude-style-range">
              <input
                type="range"
                min="40"
                max="100"
                step="5"
                value={prefs.value.backgroundOpacity}
                onInput={(event) => write((draft) => { draft.backgroundOpacity = Number(event.currentTarget.value) })}
              />
              <span>{prefs.value.backgroundOpacity}%</span>
            </div>
          </ctx.ui.SettingsRow>
        </ctx.ui.SettingsSection>

        <ctx.ui.SettingsSection title={L("吉祥物", "Mascot")}>
          <ctx.ui.SettingsRow
            id="claude-style-mascot"
            title={L("吉祥物", "Mascot")}
            description={L("站在输入框上沿的小伙伴。", "A small companion above the composer.")}
          >
            <div class="claude-style-mascot-grid">
              <For each={mascots}>
                {(mascot) => (
                  <PreviewCard
                    active={prefs.value.mascot === mascot.value}
                    label={mascot.label}
                    onClick={() => write((draft) => { draft.mascot = mascot.value })}
                  >
                    <span class="claude-style-mascot-glyph">{mascot.glyph}</span>
                  </PreviewCard>
                )}
              </For>
            </div>
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-mascot-style"
            title={L("吉祥物样式", "Mascot style")}
            description={L("像素图在小尺寸更清晰，SVG 放大更平滑。", "Pixel art reads better small; SVG stays smooth large.")}
          >
            <Segment
              value={prefs.value.mascotStyle}
              options={[
                { value: "pixel", label: L("像素", "Pixel") },
                { value: "vector", label: "SVG" },
                { value: "emoji", label: "Emoji" },
              ]}
              onChange={(value) => write((draft) => { draft.mascotStyle = value })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-mascot-where"
            title={L("出现位置", "Where it appears")}
            description={L("只在首页，或首页与对话页。", "Home only, or the home and conversation pages.")}
          >
            <Segment
              value={prefs.value.mascotWhere}
              options={[
                { value: "home", label: L("首页", "Home") },
                { value: "both", label: L("首页与对话", "Home and chat") },
              ]}
              onChange={(value) => write((draft) => { draft.mascotWhere = value })}
            />
          </ctx.ui.SettingsRow>
        </ctx.ui.SettingsSection>

        <ctx.ui.SettingsSection title={L("配色", "Palettes")}>
          <ctx.ui.SettingsRow
            id="claude-style-palettes"
            title={L("颜色卡", "Colour cards")}
            description={L("Claude、DeepSeek、羊皮纸、森林、暮色、蔷薇。", "Claude, DeepSeek, parchment, forest, dusk and rose.")}
          >
            <div class="claude-style-palette-grid">
              <For each={themes}>
                {(theme) => (
                  <PaletteCard
                    ctx={ctx}
                    id={theme.id}
                    name={theme.name}
                    active={isTheme(theme.id)}
                    onSelect={(id) => props.setTheme(themeId(id))}
                  />
                )}
              </For>
            </div>
          </ctx.ui.SettingsRow>
        </ctx.ui.SettingsSection>
      </Show>

      <Show when={tab() === "main"}>
        <ctx.ui.SettingsSection title={L("对话区", "Conversation")}>
          <ctx.ui.SettingsRow
            id="claude-style-width"
            title={L("对话宽度", "Conversation width")}
            description={L("调整消息与输入框的宽度比例。", "Width of messages and the composer.")}
          >
            <Segment
              value={prefs.value.width}
              options={[
                { value: "full", label: "100%" },
                { value: "wide", label: "75%" },
                { value: "narrow", label: "50%" },
              ]}
              onChange={(value) => write((draft) => { draft.width = value })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-actions"
            title={L("消息操作行", "Message actions")}
            description={L("显示复制、时间等消息元信息。", "Show copy buttons and message metadata.")}
          >
            <ctx.ui.Switch
              label={L("消息操作行", "Message actions")}
              hideLabel
              checked={prefs.value.actions}
              onChange={(checked) => write((draft) => { draft.actions = checked })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-process"
            title={L("过程行", "Process rows")}
            description={L("工具与思考过程按卡片或时间线呈现。", "Tool and thinking rows as cards or a timeline.")}
          >
            <Segment
              value={prefs.value.process}
              options={[
                { value: "cards", label: L("卡片", "Cards") },
                { value: "timeline", label: L("时间线", "Timeline") },
              ]}
              onChange={(value) => write((draft) => { draft.process = value })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-metrics"
            title={L("指标胶囊", "Metrics pill")}
            description={L("输入框下方显示生成速度与耗时，悬停查看 token 详情。", "Speed and timing under the composer; hover for the token card.")}
          >
            <ctx.ui.Switch
              label={L("指标胶囊", "Metrics pill")}
              hideLabel
              checked={prefs.value.metricsPill}
              onChange={(checked) => write((draft) => { draft.metricsPill = checked })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-minimap"
            title={L("对话导航条", "Conversation minimap")}
            description={L("对话区边缘显示消息小点，点击可快速定位。", "Dots along the chat edge; click one to jump to that message.")}
          >
            <ctx.ui.Switch
              label={L("对话导航条", "Conversation minimap")}
              hideLabel
              checked={prefs.value.minimap !== false}
              onChange={(checked) => write((draft) => { draft.minimap = checked })}
            />
          </ctx.ui.SettingsRow>
        </ctx.ui.SettingsSection>
      </Show>

      <Show when={tab() === "sidebar"}>
        <ctx.ui.SettingsSection title={L("侧栏", "Sidebar")}>
          <ctx.ui.SettingsRow
            id="claude-style-sidebar"
            title={L("左侧栏布局", "Sidebar layout")}
            description={L("宽松或紧凑的行距。", "Relaxed or compact row spacing.")}
          >
            <Segment
              value={prefs.value.sidebar}
              options={[
                { value: "relaxed", label: L("宽松", "Relaxed") },
                { value: "compact", label: L("紧凑", "Compact") },
              ]}
              onChange={(value) => write((draft) => { draft.sidebar = value })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-sidebar-groups"
            title={L("按项目分组", "Group by project")}
            description={L("把会话按所属项目分组，并显示项目名。", "Group sessions under their project, with a project header.")}
          >
            <ctx.ui.Switch
              label={L("按项目分组", "Group by project")}
              hideLabel
              checked={prefs.value.sidebarGroups}
              onChange={(checked) => write((draft) => { draft.sidebarGroups = checked })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-sidebar-time"
            title={L("会话相对时间", "Relative session time")}
            description={L("在会话行右侧显示「刚刚 / N分钟前」等相对时间。", "Show a relative time on each session row.")}
          >
            <ctx.ui.Switch
              label={L("会话相对时间", "Relative session time")}
              hideLabel
              checked={prefs.value.sidebarTime}
              onChange={(checked) => write((draft) => { draft.sidebarTime = checked })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-sidebar-projects"
            title={L("显示项目名", "Show project names")}
            description={L("在会话标题后显示项目名。", "Show the project name after a session title.")}
          >
            <ctx.ui.Switch
              label={L("显示项目名", "Show project names")}
              hideLabel
              checked={prefs.value.sidebarProjects}
              onChange={(checked) => write((draft) => { draft.sidebarProjects = checked })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-selected-bar"
            title={L("选中强调条", "Selection bar")}
            description={L("当前会话左侧的强调色竖条。", "Accent bar beside the active session.")}
          >
            <ctx.ui.Switch
              label={L("选中强调条", "Selection bar")}
              hideLabel
              checked={prefs.value.selectedBar}
              onChange={(checked) => write((draft) => { draft.selectedBar = checked })}
            />
          </ctx.ui.SettingsRow>
        </ctx.ui.SettingsSection>
      </Show>

      <Show when={tab() === "motion"}>
        <ctx.ui.SettingsSection title={L("动效", "Motion")}>
          <ctx.ui.SettingsRow
            id="claude-style-motion"
            title={L("动画效果", "Animation")}
            description={L("随系统、减弱或总是播放。", "Follow the system, reduce, or always play.")}
          >
            <Segment
              value={prefs.value.motion}
              options={[
                { value: "system", label: L("随系统", "System") },
                { value: "reduced", label: L("减弱", "Reduced") },
                { value: "always", label: L("总是", "Always") },
              ]}
              onChange={(value) => write((draft) => { draft.motion = value })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-fade"
            title={L("新文字淡入", "Fade new text")}
            description={L("新到的文字先淡后实。", "New text arrives with a short fade.")}
          >
            <ctx.ui.Switch
              label={L("新文字淡入", "Fade new text")}
              hideLabel
              checked={prefs.value.fade}
              onChange={(checked) => write((draft) => { draft.fade = checked })}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-bubble"
            title={L("消息气泡动画", "Message bubble")}
            description={L("用户消息的入场方式。", "How a user message enters.")}
          >
            <div class="claude-style-preview-grid">
              <PreviewCard
                active={prefs.value.bubble === "grow"}
                label={L("在原地长出来", "Grow in place")}
                onClick={() => write((draft) => { draft.bubble = "grow" })}
              >
                <span class="claude-style-mock-bubble" />
              </PreviewCard>
              <PreviewCard
                active={prefs.value.bubble === "fly"}
                label={L("从输入框飞上来", "Rise from composer")}
                onClick={() => write((draft) => { draft.bubble = "fly" })}
              >
                <span class="claude-style-mock-bubble claude-style-mock-bubble-low" />
              </PreviewCard>
            </div>
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-ongoing"
            title={L("进行中对话的动效", "Ongoing indicator")}
            description={L("侧栏进行中会话的指示效果。", "How an ongoing sidebar session reads.")}
          >
            <div class="claude-style-preview-grid">
              <PreviewCard
                active={prefs.value.ongoing === "breathe"}
                label={L("灰色呼吸", "Breathing dot")}
                onClick={() => write((draft) => { draft.ongoing = "breathe" })}
              >
                <span class="claude-style-mock-dot" />
              </PreviewCard>
              <PreviewCard
                active={prefs.value.ongoing === "ring"}
                label={L("转圈", "Spinning ring")}
                onClick={() => write((draft) => { draft.ongoing = "ring" })}
              >
                <span class="claude-style-mock-ring" />
              </PreviewCard>
              <PreviewCard
                active={prefs.value.ongoing === "shimmer"}
                label={L("扫光", "Shimmer")}
                onClick={() => write((draft) => { draft.ongoing = "shimmer" })}
              >
                <span class="claude-style-mock-shimmer">Working</span>
              </PreviewCard>
            </div>
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="claude-style-motion-note"
            title={L("说明", "Note")}
            description={L(
              "「动画效果」设为「减弱」时，下列动效不生效。",
              "When Animation is Reduced, the effects below stay still.",
            )}
          />
        </ctx.ui.SettingsSection>
      </Show>
    </ctx.ui.SettingsLayout>
  )
}
