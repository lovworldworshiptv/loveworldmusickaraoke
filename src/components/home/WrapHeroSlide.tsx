const WAVE_HEIGHTS = [34, 62, 46, 84, 58, 92, 68, 42, 76, 52, 30];

/**
 * The "My 2026 Wrap" hero slide artwork: a dark navy panel with drifting aurora
 * washes, a sweeping light sheen, the signature gold ticket spine and an arched
 * 2026 soundwave emblem. It fills the hero frame on its own — the hero draws the
 * heading, the recap line and the "My Wrap" button over it.
 */
const WrapHeroSlide = () => (
  <div
    aria-hidden="true"
    className="absolute inset-0 overflow-hidden bg-recap-ink"
    style={{ backgroundImage: "var(--recap-wash)" }}
  >
    {/* Flowing artistic aurora orbs */}
    <div
      className="wrap-orb-a pointer-events-none absolute -top-[30%] -left-[12%] h-[80%] w-[45%] rounded-full blur-3xl opacity-35"
      style={{ background: "radial-gradient(circle, hsl(var(--recap-teal)), transparent 70%)" }}
    />
    <div
      className="wrap-orb-b pointer-events-none absolute -bottom-[35%] right-[12%] h-[85%] w-[50%] rounded-full blur-3xl opacity-35"
      style={{ background: "radial-gradient(circle, hsl(var(--recap-coral)), transparent 70%)" }}
    />
    <div
      className="wrap-orb-a pointer-events-none absolute top-1/2 left-1/2 h-[70%] w-[40%] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl opacity-20"
      style={{ background: "radial-gradient(circle, hsl(var(--recap-gold)), transparent 72%)" }}
    />

    {/* Subtle sweeping light sheen */}
    <div
      className="wrap-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 opacity-10"
      style={{ background: "linear-gradient(90deg, transparent, hsl(var(--recap-pearl)), transparent)" }}
    />

    {/* Signature slim gold ticket spine */}
    <div className="pointer-events-none absolute inset-y-0 right-0 w-2 bg-recap-gold/90 sm:w-3" />

    {/* Artistic arched soundwave emblem */}
    <div className="pointer-events-none absolute right-[7%] top-1/2 hidden -translate-y-1/2 sm:block">
      <div className="relative flex h-[150px] w-[190px] flex-col items-center justify-end rounded-t-[9999px] rounded-b-2xl border border-recap-gold/45 bg-recap-ink/45 px-6 pb-5 backdrop-blur-md shadow-[inset_0_1px_0_hsl(var(--recap-pearl)/0.2),0_18px_50px_-18px_hsl(var(--recap-gold)/0.45)] md:h-[190px] md:w-[240px]">
        <span className="absolute top-6 text-[11px] font-extrabold tracking-[0.28em] text-recap-gold/90">
          2026
        </span>
        <div className="flex h-[52%] items-center gap-1.5">
          {WAVE_HEIGHTS.map((h, i) => (
            <span
              key={i}
              className="wrap-wave-bar w-1.5 rounded-full"
              style={{
                height: `${h}%`,
                animationDelay: `${i * 0.14}s`,
                background:
                  i % 3 === 0
                    ? "hsl(var(--recap-gold))"
                    : i % 3 === 1
                      ? "hsl(var(--recap-teal))"
                      : "hsl(var(--recap-coral))",
              }}
            />
          ))}
        </div>
      </div>
    </div>
  </div>
);

export default WrapHeroSlide;
