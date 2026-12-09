import type { APIRoute } from 'astro';
import { renderOg } from '../lib/og';
import { SITE } from '../lib/site';

export const GET: APIRoute = async () => {
  const png = await renderOg({
    title: SITE.name,
    description: SITE.bio,
    footerLeft: 'notes',
    footerRight: 'homelab  ·  models  ·  platform  ·  retro',
  });

  return new Response(new Uint8Array(png), {
    headers: { 'Content-Type': 'image/png' },
  });
};
