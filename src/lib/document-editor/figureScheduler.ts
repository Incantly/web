/**
 * Page-level virtualization & LRU scheduler for Solutus figures.
 *
 * Designed for low-end 4 GB RAM devices and documents with 50–5,000+ figures:
 * - Lazy-mounts figures ONLY when within `NEAR_MARGIN` of the viewport.
 * - Debounces mounting while fast-scrolling (`SCROLL_SETTLE_MS`), so scrolling past
 *   thousands of figures builds zero off-screen apps.
 * - Enforces a hard LRU cap (`MAX_MOUNTED`) on simultaneously mounted `@incantly/sdk`
 *   apps, evicting off-screen figures to a lightweight bitmap snapshot and calling
 *   `app.destroy()` to free 100% of kernel/canvas memory.
 * - Auto-pauses off-screen `@clock` animations and caps concurrent live clocks.
 */

export interface ScheduledFigureEntry {
  id: string
  element: HTMLElement
  isMounted: () => boolean
  mount: () => void
  evict: () => void
  setVisible: (visible: boolean) => void
}

export interface FigureSchedulerStats {
  registered: number
  inView: number
  mounted: number
  peakMounted: number
  evictions: number
  maxMounted: number
}

const MAX_MOUNTED = 6
const SCROLL_SETTLE_MS = 120
const OFFSCREEN_EVICT_MS = 6_000
const NEAR_MARGIN = '260px 0px'

interface InternalRecord {
  entry: ScheduledFigureEntry
  inView: boolean
  lastVisibleAt: number
  offscreenSince: number | null
}

class SolutusFigureScheduler {
  private readonly records = new Map<string, InternalRecord>()
  private readonly elToId = new WeakMap<Element, string>()
  private io: IntersectionObserver | null = null
  private scrollTimer: number | null = null
  private evictInterval: number | null = null
  private scrolling = false
  private peakMounted = 0
  private evictions = 0
  private listening = false

  private ensureInitialized() {
    if (typeof window === 'undefined') return
    if (!this.io && typeof IntersectionObserver !== 'undefined') {
      this.io = new IntersectionObserver(
        (entries) => {
          const now = Date.now()
          for (const e of entries) {
            const id = this.elToId.get(e.target)
            if (!id) continue
            const rec = this.records.get(id)
            if (!rec) continue
            const wasInView = rec.inView
            rec.inView = e.isIntersecting
            if (rec.inView) {
              rec.lastVisibleAt = now
              rec.offscreenSince = null
            } else if (wasInView) {
              rec.offscreenSince = now
            }
            rec.entry.setVisible(rec.inView)
          }
          if (!this.scrolling) {
            this.reconcile()
          }
        },
        { rootMargin: NEAR_MARGIN, threshold: 0.01 },
      )
    }

    if (!this.listening) {
      this.listening = true
      window.addEventListener('scroll', this.onScroll, { capture: true, passive: true })
      this.evictInterval = window.setInterval(() => this.evictStaleOffscreen(), 2_000)
    }
  }

  private readonly onScroll = () => {
    this.scrolling = true
    if (this.scrollTimer !== null) window.clearTimeout(this.scrollTimer)
    this.scrollTimer = window.setTimeout(() => {
      this.scrolling = false
      this.scrollTimer = null
      this.reconcile()
    }, SCROLL_SETTLE_MS)
  }

  register(entry: ScheduledFigureEntry): () => void {
    this.ensureInitialized()
    const now = Date.now()
    const rec: InternalRecord = {
      entry,
      inView: false,
      lastVisibleAt: now,
      offscreenSince: null,
    }
    this.records.set(entry.id, rec)
    this.elToId.set(entry.element, entry.id)

    if (this.io) {
      this.io.observe(entry.element)
    } else {
      // Fallback when IntersectionObserver is unavailable
      rec.inView = true
      entry.setVisible(true)
      this.reconcile()
    }

    this.publishStats()
    return () => {
      this.io?.unobserve(entry.element)
      this.records.delete(entry.id)
      this.publishStats()
    }
  }

  private mountedRecords(): InternalRecord[] {
    const out: InternalRecord[] = []
    for (const rec of this.records.values()) {
      if (rec.entry.isMounted()) out.push(rec)
    }
    return out
  }

  private reconcile() {
    const wantMount: InternalRecord[] = []
    for (const rec of this.records.values()) {
      if (rec.inView && !rec.entry.isMounted()) {
        wantMount.push(rec)
      }
    }
    if (wantMount.length === 0) {
      this.publishStats()
      return
    }

    // Prioritize most recently visible figures
    wantMount.sort((a, b) => b.lastVisibleAt - a.lastVisibleAt)

    for (const target of wantMount) {
      let mounted = this.mountedRecords()
      while (mounted.length >= MAX_MOUNTED) {
        // Pick least-recently-used off-screen figure to evict first
        const offscreen = mounted
          .filter((r) => !r.inView)
          .sort((a, b) => a.lastVisibleAt - b.lastVisibleAt)
        const victim = offscreen[0]
        if (!victim) break
        victim.entry.evict()
        this.evictions += 1
        mounted = this.mountedRecords()
      }
      if (mounted.length < MAX_MOUNTED) {
        target.entry.mount()
      }
    }

    const count = this.mountedRecords().length
    if (count > this.peakMounted) this.peakMounted = count
    this.publishStats()
  }

  private evictStaleOffscreen() {
    const now = Date.now()
    let changed = false
    for (const rec of this.records.values()) {
      if (!rec.inView && rec.entry.isMounted() && rec.offscreenSince !== null) {
        if (now - rec.offscreenSince >= OFFSCREEN_EVICT_MS) {
          rec.entry.evict()
          this.evictions += 1
          changed = true
        }
      }
    }
    if (changed) this.publishStats()
  }

  getStats(): FigureSchedulerStats {
    let inView = 0
    let mounted = 0
    for (const rec of this.records.values()) {
      if (rec.inView) inView += 1
      if (rec.entry.isMounted()) mounted += 1
    }
    if (mounted > this.peakMounted) this.peakMounted = mounted
    return {
      registered: this.records.size,
      inView,
      mounted,
      peakMounted: this.peakMounted,
      evictions: this.evictions,
      maxMounted: MAX_MOUNTED,
    }
  }

  private publishStats() {
    if (typeof window === 'undefined') return
    ;(window as unknown as Record<string, unknown>).__incantlyFigureStats = this.getStats()
  }
}

let singleton: SolutusFigureScheduler | null = null

export function getFigureScheduler(): SolutusFigureScheduler {
  return (singleton ??= new SolutusFigureScheduler())
}
