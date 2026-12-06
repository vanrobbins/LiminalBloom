// The Worker entry (spec realtime-cloudflare 2.1). A WebSocket upgrade to /parties/room/<room id>
// is checked here, then handed to that room's Durable Object. A POST with a purge token (0.8.10, the app deleting a store) goes to
// the room's onRequest; every other plain request is a bare 404, and a POST without a good purge token a bare 403.

import { routePartykitRequest } from "partyserver";

import { checkConnect, checkPurge, hasPurgeToken } from "./guard";
import { overLimit, tooMany } from "./limit";

export { Room } from "./room";

const notFound = () => new Response(null, { status: 404 });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // First, so a flood never reaches token checks or a room; a valid purge token is exempt (the app purges every room of a deleted store from one IP).
    if (!(await hasPurgeToken(request, env)) && (await overLimit(request, env))) return tooMany();
    const routed = await routePartykitRequest(request, env, {
      onBeforeConnect: (req, lobby) => checkConnect(req, lobby.name, env),
      // Rooms speak WebSocket; plain HTTP to a room learns nothing, except the signed purge.
      onBeforeRequest: (req, lobby) => (req.method === "POST" ? checkPurge(req, lobby.name, env) : notFound()),
    });
    return routed ?? notFound();
  },
} satisfies ExportedHandler<Env>;
