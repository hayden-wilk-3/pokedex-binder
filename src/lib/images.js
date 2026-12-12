import { createContext, useContext } from "react";
import { SEED_IMAGES } from "@seed";

/**
 * Card images come in four forms:
 *   seed:<id>        a photo bundled with the app (sample collection)
 *   storage:<path>   a private photo in Supabase Storage (shown through a signed URL)
 *   data:image/...   a photo picked in the form but not uploaded yet
 *   https://...      an outside link
 */
export function resolveWith(signed) {
  return (image) => {
    if (!image) return null;
    if (image.startsWith("seed:")) return SEED_IMAGES[image.slice(5)] || null;
    if (image.startsWith("storage:")) return signed[image.slice(8)] || null;
    return image;
  };
}

export const ImageContext = createContext(resolveWith({}));
export const useImage = () => useContext(ImageContext);
