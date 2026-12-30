import { cp, glob, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

// Exercise the runtime file layout without source-only scripts, a parent
// node_modules directory or local data. This does not build a container.
export async function stageRuntime(source, temporary) {
  const root = path.join(temporary, 'app');
  await mkdir(root);
  const docker = await readFile(path.join(source, 'Dockerfile'), 'utf8');
  const copy = name => cp(path.join(source, name), path.join(root, name), { recursive: true });
  for (const name of ['package.json', 'server.mjs', 'index.html', 'LICENSE', 'THIRD_PARTY_NOTICES.md']) await copy(name);
  for (const pattern of ['js/**/*.js', 'css/**/*.css', 'server/**/*.mjs']) {
    for await (const file of glob(pattern, { cwd: source })) {
      if (/^[a-z0-9/-]+\.(?:js|mjs|css)$/.test(file.replaceAll('\\', '/'))) await copy(file);
    }
  }
  const { dependencies } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  for (const name of Object.keys(dependencies)) {
    assert.ok(docker.includes('/app/node_modules/' + name), 'Missing runtime dependency ' + name);
    await copy('node_modules/' + name);
  }
  return root;
}
