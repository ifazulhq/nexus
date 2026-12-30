import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState, ErrorState, PermissionDeniedState } from "@/components/shared/state-views";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";

describe("NEXUS Pearl UI primitives", () => {
  it("disables Button and sets aria-busy while loading", () => {
    render(<Button isLoading>Saving</Button>);
    const btn = screen.getByRole("button", { name: /saving/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
  });

  it("renders StatusBadge with explicit text label", () => {
    render(<StatusBadge tone="healthy" label="Connected" />);
    expect(screen.getByText("Connected")).toBeInTheDocument();
  });

  it("renders EmptyState, ErrorState, and PermissionDeniedState clearly", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    const { rerender } = render(
      <EmptyState title="No tasks yet" description="Create your first task to begin." />,
    );
    expect(screen.getByText("No tasks yet")).toBeInTheDocument();

    rerender(<ErrorState description="Failed to reach server." onAction={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Failed to reach server.");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();

    rerender(<PermissionDeniedState />);
    expect(screen.getByRole("alert")).toHaveTextContent("Access restricted");
  });

  it("calls onConfirm when ConfirmDialog is approved", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        title="Delete record?"
        description="This action cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={onConfirm}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});
