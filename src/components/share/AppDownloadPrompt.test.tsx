import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Link, MemoryRouter } from "react-router-dom";
import AppDownloadPrompt, { APP_DOWNLOAD_URL } from "./AppDownloadPrompt";

const mocks = vi.hoisted(() => ({ native: false, log: vi.fn() }));
vi.mock("@/lib/median", () => ({ isMedianApp: () => mocks.native }));
vi.mock("@/lib/acquisitionAnalytics", () => ({ logAppDownloadClick: mocks.log }));

function mount(path = "/") {
  return render(<MemoryRouter initialEntries={[path]}><AppDownloadPrompt />
    <Link to="/albums?src=whatsapp">Open album</Link>
  </MemoryRouter>);
}

beforeEach(() => { mocks.native = false; mocks.log.mockClear(); localStorage.clear(); });
afterEach(cleanup);

describe("website app invitation", () => {
  it.each(["/", "/library?song=one&src=whatsapp", "/articles/documentary", "/playlists?src=kingschat", "/library?src=qr_card"])("invites visitors at %s", path => {
    mount(path);
    expect(screen.getByRole("link", { name: "GET APP" })).toHaveAttribute("href", "https://web.lwappstore.com/share/lW-APP-Y26-OO1356");
  });
  it("stays available after navigating without a floating prompt", () => {
    mount();
    expect(screen.queryByRole("region", { name: "Get the app" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Close app prompt" })).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Open album" }));
    expect(screen.getByRole("link", { name: "GET APP" })).toBeVisible();
  });
  it("tracks the app link without blocking it", () => {
    mount();
    const link = screen.getByRole("link", { name: "GET APP" });
    expect(link).toHaveAttribute("href", APP_DOWNLOAD_URL);
    expect(link).toHaveAttribute("target", "_blank");
    fireEvent.click(link);
    expect(mocks.log).toHaveBeenCalledWith("header_capsule");
  });
  it("does not invite installed native-app users", () => {
    mocks.native = true;
    mount();
    expect(screen.queryByRole("link", { name: "GET APP" })).toBeNull();
  });
  it("does not cover admin tools", () => {
    mount("/admin/artists");
    expect(screen.queryByRole("link", { name: "GET APP" })).toBeNull();
  });
  it("does not invite standalone installed-app users", () => {
    const media = vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    mount();
    expect(screen.queryByRole("link", { name: "GET APP" })).toBeNull();
    media.mockRestore();
  });
});