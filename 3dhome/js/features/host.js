// Explicit, local feature entries only. No discovery or import paths from a layout.
export function createFeatureHost(entries, report) {
  const ids = new Set(), mounted = new Map();
  for (const { id, phase, mount } of entries) {
    if (!id || ids.has(id) || !['editor', 'preview'].includes(phase) || typeof mount !== 'function')
      throw new Error('Invalid or duplicate feature: ' + id);
    ids.add(id);
  }
  return {
    mount(phase, context) {
      for (const entry of entries) {
        if (entry.phase !== phase || mounted.has(entry.id)) continue;
        const scope = new AbortController();
        try {
          const dispose = entry.mount(context, scope.signal);
          mounted.set(entry.id, () => {
            scope.abort();
            dispose?.();
          });
        } catch (error) {
          scope.abort();
          report(entry.id, error);
        }
      }
    },
    dispose() {
      for (const [id, stop] of [...mounted].reverse()) {
        mounted.delete(id);
        try { stop(); } catch (error) { report(id, error); }
      }
    },
  };
}
