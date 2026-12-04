import { describe, expect, it } from "vitest";
import { formatBusinessNumber, isValidBusinessNumber } from "@/lib/contracts/businessNumber";

describe("lib/contracts/businessNumber", () => {
  it("accepts a known valid business number (with or without dashes)", () => {
    expect(isValidBusinessNumber("123-45-67891")).toBe(true);
    expect(isValidBusinessNumber("1234567891")).toBe(true);
  });

  it("rejects a tampered digit", () => {
    expect(isValidBusinessNumber("123-45-67892")).toBe(false);
  });

  it("rejects the wrong length", () => {
    expect(isValidBusinessNumber("123-45-678")).toBe(false);
    expect(isValidBusinessNumber("")).toBe(false);
  });

  it("formats digits into 000-00-00000 as they're typed", () => {
    expect(formatBusinessNumber("123")).toBe("123");
    expect(formatBusinessNumber("12345")).toBe("123-45");
    expect(formatBusinessNumber("1234567891")).toBe("123-45-67891");
    expect(formatBusinessNumber("123-45-67891extra")).toBe("123-45-67891");
  });
});
