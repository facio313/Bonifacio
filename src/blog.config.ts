/** Public read routes of the separately deployed Blog app. */
export const BLOG_HREF = '/blog/' as const

export interface BlogPostPreview {
  slug: string
  title: string
  excerpt: string
  category: string
  publishedAt: string | null
  readingMinutes: number
}

function isPostPreview(value: unknown): value is BlogPostPreview {
  if (!value || typeof value !== 'object') return false
  const post = value as Record<string, unknown>
  return typeof post.slug === 'string' && post.slug.trim().length > 0
    && post.slug !== '.' && post.slug !== '..' && !/[/\\]/.test(post.slug)
    && !/[\uD800-\uDFFF]/u.test(post.slug)
    && typeof post.title === 'string' && post.title.trim().length > 0
    && typeof post.excerpt === 'string' && typeof post.category === 'string'
    && (post.publishedAt === null || (typeof post.publishedAt === 'string' && Number.isFinite(Date.parse(post.publishedAt))))
    && typeof post.readingMinutes === 'number' && Number.isInteger(post.readingMinutes) && post.readingMinutes > 0
}

export async function publishedBlogPosts(signal: AbortSignal) {
  const response = await fetch(`${BLOG_HREF}api/posts?limit=3`, {
    headers: { Accept: 'application/json' }, credentials: 'omit', redirect: 'error', signal,
  })
  if (!response.ok) throw new Error('Blog list unavailable')
  const data = await response.json()
  if (!Array.isArray(data?.items)) throw new Error('Invalid Blog list')
  const items: unknown[] = data.items
  const valid = items.filter(isPostPreview)
  if (items.length && !valid.length) throw new Error('No usable Blog posts')
  return { posts: valid.slice(0, 3), partial: valid.length !== items.length }
}
