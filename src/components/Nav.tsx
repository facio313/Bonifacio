/* Side rail label + dot navigation + section opener */
import { useEffect, useLayoutEffect, useState } from 'react'
import type { ReactNode } from 'react'

export const SectionRail = ({ num, label }: { num: string; label: string }) => (
  <div className="section-rail" aria-hidden="true">
    <div className="num">
      {num}
      <span>.</span>
    </div>
    <div className="tick" />
    <div className="vrt">{label}</div>
  </div>
)

const SECTIONS = [
  { id: 'intro', label: '첫 화면' },
  { id: 'about', label: '소개' },
  { id: 'works', label: '서비스 목록' },
  { id: 'blog', label: '블로그' },
  { id: 'contact', label: '연락처' },
]

// Fragment navigation may run before React creates the sections. Keep the
// initial destination aligned while preceding content loads, until user input.
function useInitialSection() {
  useLayoutEffect(() => {
    const hash = window.location.hash
    const destination = SECTIONS.find(({ id }) => hash === '#' + id)
    if (!destination) return
    const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
    if (navigation?.type === 'back_forward') return
    const target = document.getElementById(destination.id)
    if (!target) return

    const align = () => {
      if (window.location.hash === hash) target.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(align)
    for (let el = target.previousElementSibling; el; el = el.previousElementSibling) {
      observer?.observe(el)
    }
    const controller = new AbortController()
    const stop = () => {
      controller.abort()
      observer?.disconnect()
    }
    for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'hashchange', 'popstate', 'pagehide']) {
      window.addEventListener(event, stop, { signal: controller.signal, passive: true })
    }
    align()
    return stop
  }, [])
}

export const DotNav = ({ portfolio }: { portfolio: boolean }) => {
  const [active, setActive] = useState('intro')
  useInitialSection()

  useEffect(() => {
    const sections = SECTIONS.map(({ id }) => document.getElementById(id)).filter((el) => el !== null)
    let frame = 0
    const update = () => {
      frame = 0
      const { scrollY, innerHeight } = window
      const bottom = document.documentElement.scrollHeight - innerHeight
      if (scrollY <= 1) setActive('intro')
      else if (scrollY >= bottom - 1) setActive('contact')
      else {
        const current = sections.find((el) => el.getBoundingClientRect().bottom > innerHeight / 2)
        if (current) setActive(current.id)
      }
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update) }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    sections.forEach((el) => observer?.observe(el))
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])

  return (
    <nav className={`dot-nav ${active === 'contact' ? 'on-dark' : ''}`} aria-label="페이지 내 이동">
      {SECTIONS.map((s) => (
        <a
          key={s.id}
          href={`#${s.id}`}
          tabIndex={0}
          aria-label={portfolio && s.id === 'works' ? '프로젝트' : s.label}
          data-label={portfolio && s.id === 'works' ? '프로젝트' : s.label}
          className={active === s.id ? 'active' : ''}
          aria-current={active === s.id ? 'true' : undefined}
        />
      ))}
    </nav>
  )
}

// Big number block used as section opener
export const BigNumber = ({
  titleId,
  n,
  label,
  kicker,
}: {
  titleId: string
  n: string
  label: ReactNode
  kicker: ReactNode
}) => (
  <div
    className="big-number"
    style={{
      display: 'flex',
      alignItems: 'flex-end',
      gap: 24,
      marginBottom: 32,
      flexWrap: 'wrap',
    }}
  >
    <div
      aria-hidden="true"
      style={{
        fontFamily: 'var(--font-display)',
        fontSize: 'clamp(88px, 12vw, 156px)',
        lineHeight: 0.82,
        fontWeight: 600,
        letterSpacing: '-0.06em',
        color: 'var(--ink)',
      }}
    >
      {n}
      <span style={{ color: 'var(--accent)' }}>.</span>
    </div>
    <div
      style={{
        paddingBottom: 'clamp(14px, 1.6vw, 22px)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <div
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
          color: 'var(--muted)',
          letterSpacing: '0.2em',
          textTransform: 'uppercase',
        }}
      >
        {kicker}
      </div>
      <h2
        id={titleId}
        tabIndex={-1}
        style={{
          fontFamily: 'var(--font-display)',
          fontSize: 'clamp(22px, 2.4vw, 32px)',
          fontWeight: 600,
          letterSpacing: '-0.035em',
          lineHeight: 1.05,
          color: 'var(--ink)',
          wordBreak: 'keep-all',
        }}
      >
        {label}
      </h2>
    </div>
  </div>
)
