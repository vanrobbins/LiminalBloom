// Placeholder until the Worker's purge route lands (0.8.10 L3): says every room is clean.
import "server-only";

export async function purgeRooms(rooms: readonly string[]): Promise<boolean> {
  void rooms;
  return true;
}
