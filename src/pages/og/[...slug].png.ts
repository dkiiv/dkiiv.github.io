import type { APIRoute } from 'astro';
import { formatDate, getPosts } from '../../lib/posts';
import { renderOg, tagLine } from '../../lib/og';

export async function getStaticPaths() {
  const posts = await getPosts();
  return posts.map((post) => ({
    params: { slug: post.id },
  }));
}

function paramSlug(slug: string | undefined): string {
  return slug ?? '';
}

export const GET: APIRoute = async ({ params }) => {
  const id = paramSlug(params.slug);
  const post = (await getPosts()).find((entry) => entry.id === id);
  if (!post) {
    return new Response('Not found', { status: 404 });
  }

  const png = await renderOg({
    title: post.data.title,
    description: post.data.description,
    footerLeft: formatDate(post.data.date),
    footerRight: tagLine(post.data.tags),
  });

  return new Response(new Uint8Array(png), {
    headers: { 'Content-Type': 'image/png' },
  });
};
