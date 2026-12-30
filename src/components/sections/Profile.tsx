/* 00 — INTRO / HERO section. Full viewport. */
import type { MouseEventHandler } from 'react'
import { CatalogFeedback, loginHref, type ApplicationCatalogState } from '../ApplicationCatalog'
import { Arrow, LiveDot } from '../atoms'
import { SectionRail } from '../Nav'
import { EditableLink, EditableText, useEditableValue } from '../ContentEditor'
import { BLOG_HREF } from '../../blog.config'
import { BIO_LINE } from '../../site'
import {
  SELF_SERVICE_ACCOUNT_NAVIGATION,
  accountNavigationForRole,
} from '../../accountNavigation.mjs'

interface ProfileProps {
  directory: ApplicationCatalogState
  onViewAll: MouseEventHandler<HTMLAnchorElement>
}

export const Profile = ({ directory, onViewAll }: ProfileProps) => {
  const portfolio = directory.status === 'portfolio'
  const login = portfolio || directory.status === 'signed-out'
  const accountNavigation = login
    ? { href: loginHref('home'), label: '로그인', ariaLabel: '로그인' }
    : accountNavigationForRole(directory.catalog?.role) ?? SELF_SERVICE_ACCOUNT_NAVIGATION
  const monitor = directory.applications.find((app) => app.id === 'monitor')
  const monitorLabel = useEditableValue('profile.utility.monitor', 'Monitor')

  return (
    <section
      id="intro"
      aria-labelledby="portal-title"
      className="section"
      data-screen-label="00 Intro"
    >
      <SectionRail num="00" label="Intro" />

      <div
        className="intro-utility"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
          color: 'var(--muted)',
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
        }}
      >
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: 14,
            color: 'var(--ink)',
            textTransform: 'none',
            letterSpacing: '-0.02em',
          }}
        >
          <EditableText contentKey="profile.owner" label="이름" defaultValue="최경수" as="span" />
          <span style={{ color: 'var(--accent)' }}>.</span>
        </span>
        <div className="intro-utility-actions">
          <span className="intro-availability">
            <LiveDot />{' '}
            <EditableText
              contentKey="profile.status"
              label="업무 가능 상태"
              defaultValue="Available for work · 2026"
              as="span"
            />
          </span>
          {monitor && <EditableLink className="monitor-link" href={monitor.href} aria-label={`${monitorLabel} 열기`}>
            <EditableText
              contentKey="profile.utility.monitor"
              label="Monitor 버튼"
              defaultValue="Monitor"
            />{' '}
            <Arrow size={10} rotate={-45} />
          </EditableLink>}
          <EditableLink
            className={login ? 'monitor-link login-link' : 'monitor-link'}
            href={accountNavigation.href}
            aria-label={accountNavigation.ariaLabel}
            data-central-account-link
          >
            {accountNavigation.label}{' '}
            <Arrow size={login ? 14 : 10} rotate={login ? 0 : -45} />
          </EditableLink>
        </div>
      </div>

      <div
        className="intro-main"
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-start',
          width: '100%',
          maxWidth: 1280,
        }}
      >
        <h1 id="portal-title">
          {portfolio ? '최경수의 포트폴리오' :
            <EditableText contentKey="profile.portalTitle" label="포털 제목" defaultValue="Bonifacio 서비스 포털" />}
        </h1>
        {!portfolio && <ServiceShortcuts directory={directory} onViewAll={onViewAll} />}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 11,
                color: 'var(--muted)',
                letterSpacing: '0.22em',
                textTransform: 'uppercase',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <span style={{ width: 32, height: 1, background: 'var(--ink)', display: 'inline-block' }} />
              <EditableText
                contentKey="profile.role"
                label="이름과 역할"
                defaultValue="Choi Kyungsoo · Web Developer"
                as="span"
              />
            </div>
          </div>

          <div>
            <p
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontSize: 'clamp(24px, 3.2vw, 44px)',
                lineHeight: 1.15,
                letterSpacing: '-0.05em',
                fontWeight: 700,
                color: 'var(--ink)',
                wordBreak: 'keep-all',
              }}
            >
              <EditableText
                contentKey="profile.hero.line1"
                label="메인 문구 첫째 줄"
                defaultValue="대용량 트래픽을 견디고"
                as="span"
                render={(value) => (
                  <>
                    {value}<span style={{ color: 'var(--accent)' }}>,</span>
                  </>
                )}
              />
              <br />
              <EditableText
                contentKey="profile.hero.line2"
                label="메인 문구 둘째 줄"
                defaultValue="AI가 흐르는 화면을 만듭니다"
                as="span"
                render={(value) => (
                  <>
                    {value.startsWith('AI') ? (
                      <><span style={{ color: 'var(--accent)' }}>AI</span>{value.slice(2)}</>
                    ) : value}
                    <span style={{ color: 'var(--accent)' }}>.</span>
                  </>
                )}
              />
            </p>
          </div>

          <div>
            <p
              style={{
                margin: 0,
                maxWidth: 720,
                fontSize: 'clamp(16px, 1.4vw, 19px)',
                lineHeight: 1.6,
                color: 'var(--ink-2)',
                letterSpacing: '-0.012em',
                fontWeight: 500,
                wordBreak: 'keep-all',
                textWrap: 'pretty',
              }}
            >
              <EditableText
                contentKey="profile.bio"
                label="소개 문장"
                defaultValue={BIO_LINE}
                as="span"
                multiline
              />
            </p>
          </div>

          <div>
            <div
              className="intro-cta"
              style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}
            >
              <EditableLink
                href="#works"
                onClick={onViewAll}
                className="intro-action"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '13px 22px',
                  background: 'var(--ink)',
                  color: 'var(--bg)',
                  borderRadius: 999,
                  textDecoration: 'none',
                  fontSize: 14.5,
                  letterSpacing: '-0.01em',
                  fontWeight: 500,
                  transition: 'background 0.3s',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'var(--accent)'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'var(--ink)'
                }}
              >
                <EditableText
                  contentKey="profile.cta.works"
                  label="서비스 목록 버튼"
                  defaultValue={portfolio ? '프로젝트 보기' : '서비스 목록 보기'}
                  as="span"
                />{' '}
                <Arrow />
              </EditableLink>
              <EditableLink
                href="#about"
                className="intro-action"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '13px 22px',
                  border: '1px solid var(--line-strong)',
                  borderRadius: 999,
                  textDecoration: 'none',
                  color: 'var(--ink)',
                  fontSize: 15,
                  letterSpacing: '-0.01em',
                  fontWeight: 500,
                  transition: 'border-color 0.3s, color 0.3s',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'var(--accent)'
                  e.currentTarget.style.color = 'var(--accent)'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--line-strong)'
                  e.currentTarget.style.color = 'var(--ink)'
                }}
              >
                <EditableText
                  contentKey="profile.cta.about"
                  label="소개 읽기 버튼"
                  defaultValue="소개 읽기"
                  as="span"
                />
              </EditableLink>
              <EditableLink
                href={BLOG_HREF}
                className="intro-action intro-blog-cta"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '13px 22px',
                  background: 'var(--accent)',
                  border: '1px solid var(--accent)',
                  borderRadius: 999,
                  textDecoration: 'none',
                  color: 'var(--accent-ink)',
                  fontSize: 15,
                  letterSpacing: '-0.01em',
                  fontWeight: 500,
                  transition: 'transform 0.3s, box-shadow 0.3s, background 0.3s',
                }}
              >
                <EditableText
                  contentKey="profile.cta.blog"
                  label="블로그 버튼"
                  defaultValue="블로그"
                  as="span"
                />{' '}
                <Arrow rotate={-45} />
              </EditableLink>
            </div>
          </div>
        </div>

      </div>

      {/* scroll indicator at bottom */}
      <div
        className="intro-scroll"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
          color: 'var(--muted)',
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
        }}
      >
        <span>
          <EditableText contentKey="profile.location" label="위치" defaultValue="Seoul, KR" as="span" />
          {' · '}
          <EditableText
            contentKey="contact.email"
            label="이메일"
            defaultValue="cks@bonifacio.work"
            as="span"
          />
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <EditableText contentKey="profile.scroll" label="스크롤 안내" defaultValue="Scroll" />
          <span style={{ display: 'inline-block', animation: 'float 2.4s ease-in-out infinite' }}>
            <Arrow rotate={90} />
          </span>
        </span>
      </div>
    </section>
  )
}

function ServiceShortcuts({ directory, onViewAll }: ProfileProps) {
  const { applications, catalog } = directory
  return (
    <nav className="service-shortcuts" aria-label="서비스 바로가기">
      <div className="service-shortcuts-heading">
        <EditableText contentKey="profile.preview.label" label="바로가기 제목" defaultValue="서비스 바로가기" />
        <EditableLink href="#works" onClick={onViewAll}>
          <EditableText contentKey="profile.preview.viewAll" label="전체 서비스 링크" defaultValue="전체 보기" />
          <Arrow size={12} />
        </EditableLink>
      </div>
      <CatalogFeedback directory={directory} />
      {catalog?.accessibleApplicationIds.length === 0 && (
        <p className="works-feedback">
          이 계정에 배정된 내부 서비스가 없습니다. 이용하려면 관리자에게 권한을 요청해 주세요.
          <EditableLink href="/sso/user/">내 정보 확인</EditableLink>
        </p>
      )}
      {applications.length > 0 && <ul>
        {applications.slice(0, 6).map((app) => (
          <li key={app.id}>
            <EditableLink href={app.href} target={app.external ? '_blank' : undefined}
              rel={app.external ? 'noopener noreferrer' : undefined}>
              <span aria-hidden="true" style={{ color: app.color }}>{app.icon}</span>
              <span>
                {app.id === 'wgang' ? app.title : (
                  <EditableText contentKey={`works.app.${app.id}.title`} label={`${app.title} 서비스 이름`} defaultValue={app.title} />
                )}
                {app.disambiguator && <small className="service-path">{app.disambiguator}</small>}
                {app.external && <small className="service-path">외부 링크 · 새 탭</small>}
              </span>
              <Arrow size={12} rotate={app.external ? -45 : 0} />
            </EditableLink>
          </li>
        ))}
      </ul>}
    </nav>
  )
}
