import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QuizQuestion } from "../components/QuizQuestion";

const mcq = {
  id: "q1",
  type: "mcq",
  prompt: "What is 2 + 2?",
  options: ["3", "4", "5"],
  difficulty: "easy",
  concept: "arithmetic",
  hints: ["count on fingers"],
};

function setup(props = {}) {
  const p = {
    question: mcq,
    mode: "test",
    onPracticeAnswer: vi.fn().mockResolvedValue({ correct: true }),
    onRecord: vi.fn(),
    onNext: vi.fn(),
    isLast: false,
    ...props,
  };
  render(<QuizQuestion {...p} />);
  return p;
}

describe("QuizQuestion", () => {
  it("renders prompt, options and difficulty", () => {
    setup();
    expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
    expect(screen.getByText("4") || screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("easy")).toBeInTheDocument();
  });

  it("test mode records answer and advances", () => {
    const p = setup();
    fireEvent.click(screen.getAllByRole("radio")[1]);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(p.onRecord).toHaveBeenCalled();
    expect(p.onNext).toHaveBeenCalled();
  });

  it("practice mode shows instant feedback", async () => {
    const p = setup({ mode: "practice" });
    fireEvent.click(screen.getAllByRole("radio")[1]);
    fireEvent.click(screen.getByRole("button", { name: /check/i }));
    await waitFor(() => expect(p.onPracticeAnswer).toHaveBeenCalled());
    expect(await screen.findByText(/correct/i)).toBeInTheDocument();
  });

  it("hints button reveals hint text", () => {
    setup({ mode: "practice" });
    fireEvent.click(screen.getByRole("button", { name: /next hint/i }));
    expect(screen.getByText("count on fingers")).toBeInTheDocument();
  });

  it("renders short_answer as textarea", () => {
    setup({ question: { ...mcq, id: "q2", type: "short_answer", options: null, prompt: "Explain X" } });
    expect(screen.getByPlaceholderText(/your answer/i)).toBeInTheDocument();
  });
});
