function createSlugger() {
  const seen = new Map();
  return (value) => {
    const base =
      value
        .trim()
        .toLowerCase()
        .replace(/['’]/g, '')
        .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
        .replace(/^-+|-+$/g, '') || 'section';
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  };
}

function element(tagName, properties, children = []) {
  return { type: 'element', tagName, properties, children };
}

/** Heading links, scrollable tables, and external-link attrs for Markdown and MDX. */
export function prosePlugin() {
  const slug = createSlugger();
  return {
    name: 'prose',
    element: [
      {
        filter: ['h2', 'h3', 'h4'],
        visit(node, ctx) {
          const id = slug(ctx.textContent(node));
          return element(
            node.tagName,
            { ...node.properties, id },
            [
              ...(node.children ?? []),
              element(
                'a',
                {
                  href: `#${id}`,
                  className: ['heading-anchor'],
                  ariaLabel: 'Permalink to this section',
                },
                [],
              ),
            ],
          );
        },
      },
      {
        filter: ['table'],
        visit(node) {
          return element('div', { className: ['table-wrap'] }, [node]);
        },
      },
      {
        filter: ['a'],
        visit(node, ctx) {
          const href = node.properties?.href;
          if (typeof href !== 'string' || !/^https?:\/\//i.test(href)) return;
          ctx.setProperty(node, 'target', '_blank');
          const current = node.properties?.rel;
          const parts = Array.isArray(current)
            ? current.map(String)
            : String(current ?? '').split(/\s+/);
          const rel = new Set(parts.filter(Boolean));
          rel.add('noopener');
          rel.add('noreferrer');
          ctx.setProperty(node, 'rel', [...rel].join(' '));
        },
      },
    ],
  };
}
