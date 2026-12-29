import { describe, it, expect } from "vitest";
import { chunkText } from "../src/message/markdown.js";

describe("chunkText 消息分块", () => {
  it("短文本不分块", () => {
    expect(chunkText("你好")).toEqual(["你好"]);
  });
  it("超长文本按 maxLen 分块", () => {
    const chunks = chunkText("a".repeat(9500));
    expect(chunks.length).toBe(3);
    expect(chunks.join("")).toBe("a".repeat(9500));
  });
  it("优先在段落边界切分", () => {
    const chunks = chunkText("a".repeat(3000) + "\n\n" + "b".repeat(3000));
    expect(chunks).toHaveLength(2);
  });
});
