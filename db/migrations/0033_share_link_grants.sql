-- A lock held by a running request fails this migration after 5 seconds rather than queueing every request behind it. SET LOCAL lasts to the end of drizzle's one transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- Hand-written (0.7.9 spec F-H2, as 0030 and 0032). The store role's UPDATE on planogram_share_links was table-wide (0030).
-- Only one store-role write remains: turnOffShareLink (lib/share/links.ts) sets turned_off_at and turned_off_by_name.
-- last_opened_at and open_count are written by touchShareLink (lib/share/lookup.ts), which runs on the owner connection
-- for the public visitor, and the foreign keys' set null on created_by runs as the owner too, so neither needs the store
-- role. Column grants keep an UPDATE of expires_at or token_hash by the store role refused (42501).
REVOKE UPDATE ON "planogram_share_links" FROM app_store_user;--> statement-breakpoint
GRANT UPDATE ("turned_off_at", "turned_off_by_name") ON "planogram_share_links" TO app_store_user;
