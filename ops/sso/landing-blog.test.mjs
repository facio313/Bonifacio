import assert from 'node:assert/strict';
import test from 'node:test';

import { publishedBlogPosts } from '../../src/blog.config.ts';

const article = {
  slug: 'a-note',
  title: '글 제목',
  category: '개발',
  excerpt: '요약',
  publishedAt: '2026-12-04T10:00:00Z',
  readingMinutes: 2,
};

test('blog preview keeps usable posts in order when individual items are invalid', async (t) => {
  const second = { ...article, slug: '두-번째-글', publishedAt: null };
  const items = [
    article,
    { ...article, publishedAt: 'bad-date' },
    { ...article, slug: '../bad-path' },
    { ...article, slug: '\ud800' },
    second,
  ];
  const { signal } = new AbortController();
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/blog/api/posts?limit=3');
    assert.equal(options.signal, signal);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    return Response.json({ items });
  });
  assert.deepEqual(await publishedBlogPosts(signal), { posts: [article, second], partial: true });
});

test('a valid empty blog differs from an unusable or malformed response', async (t) => {
  const { signal } = new AbortController();
  const payloads = [{ items: [] }, { items: [null, { ...article, readingMinutes: 0 }] }, {}];
  t.mock.method(globalThis, 'fetch', async () => Response.json(payloads.shift()));
  assert.deepEqual(await publishedBlogPosts(signal), { posts: [], partial: false });
  await assert.rejects(publishedBlogPosts(signal), /No usable Blog posts/);
  await assert.rejects(publishedBlogPosts(signal), /Invalid Blog list/);
});

test('a new request after a failed response succeeds and limits the preview to three posts', async (t) => {
  const items = [1, 2, 3, 4].map((n) => ({ ...article, slug: `note-${n}` }));
  const replies = [new Response(null, { status: 502 }), Response.json({ items })];
  t.mock.method(globalThis, 'fetch', async () => replies.shift());
  await assert.rejects(publishedBlogPosts(new AbortController().signal), /Blog list unavailable/);
  assert.deepEqual(await publishedBlogPosts(new AbortController().signal), {
    posts: items.slice(0, 3),
    partial: false,
  });
});
