// The adjust page's screen key: the version and the published adjustment, never the draft. A draft this device opens on its
// first choice comes back on the next refresh; keying on it would remount the screen and drop the search, selection and Undo.

export const screenKey = (version: number, publishedId: string | null) => `${version}-${publishedId ?? "none"}`;
