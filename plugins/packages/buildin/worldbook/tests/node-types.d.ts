// Minimal Node declarations for the test suite. The package has no
// @types/node dependency, and the tests only need these modules as any.
declare module "node:test";
declare module "node:assert/strict";
declare module "node:fs";
declare module "node:os";
declare module "node:path";
declare module "node:child_process";

declare const process: any;
declare const require: any;
declare const __dirname: string;
