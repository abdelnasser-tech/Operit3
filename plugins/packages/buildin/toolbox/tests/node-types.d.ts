// Minimal Node declarations: this package has no @types/node dependency.
declare module "node:test";
declare module "node:assert/strict";
declare const Buffer: {
  from(data: string | number[], encoding?: string): { toString(encoding?: string): string };
};
