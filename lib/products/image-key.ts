/** The file name only: it changes whenever the image does, so it busts the browser cache. */
export function imageKeyOf(path: string | null): string | null {
  return path ? path.slice(path.lastIndexOf("/") + 1) : null;
}
