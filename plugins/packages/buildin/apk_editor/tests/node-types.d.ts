// Minimal Node declarations: this package has no @types/node dependency.
declare module "node:test";
declare module "node:assert/strict";
declare module "node:zlib";
declare module "node:crypto";
declare const Buffer: {
  from(data: string | number[] | Uint8Array, encoding?: string): {
    toString(encoding?: string): string;
    length: number;
  };
  concat(list: unknown[]): { toString(encoding?: string): string; length: number };
};
