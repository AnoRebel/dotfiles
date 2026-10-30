import type { ExtensionAPI, ToolRenderers } from '@earendil-works/pi-coding-agent';
import { truncateToWidth, type Component } from '@earendil-works/pi-tui';

// Keep upstream's compact rows, not its chrome, executor registrations or blanket file-tool instructions.
export default async function polish(pi: ExtensionAPI): Promise<void> {
  const upstream = await import('../../npm/node_modules/pi-polish/extensions/tools.ts');
  const bounded = (component: Component): Component => ({
    ...component,
    render: width => width > 0 ? component.render(width).map(line => truncateToWidth(line, width, '')) : [],
    invalidate: () => component.invalidate(),
  });
  const wrapped = new Proxy(pi, {
    get(target, key, receiver) {
      if (key === 'on') return ((event: string, handler: any) => {
        if (event === 'before_agent_start') return () => {};
        return target.on(event as any, handler);
      }) as ExtensionAPI['on'];
      if (key === 'registerToolRenderer') return ((resolve) => {
        target.registerToolRenderer((name, next) => {
          const native = next();
          // Upstream presents every write as a new file; overwrites and routed tools need their own view.
          if (name === 'write') return native;
          const own = resolve(name, () => native);
          if (!own || own === native) return native;
          const result: ToolRenderers = { ...own };
          if (own.renderCall) result.renderCall = (args, theme, context) => bounded(own.renderCall!(args, theme, context));
          if (own.renderResult) result.renderResult = (value, options, theme, context) => {
            const rich = value.content.some(part => part.type !== 'text');
            const unsupportedDiff = name === 'edit' && (typeof value.details !== 'object' || value.details === null || !('diff' in value.details) || typeof value.details.diff !== 'string');
            if (native?.renderResult && (rich || options.expanded || unsupportedDiff)) {
              return native.renderResult(value, options, theme, { ...context, lastComponent: undefined });
            }
            return bounded(own.renderResult!(value, options, theme, context));
          };
          return result;
        });
      }) as ExtensionAPI['registerToolRenderer'];
      return Reflect.get(target, key, receiver);
    },
  });
  await upstream.default(wrapped);
}
