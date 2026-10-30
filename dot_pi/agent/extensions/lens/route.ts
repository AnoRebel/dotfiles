import type { ExtensionAPI, ExtensionContext, ExtensionUIContext, ExtensionWidgetOptions, Theme } from '@earendil-works/pi-coding-agent';
import type { Component, TUI } from '@earendil-works/pi-tui';
import { routeDiagnosticsWidget } from '../atelier/src/diagnostics-widget.js';

type WidgetFactory = (tui: TUI, theme: Theme) => Component & { dispose?(): void };

/** Wrap only pi-lens's widget presentation; all hooks, tools and engine behavior remain upstream-owned. */
export function wrapLensApi(pi: ExtensionAPI): ExtensionAPI {
  const contexts = new WeakMap<ExtensionContext, ExtensionContext>();
  function context<T extends ExtensionContext>(ctx: T): T {
    const cached = contexts.get(ctx);
    // SAFETY: this proxy retains every original context property and command-only method.
    if (cached) return cached as T;
    let ui: ExtensionUIContext | undefined;
    const wrapped = new Proxy(ctx, {
      get(target, key) {
        if (key !== 'ui') return Reflect.get(target, key, target);
        const originalUi = target.ui; // Preserve the host's stale-context check even when our UI proxy is cached.
        ui ??= new Proxy(originalUi, {
          get(original, property) {
            if (property !== 'setWidget') return Reflect.get(original, property, original);
            return (name: string, content: string[] | WidgetFactory | undefined, options?: ExtensionWidgetOptions) => {
              const factory = name === 'pi-lens' && typeof content === 'function'
                ? (tui: TUI, theme: Theme) => routeDiagnosticsWidget(pi.events, ctx.sessionManager.getSessionId(), content(tui, theme))
                : content;
              if (typeof factory === 'function') original.setWidget(name, factory, options);
              else original.setWidget(name, factory, options);
            };
          },
        });
        return ui;
      },
    });
    contexts.set(ctx, wrapped);
    return wrapped;
  }
  return new Proxy(pi, {
    get(target, key) {
      if (key === 'on') return <Event, Result>(name: string, handler: (event: Event, ctx: ExtensionContext) => Result) => {
        // SAFETY: forward each upstream event/handler pair unchanged except for its UI context; this erases SDK overloads, not event contracts.
        const register = target.on as <E, R>(event: string, handler: (event: E, ctx: ExtensionContext) => R) => () => void;
        return register(name, (event: Event, ctx: ExtensionContext) => handler(event, context(ctx)));
      };
      if (key === 'registerCommand') return (name: string, options: Parameters<ExtensionAPI['registerCommand']>[1]) =>
        target.registerCommand(name, { ...options, handler: (args, ctx) => options.handler(args, context(ctx)) });
      return Reflect.get(target, key, target);
    },
  });
}
