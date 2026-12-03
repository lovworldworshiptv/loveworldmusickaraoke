import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

const WAVE_HEIGHTS = [34, 62, 46, 84, 58, 92, 68, 42, 76, 52, 30];

const WrapBanner = () => (
  <section className="px-4 lg:px-6 pt-4 lg:pt-6" aria-label="My 2026 Wrap">
    <div
      className="group relative overflow-hidden rounded-3xl bg-recap-ink border border-recap-gold/30 shadow-[0_14px_40px_-14px_hsl(var(--recap-gold)/0.28)] transition-transform duration-500 hover:-translate-y-0.5"
      style={{ backgroundImage: "var(--recap-wash)" }}
    >
      {/* Flowing artistic aurora orbs */}
      <div
        aria-hidden="true"
        className="wrap-orb-a pointer-events-none absolute -top-20 -left-16 h-64 w-64 rounded-full blur-3xl opacity-35"
        style={{ background: "radial-gradient(circle, hsl(var(--recap-teal)), transparent 70%)" }}
      />
      <div
        aria-hidden="true"
        className="wrap-orb-b pointer-events-none absolute -bottom-24 right-12 h-72 w-72 rounded-full blur-3xl opacity-35"
        style={{ background: "radial-gradient(circle, hsl(var(--recap-coral)), transparent 70%)" }}
      />
      <div
        aria-hidden="true"
        className="wrap-orb-a pointer-events-none absolute top-1/2 left-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl opacity-20"
        style={{ background: "radial-gradient(circle, hsl(var(--recap-gold)), transparent 72%)" }}
      />

      {/* Subtle sweeping light sheen */}
      <div
        aria-hidden="true"
        className="wrap-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 opacity-10"
        style={{ background: "linear-gradient(90deg, transparent, hsl(var(--recap-pearl)), transparent)" }}
      />

      {/* Signature slim gold ticket spine */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-2.5 sm:w-3.5 bg-recap-gold/90"
      />

      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6 px-6 py-7 sm:px-9 sm:py-8 pr-8 sm:pr-12">
        <div className="min-w-0 max-w-xl space-y-2.5">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.22em] text-recap-teal">
            2026 Listening Recap
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-black tracking-tight text-recap-pearl leading-[1.08]">
            My 2026 Wrap
          </h2>
          <p className="text-sm sm:text-base text-recap-pearl/80 leading-relaxed">
            Relive your top songs, karaoke, videos &amp; games in a shareable story card.
          </p>
          <div className="pt-2">
            <Button
              asChild
              size="lg"
              className="rounded-full bg-recap-gold text-recap-ink hover:bg-recap-gold/90 font-bold px-7 h-11 shadow-[0_8px_24px_-6px_hsl(var(--recap-gold)/0.6)] transition-all duration-300 group-hover:shadow-[0_10px_28px_-4px_hsl(var(--recap-gold)/0.75)]"
            >
              <Link to="/profile?wrap=summary" className="inline-flex items-center gap-2">
                <span>My Wrap</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>

        {/* Artistic arched soundwave emblem */}
        <div aria-hidden="true" className="hidden sm:flex items-center justify-center shrink-0">
          <div className="relative flex items-center justify-center w-44 h-36 rounded-t-[88px] rounded-b-2xl border border-recap-gold/45 bg-recap-ink/45 backdrop-blur-md px-5 shadow-[inset_0_1px_0_hsl(var(--recap-pearl)/0.2)]">
            <span className="absolute top-3 text-[11px] font-extrabold tracking-[0.28em] text-recap-gold/90">
              2026
            </span>
            <div className="flex items-center gap-1.5 h-16 mt-4">
              {WAVE_HEIGHTS.map((h, i) => (
                <span
                  key={i}
                  className="wrap-wave-bar w-1.5 rounded-full"
                  style={{
                    height: `${h}%`,
                    animationDelay: `${i * 0.14}s`,
                    background: i % 3 === 0 ? "hsl(var(--recap-gold))" : i % 3 === 1 ? "hsl(var(--recap-teal))" : "hsl(var(--recap-coral))",
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
);

export default WrapBanner;