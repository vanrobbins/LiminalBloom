// The writes the Roles screen's dialogs and menus call (spec 0.7.1d, 5.1). The store editor's own actions are the
// default; /company/roles provides the company-wide ones through the same shapes, so one set of dialogs serves both.
// The default calls its actions only when used, so a test that mocks part of them is not affected.

"use client";

import { createContext, useContext } from "react";

import { createRoleAction, moveRoleAction, renameRoleAction, requireTwoFactorAction, saveSwitchesAction } from "@/app/(app)/store/roles/actions";
import type { Switch } from "@/lib/access/switches";

import type { RoleRefusalLike } from "./refusal-text";

type Result<T> = Promise<T | RoleRefusalLike>;

export type RolesApi = {
  saveSwitches: (edits: { roleId: string; version: number; switches: Switch[] }[]) => Result<{ status: "saved"; roles: number }>;
  create: (name: string, belowId: string, switches: Switch[]) => Result<{ status: "created"; name: string }>;
  rename: (roleId: string, version: number, name: string) => Result<{ status: "renamed"; from: string; to: string }>;
  move: (roleId: string, direction: "up" | "down", neighbourId: string) => Result<{ status: "moved"; name: string; past: string }>;
  setTwoFactor: (roleId: string, version: number, on: boolean) => Result<{ status: "set"; name: string; on: boolean }>;
};

export const storeRolesApi: RolesApi = {
  saveSwitches: (edits) => saveSwitchesAction(edits),
  create: (name, belowId, switches) => createRoleAction(name, belowId, switches),
  rename: (roleId, version, name) => renameRoleAction(roleId, version, name),
  move: (roleId, direction, neighbourId) => moveRoleAction(roleId, direction, neighbourId),
  setTwoFactor: (roleId, version, on) => requireTwoFactorAction(roleId, version, on),
};

export const RolesApiContext = createContext<RolesApi>(storeRolesApi);
export const useRolesApi = () => useContext(RolesApiContext);
