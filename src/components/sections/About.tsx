/* 01 — ABOUT section: bio + career timeline + skills */
import { Reveal } from '../atoms'
import { EditableText } from '../ContentEditor'
import { SectionRail, BigNumber } from '../Nav'

const careerData = [
  {
    id: 'lh-spatial',
    year: '2025.03 — 2026.07',
    project: 'LH 통합공간정보시스템',
    role: '유지보수 · 후보지 분석 고도화',
    desc: 'PostgreSQL과 PostGIS로 공간 데이터를 관리하고 OpenLayers로 지도에 표시했습니다. 2025년 9월부터는 동료 두 명과 새 후보지 분석 모델을 기존 시스템에 옮기고, 현업 담당자의 의견을 반영해 가중치와 필터 조건을 조정했습니다.',
  },
  {
    id: 'digital-address',
    year: '2024.11 — 2025.03',
    project: '디지털 주소정보 플랫폼',
    role: '신규 구축 · 서비스 기획 및 풀스택 개발',
    desc: '주소정보시설 관리 기능을 기획하고 검수했습니다. Java 17과 Spring Boot, Vue.js 3로 문자 메시지를 한곳에서 관리하는 기능을 개발했습니다.',
  },
  {
    id: 'address-management',
    year: '2023.05 — 2025.03',
    project: '주소정보관리시스템',
    role: '유지보수 · 고객 응대 및 데이터 관리',
    desc: '전국 도로명주소 데이터를 관리했습니다. 월간 통계 집계와 보고서 작성을 자동화해 세 명이 이틀 동안 하던 작업을 30분으로 줄였습니다.',
  },
]

const skills = [
  { id: 'backend', group: 'Backend', items: ['Java 8 / 17', 'Spring Framework', 'Spring Boot', 'JSP'] },
  { id: 'frontend', group: 'Frontend', items: ['Vue.js 3', 'React', 'TypeScript', 'OpenLayers'] },
  { id: 'data', group: 'Data', items: ['SQL', 'Oracle Database', 'PostgreSQL', 'PostGIS'] },
  { id: 'tools', group: 'Tools', items: ['Git', 'GitLab', 'Jenkins', 'Red Hat Linux'] },
]

const contentId = (value: string) => encodeURIComponent(value.toLowerCase())

export const About = () => {
  return (
    <section id="about" aria-labelledby="about-title" className="section" data-screen-label="01 About" style={{ background: 'var(--bg-2)' }}>
      <SectionRail num="01" label="About" />

      <BigNumber
        titleId="about-title"
        n="01"
        kicker={
          <EditableText
            contentKey="about.kicker"
            label="About 상단 라벨"
            defaultValue="About me"
            as="span"
          />
        }
        label={
          <>
            <EditableText
              contentKey="about.heading"
              label="About 제목"
              defaultValue="일하는 방식과 경력"
              as="span"
            />
            <span style={{ color: 'var(--accent)' }}>.</span>
          </>
        }
      />

      <div
        className="about-grid"
        style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 56, alignItems: 'flex-start' }}
      >
        {/* LEFT — Bio statement */}
        <Reveal>
          <div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 11,
                color: 'var(--muted)',
                letterSpacing: '0.16em',
                textTransform: 'uppercase',
                marginBottom: 14,
              }}
            >
              <EditableText
                contentKey="about.statement.label"
                label="소개문 라벨"
                defaultValue="How I work"
                as="span"
              />
            </div>
            <p
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontSize: 'clamp(19px, 1.7vw, 24px)',
                lineHeight: 1.45,
                letterSpacing: '-0.02em',
                fontWeight: 500,
                color: 'var(--ink)',
                wordBreak: 'keep-all',
                textWrap: 'pretty',
              }}
            >
              <EditableText
                contentKey="about.statement.primary"
                label="소개문 첫 문단"
                defaultValue="기능을 요청받으면 담당자가 어떤 정보를 보고 무엇을 결정하는지 먼저 묻습니다."
                as="span"
                multiline
              />
            </p>
            <EditableText
              contentKey="about.statement.secondary"
              label="소개문 두 번째 문단"
              defaultValue={'심리학을 전공하고 상담과 강의를 하면서 상대의 이야기를 듣고 요점을 짚는 법을 배웠습니다. 개발할 때도 담당자가 설명한 업무를 순서대로 정리하고, 동료들과 어떤 데이터를 어느 화면에 보여 줄지 정합니다.\n\n오류의 원인을 찾거나 코드를 검토할 때는 생성형 AI에 문제 상황과 예상 동작을 설명합니다. AI가 제안한 방법은 기존 코드와 실제 실행 결과를 대조해 검증합니다.'}
              as="p"
              multiline
              style={{
                marginTop: 18,
                marginBottom: 0,
                fontSize: 14.5,
                lineHeight: 1.65,
                color: 'var(--ink-2)',
                maxWidth: 520,
                wordBreak: 'keep-all',
                textWrap: 'pretty',
              }}
            />
          </div>
        </Reveal>

        {/* RIGHT — Career timeline */}
        <Reveal delay={120}>
          <div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 11,
                color: 'var(--muted)',
                letterSpacing: '0.16em',
                textTransform: 'uppercase',
                marginBottom: 14,
              }}
            >
              <EditableText
                contentKey="about.career.label"
                label="경력 타임라인 라벨"
                defaultValue="포스웨이브 · 책임연구원"
                as="span"
              />
            </div>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, borderTop: '1px solid var(--line)' }}>
              {careerData.map((row, i) => (
                <li
                  key={row.id}
                  className="career-row"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '100px 1fr',
                    gap: 20,
                    padding: '14px 0',
                    borderBottom: '1px solid var(--line)',
                    position: 'relative',
                    transition: 'padding-left 0.4s cubic-bezier(0.2,0.7,0.2,1)',
                  }}
                >
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11,
                      color: 'var(--muted)',
                      letterSpacing: '0.1em',
                      paddingTop: 2,
                    }}
                  >
                    <EditableText
                      contentKey={`about.career.${row.id}.year`}
                      label={`경력 ${i + 1} 기간`}
                      defaultValue={row.year}
                      as="span"
                    />
                  </div>
                  <div>
                    <div
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 16,
                        fontWeight: 600,
                        letterSpacing: '-0.015em',
                        color: 'var(--ink)',
                        marginBottom: 2,
                      }}
                    >
                      <EditableText
                        contentKey={`about.career.${row.id}.project`}
                        label={`경력 ${i + 1} 프로젝트`}
                        defaultValue={row.project}
                        as="span"
                      />
                    </div>
                    <div
                      style={{
                        fontSize: 12.5,
                        color: 'var(--accent)',
                        marginBottom: 6,
                        letterSpacing: '-0.01em',
                        fontWeight: 500,
                      }}
                    >
                      <EditableText
                        contentKey={`about.career.${row.id}.role`}
                        label={`경력 ${i + 1} 직무`}
                        defaultValue={row.role}
                        as="span"
                      />
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 13,
                        lineHeight: 1.55,
                        color: 'var(--ink-2)',
                        wordBreak: 'keep-all',
                        textWrap: 'pretty',
                      }}
                    >
                      <EditableText
                        contentKey={`about.career.${row.id}.description`}
                        label={`경력 ${i + 1} 설명`}
                        defaultValue={row.desc}
                        as="span"
                        multiline
                      />
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      </div>

      {/* Skills strip */}
      <Reveal delay={220}>
        <div
          className="skills-grid"
          style={{
            marginTop: 40,
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 0,
            borderTop: '1px solid var(--line)',
            borderBottom: '1px solid var(--line)',
          }}
        >
          {skills.map((g, i) => (
            <div key={g.group} style={{ padding: '16px 20px', borderLeft: i === 0 ? 'none' : '1px solid var(--line)' }}>
              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 10,
                  color: 'var(--muted)',
                  letterSpacing: '0.16em',
                  textTransform: 'uppercase',
                  marginBottom: 10,
                }}
              >
                <EditableText
                contentKey={`about.skills.${g.id}.group`}
                  label={`기술 그룹 ${i + 1} 이름`}
                  defaultValue={g.group}
                  as="span"
                />
              </div>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {g.items.map((s, itemIndex) => (
                  <li key={s} style={{ fontSize: 13.5, color: 'var(--ink)', letterSpacing: '-0.01em', fontWeight: 500 }}>
                    <EditableText
                      contentKey={`about.skills.${g.id}.items.${contentId(s)}`}
                      label={`기술 그룹 ${i + 1} 항목 ${itemIndex + 1}`}
                      defaultValue={s}
                      as="span"
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Reveal>

      <style>{`
        .career-row:hover { padding-left: 12px !important; }
        .career-row:hover::before {
          content: ''; position: absolute; left: -12px; top: 26px;
          width: 6px; height: 6px; border-radius: 50%; background: var(--accent);
        }
      `}</style>
    </section>
  )
}
