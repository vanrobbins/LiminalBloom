// /company/roles (spec 0.7.1d, 5.1): the store editor's screen on the company's ladder. The same parts draw it; this
// hands them the company-wide writes. A company-wide add is "added" where the store's is "created"; every other
// outcome and refusal already has the shape the dialogs read (RoleRefusalLike).

"use client";

import { RolesApiContext, type RolesApi } from "@/components/roles/roles-api";
import { RolesScreen } from "@/components/roles/roles-screen";
import type { RolesView } from "@/lib/access/roles-view";
import {
  addWideRoleAction,
  moveWideRoleAction,
  renameWideRoleAction,
  saveWideSwitchesAction,
  setWideTwoFactorAction,
} from "@/app/(app)/company/roles/actions";

const wideRolesApi: RolesApi = {
  saveSwitches: (edits) => saveWideSwitchesAction(edits),
  create: async (name, belowId, switches) => {
    const result = await addWideRoleAction(name, belowId, switches);
    return result.status === "added" ? { status: "created", name: result.name } : result;
  },
  rename: (roleId, version, name) => renameWideRoleAction(roleId, version, name),
  move: (roleId, direction, neighbourId) => moveWideRoleAction(roleId, direction, neighbourId),
  setTwoFactor: (roleId, version, on) => setWideTwoFactorAction(roleId, version, on),
};

export function WideRolesScreen({ view }: { view: RolesView }) {
  return (
    <RolesApiContext value={wideRolesApi}>
      <RolesScreen view={view} />
    </RolesApiContext>
  );
}
