// Parse ESM with Node's own parser. No linking, DOM, server or application startup.
import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import { SourceTextModule } from 'node:vm';

const root = new URL('../js/', import.meta.url);
const graph = new Map();
for (const entry of readdirSync(root, { recursive: true }).sort()) {
  const file = entry.replaceAll('\\', '/');
  if (!file.endsWith('.js')) continue;
  const source = readFileSync(new URL(file, root), 'utf8');
  const mod = new SourceTextModule(source, { identifier: file });
  const deps = mod.moduleRequests?.map(r => r.specifier) ?? mod.dependencySpecifiers;
  graph.set(file, deps.filter(d => d.startsWith('.')).map(d => posix.join(posix.dirname(file), d)));
}
const done = new Set(), stack = [];
function visit(file) {
  if (done.has(file)) return;
  if (!graph.has(file)) throw Error('Missing module: ' + [...stack, file].join(' -> '));
  const i = stack.indexOf(file);
  if (i >= 0) throw Error('Circular import: ' + [...stack.slice(i), file].join(' -> '));
  stack.push(file);
  for (const dep of graph.get(file)) visit(dep);
  stack.pop();
  done.add(file);
}
for (const file of graph.keys()) visit(file);
console.log('Browser modules: ' + done.size + ', no static import cycles.');
