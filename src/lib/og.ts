import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';

const fontDir = join(process.cwd(), 'src/assets/fonts');

const WIDTH = 1200;
const HEIGHT = 630;
const TEXT_WIDTH = 1056;

type Style = Record<string, string | number>;
type Node = {
  type: 'div';
  props: {
    style: Style;
    children?: string | Node | Array<string | Node>;
  };
};

interface OgInput {
  title: string;
  description?: string;
  footerLeft?: string;
  footerRight?: string;
}

let fontsPromise: Promise<Buffer[]> | undefined;

function loadFonts(): Promise<Buffer[]> {
  fontsPromise ??= Promise.all([
    readFile(join(fontDir, 'IBMPlexSans-Regular.ttf')),
    readFile(join(fontDir, 'IBMPlexSans-Medium.ttf')),
  ]);
  return fontsPromise;
}

function el(style: Style, children?: string | Node | Array<string | Node>): Node {
  return {
    type: 'div',
    props: {
      style: { display: 'flex', ...style },
      children,
    },
  };
}

function shorten(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const base = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${base.trimEnd()}…`;
}

function titleSize(title: string): number {
  const length = [...title].length;
  if (length > 80) return 36;
  if (length > 48) return 42;
  if (length > 24) return 48;
  return 56;
}

export async function renderOg(input: OgInput): Promise<Buffer> {
  const [regular, medium] = await loadFonts();
  const title = shorten(input.title, 110);
  const description = input.description ? shorten(input.description, 150) : '';
  const footerLeft = input.footerLeft?.trim() ?? '';
  const footerRight = input.footerRight?.trim() ?? '';

  const body: Node[] = [
    el({ fontSize: 22, fontWeight: 400, color: '#555' }, 'dkiiv'),
    el({ flexDirection: 'column', width: TEXT_WIDTH }, [
      el(
        {
          fontSize: titleSize(title),
          fontWeight: 500,
          lineHeight: 1.15,
          color: '#111',
          width: TEXT_WIDTH,
        },
        title,
      ),
      ...(description
        ? [
            el(
              {
                marginTop: 20,
                fontSize: 26,
                fontWeight: 400,
                lineHeight: 1.35,
                color: '#333',
                width: TEXT_WIDTH,
              },
              description,
            ),
          ]
        : []),
    ]),
    el({ flexDirection: 'column', width: TEXT_WIDTH }, [
      el({ width: TEXT_WIDTH, height: 1, backgroundColor: '#e5e5e5', marginBottom: 18 }),
      el(
        {
          width: TEXT_WIDTH,
          justifyContent: 'space-between',
          fontSize: 20,
          fontWeight: 400,
          color: '#666',
        },
        [el({}, footerLeft || ' '), el({}, footerRight || ' ')],
      ),
    ]),
  ];

  const tree = el(
    {
      width: WIDTH,
      height: HEIGHT,
      flexDirection: 'column',
      backgroundColor: '#fff',
      fontFamily: 'IBM Plex Sans',
    },
    [
      el(
        {
          flexDirection: 'column',
          flexGrow: 1,
          justifyContent: 'space-between',
          padding: '64px 72px',
        },
        body,
      ),
    ],
  );

  const svg = await satori(tree, {
    width: WIDTH,
    height: HEIGHT,
    fonts: [
      { name: 'IBM Plex Sans', data: regular, weight: 400, style: 'normal' },
      { name: 'IBM Plex Sans', data: medium, weight: 500, style: 'normal' },
    ],
  });

  return new Resvg(svg, {
    fitTo: { mode: 'width', value: WIDTH },
    font: { loadSystemFonts: false },
  })
    .render()
    .asPng();
}

export function tagLine(tags: string[]): string {
  const shown = tags.slice(0, 3);
  if (shown.length === 0) return '';
  const extra = tags.length - shown.length;
  const text = shown.join('   ·   ');
  return extra > 0 ? `${text}   +${extra}` : text;
}
