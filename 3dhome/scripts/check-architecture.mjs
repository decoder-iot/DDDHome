// Parse ESM with Node's own parser. No linking, DOM, server or application startup.
import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import { SourceTextModule } from 'node:vm';

const root = new URL('../js/', import.meta.url);
const graph = new Map();
const shared = file => file.startsWith('domain/') || file.endsWith('/definition.js') ||
  file === 'core/constants.js' || file === 'core/glyph-paths.js';
for (const entry of readdirSync(root, { recursive: true }).sort()) {
  const file = entry.replaceAll('\\', '/');
  if (!file.endsWith('.js')) continue;
  const source = readFileSync(new URL(file, root), 'utf8');
  const mod = new SourceTextModule(source, { identifier: file });
  const deps = mod.moduleRequests?.map(r => r.specifier) ?? mod.dependencySpecifiers;
  if (shared(file) && deps.some(spec => !spec.startsWith('.')))
    throw Error('Domain code must work without browser libraries: ' + file);
  graph.set(file, deps.filter(d => d.startsWith('.')).map(d => posix.join(posix.dirname(file), d)));
}
const done = new Set(), stack = [];
function visit(file) {
  if (done.has(file)) return;
  if (!graph.has(file)) throw Error('Missing module: ' + [...stack, file].join(' -> '));
  const i = stack.indexOf(file);
  if (i >= 0) throw Error('Circular import: ' + [...stack.slice(i), file].join(' -> '));
  if (file.startsWith('core/')) {
    for (const dep of graph.get(file)) {
      if (!(dep.startsWith('core/') || dep.startsWith('domain/')))
        throw Error('Core state/history may not import views or integrations: ' + file + ' -> ' + dep);
    }
  }
  if (shared(file)) {
    for (const dep of graph.get(file)) {
      if (!shared(dep))
        throw Error('Domain code may not import application code: ' + file + ' -> ' + dep);
    }
  }
  stack.push(file);
  for (const dep of graph.get(file)) visit(dep);
  stack.pop();
  done.add(file);
}
for (const file of graph.keys()) visit(file);
console.log('Browser modules: ' + done.size + ', no static import cycles.');
