# Home page

- Home sections render inside HomeSlot.tsx (remembers each section's height per screen width) and keep loaded content via useHomeState in src/lib/homeMemory.ts; the hero keeps one height for all slides; the page waits for layout/feature switches before drawing — why: nothing on the home page may jump, pop in or vanish while scrolling.
- The hero carousel carries the built-in "My 2026 Wrap" slide (Banner kind "wrap", artwork in WrapHeroSlide.tsx) whenever the wrap feature switch is on; it draws its own artwork instead of a picture, so it is excluded from the hero's shared height maths — why: the wrap belongs in the hero rotation without changing the hero's height.
