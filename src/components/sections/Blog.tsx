/* 03 — BLOG section: editorial preview for the separately deployed Blog app. */
import { useEffect, useRef, useState } from 'react'
import { BLOG_HREF, publishedBlogPosts } from '../../blog.config'
import type { BlogPostPreview } from '../../blog.config'
import { Arrow, Reveal } from '../atoms'
import { EditableLink, EditableText, useContentEditMode } from '../ContentEditor'
import { BigNumber, SectionRail } from '../Nav'

const BlogIndexMark = () => {
  const editMode = useContentEditMode()
  return (
    <div className="blog-index-mark" aria-hidden={!editMode}>
      <EditableText
        contentKey="blog.decoration.motto"
        label="블로그 장식 문구"
        defaultValue="Read · Think · Build"
        as="span"
      />
      <strong>
        <EditableText
          contentKey="blog.decoration.initial"
          label="블로그 장식 이니셜"
          defaultValue="B"
          as="span"
        />
        {!editMode && <span>.</span>}
      </strong>
      <EditableText
        contentKey="blog.decoration.index"
        label="블로그 장식 인덱스"
        defaultValue="03 / Journal"
        as="i"
      />
    </div>
  )
}

const publishDate = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'Asia/Seoul' })

const BlogPostRow = ({ post, index }: { post: BlogPostPreview; index: number }) => {
  const indexLabel = String(index + 1).padStart(2, '0')
  const publishLabel = post.publishedAt && publishDate.format(new Date(post.publishedAt))

  return (
    <Reveal delay={index * 90} className="blog-post-reveal">
      <EditableLink
        href={`${BLOG_HREF}posts/${encodeURIComponent(post.slug)}`}
        editingAs="div"
        className="blog-post-row"
      >
        <span className="blog-post-index">{indexLabel}</span>
        <span className="blog-post-body">
          <span className="blog-post-meta">
            <EditableText
              contentKey={`blog.posts.${post.slug}.category`}
              label={`${post.title} 카테고리`}
              defaultValue={post.category}
              as="span"
            />
            {publishLabel && <>
              <span aria-hidden="true">·</span>
              <EditableText
                contentKey={`blog.posts.${post.slug}.publishedAt`}
                label={`${post.title} 발행일`}
                defaultValue={publishLabel}
                as="span"
              />
            </>}
            <span aria-hidden="true">·</span>
            <EditableText
              contentKey={`blog.posts.${post.slug}.readTime`}
              label={`${post.title} 읽기 시간`}
              defaultValue={`읽는 시간 ${post.readingMinutes}분`}
              as="span"
            />
          </span>
          <EditableText
            contentKey={`blog.posts.${post.slug}.title`}
            label={`${post.title} 제목`}
            defaultValue={post.title}
            as="strong"
          />
          <EditableText
            contentKey={`blog.posts.${post.slug}.excerpt`}
            label={`${post.title} 요약`}
            defaultValue={post.excerpt}
            as="span"
            multiline
            className="blog-post-excerpt"
          />
        </span>
        <span className="blog-post-arrow" aria-hidden="true">
          <Arrow rotate={-45} size={16} />
        </span>
      </EditableLink>
    </Reveal>
  )
}

type Feed = { status: 'waiting' | 'loading' | 'error' }
  | { status: 'ready'; posts: BlogPostPreview[]; partial: boolean }

function useVisibleBlogPosts() {
  const section = useRef<HTMLElement>(null)
  const [feed, setFeed] = useState<Feed>({ status: 'waiting' })

  useEffect(() => {
    const element = section.current
    if (!element) return
    if (typeof IntersectionObserver === 'undefined') {
      setFeed({ status: 'loading' })
      return
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      setFeed({ status: 'loading' })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (feed.status !== 'loading') return
    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      controller.abort()
      setFeed({ status: 'error' })
    }, 10000)
    publishedBlogPosts(controller.signal).then((result) => {
      if (!controller.signal.aborted) setFeed({ status: 'ready', ...result })
    }).catch(() => {
      if (!controller.signal.aborted) setFeed({ status: 'error' })
    }).finally(() => window.clearTimeout(timeout))
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [feed.status])

  return { section, feed, retry: () => setFeed({ status: 'loading' }) }
}

export const Blog = () => {
  const { section, feed, retry } = useVisibleBlogPosts()
  return (
    <section
      ref={section}
      id="blog"
      aria-labelledby="blog-title"
      className="section blog-section"
      data-screen-label="03 Blog"
      style={{ background: 'var(--blog-bg)' }}
    >
      <SectionRail num="03" label="Blog" />

      <BigNumber
        titleId="blog-title"
        n="03"
        kicker={
          <EditableText
            contentKey="blog.kicker"
            label="Blog 상단 라벨"
            defaultValue="Latest notes · Journal"
            as="span"
          />
        }
        label={
          <>
            <EditableText
              contentKey="blog.heading"
              label="Blog 제목"
              defaultValue="만들며 알게 된 것들"
              as="span"
            />
            <span style={{ color: 'var(--accent)' }}>.</span>
          </>
        }
      />

      <div className="blog-layout">
        <Reveal className="blog-copy">
          <div className="blog-status">
            <span aria-hidden="true" />
            <EditableText
              contentKey="blog.status"
              label="블로그 상태 문구"
              defaultValue="Blog app · now open"
              as="span"
            />
          </div>
          <EditableText
            contentKey="blog.intro"
            label="블로그 소개 문단"
            defaultValue="개발과 AI, 오래 운영되는 시스템 사이에서 건진 생각을 짧게 기록합니다. 공개된 글은 블로그에서 바로 확인할 수 있습니다."
            as="p"
            multiline
          />
          <BlogIndexMark />
        </Reveal>

        <div className="blog-list" role="region" aria-label="최근 공개된 블로그 글">
          <p role="status" className="blog-post-excerpt">
            {feed.status === 'loading' && '최근 글을 불러오는 중입니다.'}
            {feed.status === 'error' && '최근 글을 불러오지 못했습니다. 블로그에서 글 목록을 확인할 수 있습니다.'}
            {feed.status === 'ready' && !feed.posts.length && '아직 공개된 글이 없습니다.'}
            {feed.status === 'ready' && feed.partial && '일부 글의 정보를 확인하지 못해 나머지 글만 표시합니다.'}
          </p>
          {feed.status === 'error' && <button type="button" className="blog-retry" onClick={retry}>다시 시도</button>}
          {feed.status === 'ready' && feed.posts.map((post, index) => (
            <BlogPostRow key={post.slug} post={post} index={index} />
          ))}
        </div>

        <Reveal delay={280} className="blog-action">
          <EditableLink href={BLOG_HREF} className="blog-all-link">
            <EditableText
              contentKey="blog.action"
              label="블로그 전체 보기 링크"
              defaultValue="블로그에서 모두 보기"
              as="span"
            />
            <Arrow rotate={-45} size={16} />
          </EditableLink>
        </Reveal>
      </div>
    </section>
  )
}
