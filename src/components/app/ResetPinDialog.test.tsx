import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ResetPinDialog } from "./ResetPinDialog";
import { UnlockDialog } from "./FileActions";

const auth = vi.hoisted(() => ({
  level: "aal1",
  challengeAndVerify: vi.fn(),
  getAuthenticatorAssuranceLevel: vi.fn(),
  listFactors: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      mfa: {
        getAuthenticatorAssuranceLevel: auth.getAuthenticatorAssuranceLevel,
        listFactors: auth.listFactors,
        challengeAndVerify: auth.challengeAndVerify,
      },
    },
  },
}));

beforeEach(() => {
  auth.level = "aal1";
  auth.getAuthenticatorAssuranceLevel.mockImplementation(async () => ({
    data: { currentLevel: auth.level, nextLevel: "aal2" },
    error: null,
  }));
  auth.listFactors.mockResolvedValue({ data: { totp: [{ id: "factor-1" }] }, error: null });
  auth.challengeAndVerify.mockImplementation(async () => {
    auth.level = "aal2";
    return { error: null };
  });
});
afterEach(cleanup);

it("requires fresh 2FA, then goes directly to the new-PIN screen even after AAL2 sign-in", async () => {
  auth.level = "aal2";
  const onReset = vi.fn(async () => {});
  const onOpenChange = vi.fn();
  render(<ResetPinDialog folder="Private" onOpenChange={onOpenChange} onReset={onReset} />);

  fireEvent.change(await screen.findByLabelText("Authenticator code"), {
    target: { value: "123456" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Verify" }));
  expect(auth.challengeAndVerify).toHaveBeenCalledWith({ factorId: "factor-1", code: "123456" });

  fireEvent.change(await screen.findByLabelText("New 6-digit PIN"), {
    target: { value: "654321" },
  });
  fireEvent.change(screen.getByLabelText("Confirm new PIN"), { target: { value: "654321" } });
  fireEvent.click(screen.getByRole("button", { name: "Reset PIN" }));
  await waitFor(() => expect(onReset).toHaveBeenCalledExactlyOnceWith("654321"));
  expect(onOpenChange).toHaveBeenCalledWith(false);
});

it("lets a locked-folder user choose PIN reset", () => {
  const onResetPin = vi.fn();
  render(
    <UnlockDialog
      folder="Private"
      onOpenChange={() => {}}
      onUnlock={async () => false}
      onResetPin={onResetPin}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Forgot PIN? Reset it" }));
  expect(onResetPin).toHaveBeenCalledOnce();
});
