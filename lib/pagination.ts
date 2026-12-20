export type Cursor = { createdAt: string; id: string };

export function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}::${id}`).toString("base64url");
}

export function decodeCursor(value?: string | null): Cursor | null {
  if (!value) return null;
  try {
    const raw = Buffer.from(value, "base64url").toString("utf8");
    const [createdAt, id] = raw.split("::");
    if (!createdAt || !id) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

export function cursorWhere(cursor: Cursor | null) {
  if (!cursor) return {};
  const date = new Date(cursor.createdAt);
  return {
    OR: [
      { createdAt: { lt: date } },
      { createdAt: date, id: { lt: cursor.id } },
    ],
  };
}

export function pageResult<T extends { createdAt: Date; id: string }>(
  rows: T[],
  take: number,
) {
  const hasMore = rows.length > take;
  const items = hasMore ? rows.slice(0, take) : rows;
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
  };
}
