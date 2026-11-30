import { expect, it } from "vitest";
import { isAuthError } from "./auth-errors";

it("treats expired or missing sign-ins as auth errors", () => {
  for (const m of ["Unauthorized", "401: No authorization header", "JWT expired", "Invalid Refresh Token: Refresh Token Not Found", "Auth session missing!"]) expect(isAuthError(new Error(m))).toBe(true);
});
it("does not treat OneDrive or network problems as auth errors", () => {
  for (const m of ["ONEDRIVE_NOT_CONNECTED", "Failed to fetch", "Graph 503"]) expect(isAuthError(new Error(m))).toBe(false);
});
