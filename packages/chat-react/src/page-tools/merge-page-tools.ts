import type { PageToolSchema, PageToolSource } from '@nexus/chat-core';

/**
 * Merge several page-tool sources (host page + live client surfaces). Earlier
 * sources win on a name collision; execution dispatches to the first source
 * that can handle the tool.
 */
export function mergePageToolSources(
  ...sources: Array<PageToolSource | null | undefined>
): PageToolSource | null {
  const list = sources.filter((source): source is PageToolSource => Boolean(source));
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  return {
    schemas(): PageToolSchema[] {
      const byName = new Map<string, PageToolSchema>();
      for (const source of list) {
        for (const schema of source.schemas()) {
          if (!byName.has(schema.name)) byName.set(schema.name, schema);
        }
      }
      return [...byName.values()];
    },
    canExecute(name: string): boolean {
      return list.some((source) => source.canExecute(name));
    },
    async execute(name: string, args: Record<string, unknown>, context?: Record<string, unknown>): Promise<unknown> {
      const hit = list.find((source) => source.canExecute(name));
      if (!hit) throw new Error(`No page tool source can execute ${name}`);
      return hit.execute(name, args, context ?? {});
    },
  };
}
