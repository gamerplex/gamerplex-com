import { afterEach, describe, expect, it, vi } from "vitest";

import { deviceAppName, deviceLocation, listDevices, toDeviceSession } from "../client";

const RAW = {
  id: "0b6f9d0e-1111-4222-8333-444455556666",
  deviceName: "Johnny Desktop",
  os: "Windows 11",
  app: "launcher",
  createdAt: "2026-10-01T00:00:00Z",
  lastSeenAt: "2026-10-16T00:00:00Z",
  lastIp: "203.0.113.7",
};

afterEach(() => vi.unstubAllGlobals());

describe("device sessions", () => {
  it("never carries lastIp into the UI model", () => {
    const d = toDeviceSession(RAW);
    expect(Object.keys(d)).not.toContain("lastIp");
    expect(JSON.stringify(d)).not.toContain("203.0.113.7");
  });

  it("shows a location only for a known city", () => {
    expect(deviceLocation({ city: "Davao", country: "PH" })).toBe("Davao, PH");
    expect(deviceLocation({ city: "Davao", country: "unknown" })).toBe("Davao");
    expect(deviceLocation({ city: "unknown", country: "PH" })).toBeNull();
    expect(deviceLocation({ city: "Unknown", country: null })).toBeNull();
    expect(deviceLocation({ city: null, country: "PH" })).toBeNull();
    expect(toDeviceSession({ ...RAW, city: " unknown " }).city).toBeNull();
  });

  it("names the apps", () => {
    expect(deviceAppName("launcher")).toBe("Gamerplex Launcher");
    expect(deviceAppName("omega-3d")).toBe("Omega City");
    expect(deviceAppName("something-new")).toBe("Desktop app");
  });

  it("separates offline, signed out and a malformed body", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("net")));
    expect(await listDevices()).toEqual({ ok: false, error: "offline" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 401 })));
    expect(await listDevices()).toEqual({ ok: false, error: "unauthenticated" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 200 })));
    expect(await listDevices()).toEqual({ ok: false, error: "failed" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ devices: [RAW] })));
    const r = await listDevices();
    expect(r.ok && r.value[0].deviceName).toBe("Johnny Desktop");
  });
});
