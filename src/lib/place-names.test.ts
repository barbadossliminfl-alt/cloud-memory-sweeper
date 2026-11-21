import { describe, expect, it } from "vitest";
import { placeLookupKey, validLocation, verifiedPlaceName } from "./place-names";

const miami = { lat: 25.875, lon: -80.125 };
describe("verified media locations", () => {
  it("accepts a nearby Miami result without losing west longitude", () => {
    expect(verifiedPlaceName(miami, { lat: "25.774", lon: "-80.194", address: { city: "Miami", state: "Florida", country: "United States", county: "Miami-Dade County" } })).toBe("Miami, Florida, United States");
  });
  it("rejects an India lookup result for Miami coordinates", () => {
    expect(verifiedPlaceName(miami, { lat: "25.875", lon: "80.125", address: { country: "India" } })).toBeNull();
  });
  it("never treats eastern and western coordinates as the same cached place", () => {
    expect(placeLookupKey(miami)).not.toBe(placeLookupKey({ lat: miami.lat, lon: 80.125 }));
  });
  it("does not guess a place from missing or invalid lookup coordinates", () => {
    expect(verifiedPlaceName(miami, { address: { country: "India" } })).toBeNull();
    expect(verifiedPlaceName(miami, { lat: "", lon: "", address: { country: "India" } })).toBeNull();
  });
  it("uses state or country when no city is available, never county or suburb", () => {
    expect(verifiedPlaceName(miami, { ...miami, address: { county: "Miami-Dade", suburb: "Some neighborhood", state: "Florida", country: "United States" } })).toBe("Florida, United States");
    expect(verifiedPlaceName(miami, { ...miami, address: { county: "Miami-Dade", country: "United States" } })).toBe("United States");
  });
  it("rejects invalid GPS instead of placing it on the map", () => {
    for (const [lat, lon] of [[NaN, 80], [25, Infinity], [91, 80], [25, 181], [0, 0]]) {
      expect(validLocation(lat, lon)).toBe(false);
    }
  });
});