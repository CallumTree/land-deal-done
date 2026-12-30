/** The panel is beside the map, not a sheet over it. The same question as `beside` and `short` in globals.css. */
export const SHORT = "(orientation: landscape) and (width >= 560px) and (height < 480px)";
export const BESIDE = `(width >= 48rem) or (${SHORT})`;

export const asks = (query: string) => typeof window !== "undefined" && window.matchMedia(query).matches;
