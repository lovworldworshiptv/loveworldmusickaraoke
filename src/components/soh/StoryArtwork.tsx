import { useQuery } from "@tanstack/react-query";
import { getSetting } from "@/lib/siteSettings";
import { SOH_SETTING_KEYS } from "@/lib/sohStories";

/** Separate tall and wide artwork avoids letterboxing or cropping a title out of the poster. */
const StoryArtwork = ({ id, poster, responsive = false, eager = false }: {
  id: string; poster: string; responsive?: boolean; eager?: boolean;
}) => {
  const { data: portraits } = useQuery({
    queryKey: [SOH_SETTING_KEYS.portraitPosters],
    queryFn: () => getSetting<Record<string, string>>(SOH_SETTING_KEYS.portraitPosters),
    staleTime: 5 * 60_000,
  });
  const portrait = portraits?.[id];
  return (
    <>
      {!portrait && <img src={poster} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover blur-xl scale-110 opacity-60" />}
      <picture className="absolute inset-0 block">
        {responsive && portrait && <source media="(max-width: 767px)" srcSet={portrait} />}
        <img src={poster} alt="" loading={eager ? "eager" : "lazy"} decoding="async"
          className={`soh-tile-poster w-full h-full ${portrait ? "object-cover" : "object-contain"}`} />
      </picture>
    </>
  );
};
export default StoryArtwork;