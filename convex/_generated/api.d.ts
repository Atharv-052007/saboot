/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as abuse from "../abuse.js";
import type * as auth from "../auth.js";
import type * as complaints from "../complaints.js";
import type * as crons from "../crons.js";
import type * as dashboard from "../dashboard.js";
import type * as demo from "../demo.js";
import type * as escalation from "../escalation.js";
import type * as evidence from "../evidence.js";
import type * as http from "../http.js";
import type * as lib_abuse from "../lib/abuse.js";
import type * as lib_demoSpecs from "../lib/demoSpecs.js";
import type * as lib_permissions from "../lib/permissions.js";
import type * as lib_validators from "../lib/validators.js";
import type * as lib_verificationEngine from "../lib/verificationEngine.js";
import type * as lib_xp from "../lib/xp.js";
import type * as lib_xpBackfill from "../lib/xpBackfill.js";
import type * as moderation from "../moderation.js";
import type * as rewards from "../rewards.js";
import type * as storage from "../storage.js";
import type * as users from "../users.js";
import type * as verifications from "../verifications.js";
import type * as xp from "../xp.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  abuse: typeof abuse;
  auth: typeof auth;
  complaints: typeof complaints;
  crons: typeof crons;
  dashboard: typeof dashboard;
  demo: typeof demo;
  escalation: typeof escalation;
  evidence: typeof evidence;
  http: typeof http;
  "lib/abuse": typeof lib_abuse;
  "lib/demoSpecs": typeof lib_demoSpecs;
  "lib/permissions": typeof lib_permissions;
  "lib/validators": typeof lib_validators;
  "lib/verificationEngine": typeof lib_verificationEngine;
  "lib/xp": typeof lib_xp;
  "lib/xpBackfill": typeof lib_xpBackfill;
  moderation: typeof moderation;
  rewards: typeof rewards;
  storage: typeof storage;
  users: typeof users;
  verifications: typeof verifications;
  xp: typeof xp;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
