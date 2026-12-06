// What the upgrade request page says (0.8.10 spec §2). Pure, shared by the page, the form and the tests.

import type { UpgradeBlock } from "./request-upgrade";

export const upgradeTitle = (storeName: string) => `Make ${storeName} a company`;

export const upgradeIntro = (storeName: string) =>
  `${storeName} becomes your company's first store. Everyone keeps their role. Your custom roles become company-wide roles. Products become the company catalog: only you and corporate admins will edit product details.`;

export const UPGRADE_TWO_FACTOR = "You'll be the company owner, which needs two-step sign-in.";

const people = (names: string[], more: number) => (more > 0 ? `${names.join(", ")} and ${more} more` : names.join(", "));

/** The refusal line for each reason a store cannot be upgraded. */
export function upgradeBlockText(block: UpgradeBlock): string {
  switch (block.reason) {
    case "owner":
      return "You already own a company.";
    case "member-elsewhere": {
      const count = block.names.length + block.more;
      return `${count} ${count === 1 ? "person" : "people"} in this store ${count === 1 ? "belongs" : "belong"} to another company: ${people(block.names, block.more)}. Remove them first.`;
    }
    case "paused":
      return "This store is paused. Ask Help to restore it first.";
    case "two-factor":
      return "Set up two-step sign-in on your Account first. The company owner needs it.";
    case "not-top":
      return "Only the store's Store Manager can ask for this.";
    case "store-gone":
      return "That store isn't a standalone store you can upgrade.";
  }
}

export const UPGRADE_PENDING_TEXT = "You already have a request waiting.";
