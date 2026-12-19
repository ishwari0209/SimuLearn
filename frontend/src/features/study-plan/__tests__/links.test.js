import { describe, expect, it } from "vitest";
import { videoLink, chatbotLink } from "../integrations/chatbotLink";

describe("integration links", () => {
  it("chatbotLink pre-fills topic and language via query params", () => {
    const url = chatbotLink({ topic: "JavaScript", language: "hi", materialId: "m1" });
    expect(url).toContain("/dashboard/chatbot?");
    expect(url).toContain("topic=JavaScript");
    expect(url).toContain("lang=hi");
    expect(url).toContain("material=m1");
    expect(url).toContain("prefill=1");
  });

  it("videoLink pre-fills topic/level/language", () => {
    const url = videoLink({ topic: "Loops", level: "beginner", language: "mr" });
    expect(url).toContain("/dashboard/create-video?");
    expect(url).toContain("topic=Loops");
    expect(url).toContain("level=beginner");
    expect(url).toContain("lang=mr");
  });

  it("handles missing params gracefully", () => {
    expect(chatbotLink()).toContain("prefill=1");
  });
});
