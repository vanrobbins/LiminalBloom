// The Worker entry (spec realtime-cloudflare 2.1). A WebSocket upgrade to /parties/room/<room id>
// is checked here, then handed to that room's Durable Object; everything else is a bare 404.

import { routePartykitRequest } from "partyserver";

import { checkConnect, CLAIMS_HEADER } from "./guard";

export { Room } from "./room";

const notFound = () => new Response(null, { status: 404 });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const routed = await routePartykitRequest(request, env, {
      onBeforeConnect: (req, lobby) => checkConnect(req, lobby.name, env),
      // Rooms speak only WebSocket; plain HTTP to a room learns nothing.
      onBeforeRequest: () => notFound(),
    });
    return routed ?? notFound();
  },
} satisfies ExportedHandler<Env>;
