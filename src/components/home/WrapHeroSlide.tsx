import illustration from "@/assets/music-recap-illustration.webp.asset.json";

/** Music collage artwork; carousel text and controls remain separate. */
const WrapHeroSlide = () => (
  <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-recap-ink">
    <img
      src={illustration.url}
      alt=""
      className="wrap-illustration absolute inset-0 h-full w-full object-cover object-right"
      decoding="async"
    />
    <div className="pointer-events-none absolute inset-y-0 right-0 w-2 bg-recap-gold/90 sm:w-3" />
  </div>
);

export default WrapHeroSlide;
