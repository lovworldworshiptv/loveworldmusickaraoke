import fallbackArtwork from "@/assets/logo.png";

export const IMAGE_FALLBACK_ATTRIBUTE = "data-image-fallback";

/** Keep a failed picture's frame intact and show the whole brand mark instead of a broken icon. */
export function applyImageFallback(image: HTMLImageElement) {
  if (image.getAttribute(IMAGE_FALLBACK_ATTRIBUTE) === "true") return;
  image.setAttribute(IMAGE_FALLBACK_ATTRIBUTE, "true");
  image.removeAttribute("srcset");
  image.style.objectFit = "contain";
  image.style.objectPosition = "center";
  image.style.padding = "8%";
  image.style.backgroundColor = "hsl(var(--muted) / 0.35)";
  image.src = fallbackArtwork;
}

/** Capture image errors anywhere in the app, including dialogs and future screens. */
export function installImageFallback() {
  const handleError = (event: Event) => {
    if (event.target instanceof HTMLImageElement) applyImageFallback(event.target);
  };
  document.addEventListener("error", handleError, true);
  return () => document.removeEventListener("error", handleError, true);
}
