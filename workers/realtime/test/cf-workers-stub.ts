// Stand-in for the "cloudflare:workers" module so Room can be built under plain Node in tests.
export class DurableObject {
  constructor(
    public ctx: unknown,
    public env: unknown,
  ) {}
}
export const env = {};
