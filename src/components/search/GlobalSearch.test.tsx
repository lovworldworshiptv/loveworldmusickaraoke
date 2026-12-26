import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GlobalSearch from "./GlobalSearch";

const mocks = vi.hoisted(() => ({ enabled: true, search: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/contexts/PlayerContext", () => ({ usePlayer: () => ({ playSong: vi.fn(), isPlaying: false, togglePlay: vi.fn() }) }));
vi.mock("@/contexts/FeatureContext", () => ({ useFeatures: () => ({ enabled: () => mocks.enabled }) }));
vi.mock("@/lib/contentSearch", () => ({ SEARCH_DEBOUNCE_MS: 1, SEARCH_PAGE_SIZE: 20, searchContent: async () => ({ songs: [], lyrics: [], titleIds: new Set(), articles: [], hasMore: false }), searchVoiceContent: vi.fn() }));
vi.mock("@/lib/sohStories", async (original) => ({ ...await original<typeof import("@/lib/sohStories")>(), searchSohStories: mocks.search }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => {
  const builder: any = { then: (resolve: any) => Promise.resolve({ data: [] }).then(resolve) };
  for (const method of ["select", "or", "eq", "ilike", "order", "limit"]) builder[method] = () => builder;
  return builder;
} } }));

function mount() {
  return render(<MemoryRouter><Routes>
    <Route path="/" element={<GlobalSearch open onOpenChange={() => {}} />} />
    <Route path="/soh-stories/story-one" element={<p>Story detail opened</p>} />
  </Routes></MemoryRouter>);
}
beforeEach(() => {
  mocks.enabled = true;
  mocks.search.mockReset().mockResolvedValue([{ id: "story-one", title: "The Miracle", song_title: "The Healing Christ", song_artist: "Loveworld Singers", status: "coming_soon", duration_seconds: 78 }]);
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);
describe("SOH Stories in platform search", () => {
  it("counts story-only results, offers a story filter and opens them with Enter", async () => {
    mount();
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "miracle" } });
    await screen.findByRole("region", { name: "SOH Stories results" });
    expect(screen.queryByText('No results for “miracle”')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "SOH Stories 1" }));
    expect(screen.getByRole("region", { name: "SOH Stories results" })).toBeVisible();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("Story detail opened")).toBeVisible();
  });
  it("does not search or show stories when the feature is off", async () => {
    mocks.enabled = false;
    mount();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "miracle" } });
    await waitFor(() => expect(screen.getByText('No results for “miracle”')).toBeVisible());
    expect(mocks.search).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "SOH Stories results" })).toBeNull();
  });
});