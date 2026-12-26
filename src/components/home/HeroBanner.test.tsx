import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import HeroBanner from "./HeroBanner";

const state = vi.hoisted(() => ({ stories: true }));
vi.mock("@/contexts/FeatureContext", () => ({ useFeatures: () => ({ enabled: (key: string) => key !== "sohStories" || state.stories }) }));
vi.mock("@/hooks/useRhapsodyDaily", () => ({ useRhapsodyDaily: () => ({ devotional: null }) }));
const rows = [
  { id: "miracle", title: "The Miracle", subtitle: "Coming soon", image_url: "/cast.webp", link_url: "/soh-stories/miracle", cta_text: "More info", show_cta: true },
  { id: "other", title: "Music Challenge", image_url: "/challenge.webp", link_url: "/games", show_cta: false },
];
vi.mock("@/lib/homeMemory", () => ({ useHomeState: () => [rows, vi.fn()] }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: rows }) }) }) }) } }));
afterEach(cleanup);
describe("Home story promo visibility", () => {
  it("offers the story slide while SOH Stories is enabled", () => {
    state.stories = true;
    render(<MemoryRouter><HeroBanner /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "The Miracle" })).toBeVisible();
    expect(screen.getByRole("button", { name: "More info" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Show banner 2" }));
    expect(screen.getByRole("heading", { name: "Music Challenge" })).toBeVisible();
  });
  it("hides story promos without hiding other Home slides when disabled", () => {
    state.stories = false;
    render(<MemoryRouter><HeroBanner /></MemoryRouter>);
    expect(screen.queryByRole("heading", { name: "The Miracle" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Music Challenge" })).toBeVisible();
  });
});
