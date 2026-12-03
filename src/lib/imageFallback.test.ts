import { describe, expect, it } from "vitest";
import { applyImageFallback, IMAGE_FALLBACK_ATTRIBUTE, installImageFallback } from "./imageFallback";

describe("image fallback", () => {
  it("replaces a failed picture with a fully contained local artwork fallback", () => {
    const image = document.createElement("img");
    image.src = "https://example.invalid/missing.jpg";
    image.srcset = "https://example.invalid/missing-2x.jpg 2x";

    applyImageFallback(image);

    expect(image.getAttribute(IMAGE_FALLBACK_ATTRIBUTE)).toBe("true");
    expect(image.src).toContain("logo");
    expect(image.hasAttribute("srcset")).toBe(false);
    expect(image.style.objectFit).toBe("contain");
    expect(image.style.objectPosition).toBe("center");
  });

  it("captures image failures globally and stops listening after cleanup", () => {
    const cleanup = installImageFallback();
    const image = document.createElement("img");
    document.body.appendChild(image);

    image.dispatchEvent(new Event("error"));
    expect(image.getAttribute(IMAGE_FALLBACK_ATTRIBUTE)).toBe("true");

    cleanup();
    const later = document.createElement("img");
    document.body.appendChild(later);
    later.dispatchEvent(new Event("error"));
    expect(later.hasAttribute(IMAGE_FALLBACK_ATTRIBUTE)).toBe(false);
  });

  it("does not replace the fallback again if its own request fails", () => {
    const image = document.createElement("img");
    applyImageFallback(image);
    const fallbackSrc = image.src;
    image.style.padding = "4%";

    applyImageFallback(image);

    expect(image.src).toBe(fallbackSrc);
    expect(image.style.padding).toBe("4%");
  });
});
