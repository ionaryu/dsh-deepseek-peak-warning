/**
 * Client half of `dsh-deepseek-peak-warning`.
 *
 * The Host half injects a notice into the conversation the model sees. This
 * half puts the same pricing state on the screen: one compact status line in
 * the composer dock, under the composer card. It reads the clock against the
 * same schedule (the Host row's synced, volatile config) and shows whether
 * DeepSeek peak rates apply now, are about to start, or are off.
 *
 * The browser cannot import the Host's TypeScript modules, so the small UTC
 * window math of `src/windows.ts` is mirrored here; both read the same
 * schedule and must agree on every boundary.
 */

window.__ModuleLoader__.load({
  id: 'dsh-deepseek-peak-warning',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'plugin.dsh-deepseek-peak-warning'

    /** Defaults matching the Host Config schema, for an absent config. */
    const DEFAULTS = {
      modelPrefixes: ['deepseek-'],
      peakWeekdays: [1, 2, 3, 4, 5],
      peakWindows: [[60, 240], [360, 600]],
      leadMinutes: 30,
      peakMultiplier: 2,
    }

    const MS_PER_MINUTE = 60_000
    const DAY_MINUTES = 24 * 60

    const DICT_EN = {
      peak: 'Peak ends in {remaining}',
      start: 'Peak starts in {remaining}',
      offPeakNone: 'No peak scheduled',
      durationMinutes: '{minutes}m',
      durationHours: '{hours}h',
      durationHoursMinutes: '{hours}h {minutes}m',
      detailPeak: 'Peak pricing window: {start} – {end} ({startUtc} – {endUtc} UTC). Rate: {multiplier}× the off-peak price.',
      detailOffPeak: 'Off-peak pricing now. Next peak window: {start} – {end} ({startUtc} – {endUtc} UTC), at {multiplier}× the off-peak price.',
      detailOffPeakNone: 'Off-peak pricing now; no peak window is scheduled.',
    }

    const DICT_KO = {
      peak: '피크 종료까지 {remaining}',
      start: '피크 시작까지 {remaining}',
      offPeakNone: '피크 일정 없음',
      durationMinutes: '{minutes}분',
      durationHours: '{hours}시간',
      durationHoursMinutes: '{hours}시간 {minutes}분',
      detailPeak: '피크 요금 시간: {start} – {end} ({startUtc} – {endUtc} UTC). 할인 시간의 {multiplier}배입니다.',
      detailOffPeak: '지금은 할인 시간입니다. 다음 피크 시간: {start} – {end} ({startUtc} – {endUtc} UTC), 할인 시간의 {multiplier}배입니다.',
      detailOffPeakNone: '지금은 할인 시간입니다. 예정된 피크 시간이 없습니다.',
    }

    const DICT_ZH = {
      peak: '高峰结束还有 {remaining}',
      start: '高峰开始还有 {remaining}',
      offPeakNone: '没有已安排的高峰时段',
      durationMinutes: '{minutes} 分钟',
      durationHours: '{hours} 小时',
      durationHoursMinutes: '{hours} 小时 {minutes} 分钟',
      detailPeak: '高峰计费时段：{start} – {end}（{startUtc} – {endUtc} UTC）。价格为优惠时段的 {multiplier} 倍。',
      detailOffPeak: '当前为优惠时段。下一个高峰时段：{start} – {end}（{startUtc} – {endUtc} UTC），价格为优惠时段的 {multiplier} 倍。',
      detailOffPeakNone: '当前为优惠时段，没有已安排的高峰时段。',
    }

    const DICT_JA = {
      peak: 'ピーク終了まで {remaining}',
      start: 'ピーク開始まで {remaining}',
      offPeakNone: 'ピーク予定なし',
      durationMinutes: '{minutes}分',
      durationHours: '{hours}時間',
      durationHoursMinutes: '{hours}時間{minutes}分',
      detailPeak: 'ピーク料金時間：{start} – {end}（{startUtc} – {endUtc} UTC）。料金はオフピークの {multiplier} 倍です。',
      detailOffPeak: '現在はオフピーク時間です。次のピーク時間：{start} – {end}（{startUtc} – {endUtc} UTC）、料金はオフピークの {multiplier} 倍です。',
      detailOffPeakNone: '現在はオフピーク時間です。予定されたピーク時間はありません。',
    }

    // ---- UTC window math, mirrored from src/windows.ts ----------------------

    function isoWeekdayUtc(atMs) {
      const day = new Date(atMs).getUTCDay()
      return day === 0 ? 7 : day
    }

    function utcMinuteOf(atMs) {
      const at = new Date(atMs)
      return at.getUTCHours() * 60
        + at.getUTCMinutes()
        + at.getUTCSeconds() / 60
        + at.getUTCMilliseconds() / MS_PER_MINUTE
    }

    function utcDayStart(atMs) {
      const at = new Date(atMs)
      return Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate())
    }

    function boundsOn(dayStartMs, window) {
      return {
        startMs: dayStartMs + window.startMinute * MS_PER_MINUTE,
        endMs: dayStartMs + window.endMinute * MS_PER_MINUTE,
      }
    }

    function containingWindow(atMs, schedule) {
      if (!schedule.weekdays.includes(isoWeekdayUtc(atMs))) return undefined
      const dayStartMs = utcDayStart(atMs)
      const minute = utcMinuteOf(atMs)
      for (const window of schedule.windows) {
        if (minute >= window.startMinute && minute < window.endMinute) {
          return boundsOn(dayStartMs, window)
        }
      }
      return undefined
    }

    function nextWindow(atMs, schedule) {
      if (schedule.windows.length === 0 || schedule.weekdays.length === 0) return undefined
      const dayStartMs = utcDayStart(atMs)
      for (let offset = 0; offset <= 7; offset += 1) {
        const candidateDayMs = dayStartMs + offset * 24 * 60 * MS_PER_MINUTE
        if (!schedule.weekdays.includes(isoWeekdayUtc(candidateDayMs))) continue
        for (const window of schedule.windows) {
          const bounds = boundsOn(candidateDayMs, window)
          if (bounds.startMs > atMs) return bounds
        }
      }
      return undefined
    }

    function classifyPeakState(atMs, schedule, leadMs) {
      const containing = containingWindow(atMs, schedule)
      if (containing !== undefined) return { kind: 'peak', window: containing }
      const upcoming = nextWindow(atMs, schedule)
      if (upcoming === undefined) return { kind: 'offPeak', window: undefined }
      const remainingMs = upcoming.startMs - atMs
      if (leadMs > 0 && remainingMs <= leadMs) {
        return { kind: 'approaching', window: upcoming, leadMs: remainingMs }
      }
      return { kind: 'offPeak', window: upcoming }
    }

    // ---- Host config (synced volatile refs) ---------------------------------

    function readValue(config, key) {
      const ref = config === undefined || config === null ? undefined : config[key]
      if (ref !== undefined && ref !== null && typeof ref.get === 'function') {
        try {
          return ref.get()
        } catch {
          return undefined
        }
      }
      return ref
    }

    function readList(config, key, fallback) {
      const value = readValue(config, key)
      return Array.isArray(value) ? value : fallback
    }

    function readNumber(config, key, fallback) {
      const value = readValue(config, key)
      return typeof value === 'number' && Number.isFinite(value) ? value : fallback
    }

    function readSettings(config) {
      const weekdays = readList(config, 'peakWeekdays', DEFAULTS.peakWeekdays)
        .filter(day => Number.isInteger(day) && day >= 1 && day <= 7)
      const windows = readList(config, 'peakWindows', DEFAULTS.peakWindows)
        .flatMap(pair => {
          if (!Array.isArray(pair) || pair.length !== 2) return []
          const [start, end] = pair
          if (!Number.isFinite(start) || !Number.isFinite(end)) return []
          if (start < 0 || end > DAY_MINUTES || start >= end) return []
          return [{ startMinute: start, endMinute: end }]
        })
      const leadMinutes = readNumber(config, 'leadMinutes', DEFAULTS.leadMinutes)
      const multiplier = readNumber(config, 'peakMultiplier', DEFAULTS.peakMultiplier)
      return {
        modelPrefixes: readList(config, 'modelPrefixes', DEFAULTS.modelPrefixes)
          .filter(prefix => typeof prefix === 'string' && prefix.length > 0),
        schedule: {
          weekdays: [...new Set(weekdays)].sort((a, b) => a - b),
          windows,
        },
        leadMs: Math.max(0, leadMinutes) * MS_PER_MINUTE,
        peakMultiplier: multiplier >= 1 ? multiplier : DEFAULTS.peakMultiplier,
      }
    }

    /** The resolved model is the gate: unknown matches so a fresh session still shows the status. */
    function tracked(model, prefixes) {
      if (model === undefined || model === null || model === '') return true
      if (prefixes.length === 0) return true
      return prefixes.some(prefix => model.startsWith(prefix))
    }

    // ---- formatting ---------------------------------------------------------

    function two(value) {
      return String(value).padStart(2, '0')
    }

    function formatLocal(atMs, referenceMs) {
      const at = new Date(atMs)
      const reference = new Date(referenceMs)
      const hhmm = `${two(at.getHours())}:${two(at.getMinutes())}`
      const sameDay = at.getFullYear() === reference.getFullYear()
        && at.getMonth() === reference.getMonth()
        && at.getDate() === reference.getDate()
      if (sameDay) return hhmm
      const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(at)
      return `${weekday} ${hhmm}`
    }

    function formatUtc(atMs) {
      const at = new Date(atMs)
      return `${two(at.getUTCHours())}:${two(at.getUTCMinutes())} UTC`
    }

    /** Whole minutes left, shown as the longest unit pair that fits. */
    function formatRemaining(ms, t) {
      const totalMinutes = Math.max(1, Math.ceil(ms / MS_PER_MINUTE))
      const hours = Math.floor(totalMinutes / 60)
      const minutes = totalMinutes % 60
      if (hours === 0) return t('durationMinutes', { minutes })
      if (minutes === 0) return t('durationHours', { hours })
      return t('durationHoursMinutes', { hours, minutes })
    }

    /** Local dictionary fallback for a shell without the locale service. */
    function translateFallback(key, params) {
      const template = DICT_EN[key] === undefined ? key : DICT_EN[key]
      return template.replace(/\{(\w+)\}/g, (match, name) => {
        const value = params === undefined ? undefined : params[name]
        return value === undefined ? match : String(value)
      })
    }

    /** Tick once per 15 s while the page is visible (bounds are minute-resolution). */
    function useNow(intervalMs) {
      const [now, setNow] = React.useState(() => Date.now())
      React.useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), intervalMs)
        const onVisible = () => {
          if (document.visibilityState === 'visible') setNow(Date.now())
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => {
          clearInterval(timer)
          document.removeEventListener('visibilitychange', onVisible)
        }
      }, [intervalMs])
      return now
    }

    return {
      inject: ['slots'],
      apply(ctx, config) {
        const locale = ctx.get('locale')
        if (locale !== undefined && typeof locale.register === 'function') {
          ctx.effect(() => {
            const disposers = [
              locale.register(NS, 'en', DICT_EN),
              locale.register(NS, 'ko', DICT_KO),
              locale.register(NS, 'zh', DICT_ZH),
              locale.register(NS, 'ja', DICT_JA),
            ]
            return () => {
              for (const dispose of disposers) {
                try {
                  dispose()
                } catch {
                  // A registry already torn down needs no cleanup.
                }
              }
            }
          }, 'deepseek-peak-warning: locale')
        }
        const t = locale !== undefined && typeof locale.bind === 'function'
          ? locale.bind(NS)
          : translateFallback

        function PeakStatus(props) {
          const now = useNow(15000)
          const selection = typeof props.useProjection === 'function'
            ? props.useProjection('modelSelection')
            : undefined
          const settings = readSettings(config)
          const model = selection?.next?.model ?? selection?.lastUsed?.model
          if (!tracked(model, settings.modelPrefixes)) return null

          const state = classifyPeakState(now, settings.schedule, settings.leadMs)
          const multiplier = settings.peakMultiplier
          let text
          let detail
          let warn = false

          if (state.kind === 'peak') {
            const start = formatLocal(state.window.startMs, now)
            const end = formatLocal(state.window.endMs, now)
            text = t('peak', { remaining: formatRemaining(state.window.endMs - now, t) })
            detail = t('detailPeak', {
              start,
              end,
              startUtc: formatUtc(state.window.startMs),
              endUtc: formatUtc(state.window.endMs),
              multiplier,
            })
            warn = true
          } else if (state.kind === 'approaching') {
            const start = formatLocal(state.window.startMs, now)
            const end = formatLocal(state.window.endMs, now)
            text = t('start', { remaining: formatRemaining(state.window.startMs - now, t) })
            detail = t('detailPeak', {
              start,
              end,
              startUtc: formatUtc(state.window.startMs),
              endUtc: formatUtc(state.window.endMs),
              multiplier,
            })
            warn = true
          } else if (state.window !== undefined) {
            const start = formatLocal(state.window.startMs, now)
            const end = formatLocal(state.window.endMs, now)
            text = t('start', { remaining: formatRemaining(state.window.startMs - now, t) })
            detail = t('detailOffPeak', {
              start,
              end,
              startUtc: formatUtc(state.window.startMs),
              endUtc: formatUtc(state.window.endMs),
              multiplier,
            })
          } else {
            text = t('offPeakNone')
            detail = t('detailOffPeakNone')
          }

          return h('div', {
            'data-deepseek-peak-warning': state.kind,
            role: 'status',
            title: detail,
            'aria-label': detail,
            style: {
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              boxSizing: 'border-box',
              maxWidth: '100%',
              minWidth: 0,
              padding: '1px 8px',
              borderRadius: 6,
              border: warn
                ? '1px solid var(--dsw-alias-state-warn-primary)'
                : '1px solid transparent',
              background: warn ? 'var(--dsw-alias-bg-layer-1)' : 'transparent',
              color: warn
                ? 'var(--dsw-alias-state-warn-primary)'
                : 'var(--dsw-alias-label-secondary)',
              fontSize: 'calc(var(--dsh-content-font-size-secondary, 13px) - 1px)',
              lineHeight: 'calc(20px + var(--dsh-content-font-delta-secondary, 0px))',
              fontVariantNumeric: 'tabular-nums',
              whiteSpace: 'nowrap',
            },
          }, [
            h('span', {
              key: 'dot',
              'aria-hidden': true,
              style: {
                flex: 'none',
                width: 6,
                height: 6,
                borderRadius: 3,
                background: warn
                  ? 'var(--dsw-alias-state-warn-primary)'
                  : 'var(--dsw-alias-state-success-primary)',
              },
            }),
            h('span', {
              key: 'text',
              style: {
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              },
            }, text),
          ])
        }

        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'deepseek-peak-warning',
          order: 10,
          label: 'Peak pricing status',
        }, PeakStatus))
      },
    }
  },
})
