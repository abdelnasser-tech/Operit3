// Minimal Node declarations for the test suite. The package has no
// @types/node dependency, and the tests only need these modules as any.
// Same pattern as worldbook/tests/node-types.d.ts.
declare module "node:test";
declare module "node:assert/strict";
declare module "node:fs";
declare module "node:os";
declare module "node:path";

declare const process: any;
