/** Keyset cursor over (sort time DESC, id DESC) – stable under inserts (TRD §9). */
export interface CursorKey {
  t: string;
  id: string;
}

export function encodeCursor(k: CursorKey): string {
  return Buffer.from(JSON.stringify(k)).toString("base64url");
}

export function decodeCursor(c: string | null | undefined): CursorKey | null {
  if (!c) return null;
  try {
    const v = JSON.parse(Buffer.from(c, "base64url").toString("utf8"));
    if (typeof v?.t === "string" && typeof v?.id === "string") return v;
  } catch {
    /* fall through */
  }
  throw new Error("INVALID_CURSOR");
}

/** In-memory keyset pagination for demo data, using the same cursor format as live. */
export function paginate<T>(items: T[], key: (x: T) => CursorKey, cursor: string | null | undefined, limit: number) {
  const sorted = [...items].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    return ka.t === kb.t ? kb.id.localeCompare(ka.id) : kb.t.localeCompare(ka.t);
  });
  const after = decodeCursor(cursor);
  const start = after
    ? sorted.findIndex((x) => {
        const k = key(x);
        return k.t < after.t || (k.t === after.t && k.id < after.id);
      })
    : 0;
  const slice = start < 0 ? [] : sorted.slice(start, start + limit);
  const more = start >= 0 && start + limit < sorted.length;
  return { items: slice, next_cursor: more ? encodeCursor(key(slice[slice.length - 1])) : null };
}
