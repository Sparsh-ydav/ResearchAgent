import { inflateSync } from "node:zlib";

/** The text of each page of a PDF made by pdfkit, one line per baseline. Enough for tests; not a general reader. */
export function pdfPages(pdf: Uint8Array): string[] {
  const raw = Buffer.from(pdf).toString("latin1");
  const objects = new Map<number, string>();
  for (const [, id, body] of raw.matchAll(/(?:^|\n)(\d+) 0 obj\n([\s\S]*?)\nendobj/g)) objects.set(Number(id), body);
  const stream = (id: number) => {
    const body = objects.get(id)!;
    const data = Buffer.from(body.slice(body.indexOf("stream\n") + 7, body.lastIndexOf("\nendstream")), "latin1");
    return (body.includes("/FlateDecode") ? inflateSync(data) : data).toString("latin1");
  };
  const unicode = (hex: string) => Buffer.from(hex, "hex").swap16().toString("utf16le");

  const maps = new Map<number, Map<number, string>>();
  const fontMap = (id: number) => {
    if (!maps.has(id)) {
      const map = new Map<number, string>();
      const cmap = stream(Number(/\/ToUnicode (\d+) 0 R/.exec(objects.get(id)!)![1]));
      for (const [, first, list] of cmap.matchAll(/<([0-9a-f]+)> <[0-9a-f]+> \[([^\]]*)\]/gi)) {
        [...list.matchAll(/<([0-9a-f ]*)>/gi)].forEach(([, hex], i) => map.set(parseInt(first, 16) + i, unicode(hex.replace(/ /g, ""))));
      }
      maps.set(id, map);
    }
    return maps.get(id)!;
  };

  const kids = [...objects.values()].filter((body) => /\/Type \/Pages\b/.test(body)).flatMap((body) => [...body.matchAll(/(\d+) 0 R/g)].map((m) => Number(m[1])));
  return kids.map((page) => {
    const body = objects.get(page)!;
    const resources = objects.get(Number(/\/Resources (\d+) 0 R/.exec(body)![1]))!;
    const fonts = new Map([...resources.matchAll(/\/(F\d+) (\d+) 0 R/g)].map((m) => [m[1], Number(m[2])]));
    let out = "";
    let line = "";
    let font = "";
    for (const [, y, name, glyphs] of stream(Number(/\/Contents (\d+) 0 R/.exec(body)![1])).matchAll(/1 0 0 1 \S+ (\S+) Tm|\/(F\d+) \S+ Tf|\[([^\]]*)\] TJ/g)) {
      if (name) font = name;
      else if (y !== undefined) {
        if (y !== line) out += "\n";
        line = y;
      } else {
        const map = fontMap(fonts.get(font)!);
        for (const [, hex] of glyphs.matchAll(/<([0-9a-f]+)>/gi)) for (const code of hex.match(/.{4}/g)!) out += map.get(parseInt(code, 16)) ?? "\u0000";
      }
    }
    return out.trim();
  });
}

/** All of its text on one line, so that line breaks don't matter. */
export const pdfText = (pdf: Uint8Array) => pdfPages(pdf).join("\n").replace(/\s+/g, " ");
