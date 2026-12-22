/**
 * Shared live handoff state between the Hero's `InteractiveCloudSky` arrow
 * and the page-wide `ScrollArrowOverlay` so the arrow turns seamlessly downward
 * from its exact horizontal position the moment the visitor starts scrolling.
 */
export const heroArrowState = {
  /** Normalized horizontal position (0..1) of the arrow in the Hero sky. */
  normX: 0.5,
  /** True once the page has scrolled past the top of the Hero. */
  diving: false,
}
