import { afterEach, describe, expect, it, vi } from "vitest";
import { connectOneDriveWithPopup } from "./onedrive-connect.client";
import { completeOneDriveConnect, startOneDriveConnect } from "./onedrive-auth.functions";

vi.mock("./onedrive-auth.functions", () => ({
  startOneDriveConnect: vi.fn(),
  completeOneDriveConnect: vi.fn(),
}));

afterEach(() => vi.restoreAllMocks());

describe("OneDrive popup failure", () => {
  it("rejects a trusted failure without exchanging or saving a connection", async () => {
    const popup = { closed: false, close: vi.fn(), location: { href: "" } };
    vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
    vi.mocked(startOneDriveConnect).mockResolvedValue({ authorizationUrl: "https://login.microsoftonline.com/" });
    vi.mocked(completeOneDriveConnect).mockClear();
    const connection = connectOneDriveWithPopup();
    const rejection = expect(connection).rejects.toBeInstanceOf(Error);
    await Promise.resolve();
    window.dispatchEvent(new MessageEvent("message", {
      origin: window.location.origin,
      source: popup as unknown as Window,
      data: { type: "appUserConnectorOAuthFailed", connectorId: "microsoft_onedrive", error: "token_exchange_failed" },
    }));
    await rejection;
    expect(popup.close).toHaveBeenCalled();
    expect(completeOneDriveConnect).not.toHaveBeenCalled();
  });
});