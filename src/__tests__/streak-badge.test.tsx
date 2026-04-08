import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { StreakBadge } from "@/components/features/study-plan/streak-badge";

describe("StreakBadge", () => {
  it("shows call to action when streak is 0", () => {
    render(<StreakBadge streak={0} />);
    expect(screen.getByText("Start a streak")).toBeInTheDocument();
  });

  it("shows the streak count for active streaks", () => {
    render(<StreakBadge streak={5} />);
    expect(screen.getByText("5d")).toBeInTheDocument();
  });

  it("shows 1 day streak", () => {
    render(<StreakBadge streak={1} />);
    expect(screen.getByText("1d")).toBeInTheDocument();
  });

  it("applies amber color for 3-6 day streaks", () => {
    const { container } = render(<StreakBadge streak={4} />);
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("text-amber-700");
  });

  it("applies orange color for 7+ day streaks", () => {
    const { container } = render(<StreakBadge streak={10} />);
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("text-orange-700");
  });

  it("applies default color for 1-2 day streaks", () => {
    const { container } = render(<StreakBadge streak={2} />);
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("text-foreground");
  });
});
