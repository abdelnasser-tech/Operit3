// Minimal Node declarations: this package has no @types/node dependency.
declare module "node:test";
declare module "node:assert/strict";
declare module "node:fs" {
  export function readFileSync(path: string, encoding: string): string;
  export function existsSync(path: string): boolean;
}
declare module "node:path" {
  export function join(...parts: string[]): string;
}
declare const Buffer: {
  from(data: string | number[], encoding?: string): { toString(encoding?: string): string };
};
