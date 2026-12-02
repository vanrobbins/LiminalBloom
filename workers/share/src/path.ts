// The only paths the share host can reach: /s/<43 base64url> and /s/<43>/images/<uuid>.

const PAGE = /^\/s\/([A-Za-z0-9_-]{43})$/;
const IMAGE = /^\/s\/([A-Za-z0-9_-]{43})\/images\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export type Target = { kind: "page" | "image"; secret: string };

export function classify(pathname: string): Target | null {
  const page = PAGE.exec(pathname);
  if (page) return { kind: "page", secret: page[1] };
  const image = IMAGE.exec(pathname);
  if (image) return { kind: "image", secret: image[1] };
  return null;
}
