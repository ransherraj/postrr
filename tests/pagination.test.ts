import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor } from "@/lib/pagination";

describe("cursor pagination", () => {
  it("round-trips createdAt and id", () => {
    const date = new Date("2026-01-02T03:04:05.000Z");
    const encoded = encodeCursor(date, "clxyz");
    expect(decodeCursor(encoded)).toEqual({
      createdAt: "2026-01-02T03:04:05.000Z",
      id: "clxyz",
    });
  });
});
