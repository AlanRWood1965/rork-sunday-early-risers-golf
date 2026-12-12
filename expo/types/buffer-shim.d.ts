// Minimal Buffer typing for the Bookwhen auth header fallback (services/bookwhen.ts).
declare const Buffer: {
  from(input: string): { toString(encoding: string): string };
};
