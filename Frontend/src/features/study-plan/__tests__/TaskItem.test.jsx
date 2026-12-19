import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TaskItem } from "../components/TaskItem";

const task = {
  id: "t1",
  type: "read",
  title: "Read chapter 1",
  est_minutes: 25,
  status: "pending",
  actual_minutes: 0,
};

function setup(overrides = {}) {
  const props = {
    task,
    onToggle: vi.fn(),
    onRemove: vi.fn(),
    onMoveUp: vi.fn(),
    onMoveDown: vi.fn(),
    isFirst: false,
    isLast: false,
    ...overrides,
  };
  render(<ul><TaskItem {...props} /></ul>);
  return props;
}

describe("TaskItem", () => {
  it("renders title, type badge and minutes", () => {
    setup();
    expect(screen.getByText("Read chapter 1")).toBeInTheDocument();
    expect(screen.getByText("25 min")).toBeInTheDocument();
    expect(screen.getByText("read")).toBeInTheDocument();
  });

  it("calls onToggle when checkbox changes", () => {
    const props = setup();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(props.onToggle).toHaveBeenCalledWith("t1");
  });

  it("shows done state with line-through", () => {
    setup({ task: { ...task, status: "done" } });
    const el = screen.getByText("Read chapter 1");
    expect(el.className).toContain("line-through");
  });

  it("disables move buttons at boundaries", () => {
    setup({ isFirst: true, isLast: true });
    expect(screen.getByLabelText("Move up")).toBeDisabled();
    expect(screen.getByLabelText("Move down")).toBeDisabled();
  });

  it("calls onRemove", () => {
    const props = setup();
    fireEvent.click(screen.getByLabelText("Remove task"));
    expect(props.onRemove).toHaveBeenCalled();
  });
});
