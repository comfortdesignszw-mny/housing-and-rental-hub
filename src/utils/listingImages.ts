export const HOUSE_PLACEHOLDER_ICON = '/icon.svg';
export const UNIVERSAL_IMAGE_PLACEHOLDER = '/universal-image-icon.svg';

/**
 * Returns true if the URL is one of the built-in placeholder icons rather than a real photo.
 */
export function isPlaceholderPhoto(url?: string | null): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  return (
    trimmed === HOUSE_PLACEHOLDER_ICON ||
    trimmed === UNIVERSAL_IMAGE_PLACEHOLDER ||
    trimmed.endsWith('/icon.svg') ||
    trimmed.endsWith('/universal-image-icon.svg')
  );
}

/**
 * Returns the appropriate default placeholder icon based on the listing's property type.
 * Vehicle listings use the universal image icon instead of the house icon.
 */
export function getDefaultPlaceholderForPropertyType(propertyType?: string): string {
  return propertyType === 'Vehicle'
    ? UNIVERSAL_IMAGE_PLACEHOLDER
    : HOUSE_PLACEHOLDER_ICON;
}

/**
 * Strips placeholder icons from a photo array, returning only real user-uploaded images.
 */
export function stripPlaceholderPhotos(photos?: string[]): string[] {
  if (!Array.isArray(photos)) return [];
  return photos.filter(p => Boolean(p) && !isPlaceholderPhoto(p));
}

/**
 * Picks the primary thumbnail image for a listing, never mixing placeholders with real photos
 * and automatically selecting the universal image icon for Vehicle listings without photos.
 */
export function getPrimaryListingPhoto(
  photos?: string[],
  propertyType?: string
): string {
  const realPhotos = stripPlaceholderPhotos(photos);
  if (realPhotos.length > 0) {
    return realPhotos[0];
  }
  return getDefaultPlaceholderForPropertyType(propertyType);
}

/**
 * Returns the full photo gallery array for a listing (real photos only, or the appropriate placeholder).
 */
export function getDisplayListingPhotos(
  photos?: string[],
  propertyType?: string
): string[] {
  const realPhotos = stripPlaceholderPhotos(photos);
  if (realPhotos.length > 0) {
    return realPhotos;
  }
  return [getDefaultPlaceholderForPropertyType(propertyType)];
}
