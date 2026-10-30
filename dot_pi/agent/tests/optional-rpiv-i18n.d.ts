// Typecheck-only surface consumed by rpiv-todo's optional peer imports.
// The peer is absent here; upstream catches import failures and uses English.
declare module '@juicesharp/rpiv-i18n' {
  export function scope(namespace: string): (key: string, fallback: string) => string;
}
declare module '@juicesharp/rpiv-i18n/loader' {
  export function registerLocalesFromDir(namespace: string, packageUrl: string, options?: { label?: string }): void;
}
