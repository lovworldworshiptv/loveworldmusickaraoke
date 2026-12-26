import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import Discover from "./Discover";

const state = vi.hoisted(() => ({ storiesEnabled: true }));
vi.mock("@/contexts/FeatureContext", () => ({ useFeatures: () => ({ enabled: () => state.storiesEnabled }) }));
vi.mock("@/hooks/useIsAdmin", () => ({ useIsAdmin: () => ({ isAdmin: false }) }));
vi.mock("@/hooks/useIsEditor", () => ({ useIsEditor: () => ({ isEditor: false }) }));
vi.mock("@/components/layout/AppLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("@/components/search/GlobalSearch", () => ({ default: () => null }));
vi.mock("@/components/discover/PraiseNightCard", () => ({ default: () => null }));
vi.mock("@/hooks/useDiscoverCategories", () => ({ useDiscoverCategories: () => ({ data: [
  { id: "music", title: "Music", route: "/discover/music", gradient_from: "#111111", gradient_to: "#222222" },
  { id: "soh", title: "SOH Stories", route: "/soh-stories", gradient_from: "#111111", gradient_to: "#222222" },
] }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: [] }) }) }) }) } }));
afterEach(cleanup);
function mount() {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Discover /></MemoryRouter></QueryClientProvider>);
}
describe("Discover SOH Stories category", () => {
  it("offers a direct SOH Stories category when enabled", () => {
    state.storiesEnabled = true;
    mount();
    expect(screen.getByRole("link", { name: "SOH Stories SOH Stories" })).toHaveAttribute("href", "/soh-stories");
  });
  it("hides SOH Stories when switched off without hiding Music", () => {
    state.storiesEnabled = false;
    mount();
    expect(screen.queryByRole("heading", { name: "SOH Stories" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Music" })).toBeVisible();
  });
});