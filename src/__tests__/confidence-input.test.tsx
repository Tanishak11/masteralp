import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ConfidenceInput } from "@/components/features/confidence/confidence-input";

describe("ConfidenceInput", () => {
  it("renders all confidence levels", () => {
    render(<ConfidenceInput value={null} onChange={() => {}} />);
    expect(screen.getByText("Guessing")).toBeInTheDocument();
    expect(screen.getByText("Not sure")).toBeInTheDocument();
    expect(screen.getByText("Somewhat")).toBeInTheDocument();
    expect(screen.getByText("Confident")).toBeInTheDocument();
    expect(screen.getByText("Very confident")).toBeInTheDocument();
  });

  it("shows the prompt text", () => {
    render(<ConfidenceInput value={null} onChange={() => {}} />);
    expect(screen.getByText("How confident are you in this answer?")).toBeInTheDocument();
  });

  it("calls onChange with the correct numeric value on click", () => {
    const onChange = vi.fn();
    render(<ConfidenceInput value={null} onChange={onChange} />);
    fireEvent.click(screen.getByText("Confident"));
    expect(onChange).toHaveBeenCalledWith(4);
  });

  it("calls onChange for each level value", () => {
    const onChange = vi.fn();
    render(<ConfidenceInput value={null} onChange={onChange} />);

    fireEvent.click(screen.getByText("Guessing"));
    expect(onChange).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByText("Not sure"));
    expect(onChange).toHaveBeenCalledWith(2);

    fireEvent.click(screen.getByText("Somewhat"));
    expect(onChange).toHaveBeenCalledWith(3);

    fireEvent.click(screen.getByText("Very confident"));
    expect(onChange).toHaveBeenCalledWith(5);
  });

  it("applies active styling to selected value", () => {
    render(<ConfidenceInput value={4} onChange={() => {}} />);
    const button = screen.getByRole("radio", { name: "Confident" });
    // Active state combines a stronger ring + scale + weight so the click
    // is unmistakable. See confidence-input.tsx active-branch className.
    expect(button.className).toContain("ring-2");
    expect(button.className).toContain("scale-105");
    expect(button.className).toContain("font-semibold");
    expect(button).toHaveAttribute("aria-checked", "true");
    expect(button).toHaveAttribute("aria-pressed", "true");
  });

  it("does not apply active styling to unselected values", () => {
    render(<ConfidenceInput value={4} onChange={() => {}} />);
    const button = screen.getByRole("radio", { name: "Guessing" });
    expect(button.className).not.toContain("ring-2");
    expect(button.className).not.toContain("scale-105");
    expect(button).toHaveAttribute("aria-checked", "false");
  });
});
