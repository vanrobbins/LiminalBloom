// Attach waiting invitations to a freshly confirmed address (0.8.4 spec 4.3). The hook `onEmailVerified` in lib/auth.ts
// calls this once Better Auth marks the address confirmed.

// No `server-only`: lib/auth.ts imports this, and the Better Auth CLI loads that file outside Next.js.

export async function attachInvitations(_user: { id: string; email: string }): Promise<void> {
  // TODO(E9): set `invitee_id` on store and company invitations addressed to this email.
}
