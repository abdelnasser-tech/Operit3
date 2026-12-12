// Minimal Node declarations for the test suite. The package has no
// @types/node dependency, and the tests only need these modules as any.
declare module "node:test";
declare module "node:assert/strict";
declare const require: any;
