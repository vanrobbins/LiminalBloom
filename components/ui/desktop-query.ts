// The builder's desktop extras (0.7.8 spec §4): a window at least 1024 px wide with a fine pointer (mouse or trackpad).
// A phone, a tablet and a touch laptop's touch use keep the builder as it was. Its own file so the many tests that
// mock use-media-query.ts with only PHONE_QUERY and useMediaQuery (which then reads false: no extras) keep working.

export const DESKTOP_QUERY = "(min-width: 1024px) and (pointer: fine)";
