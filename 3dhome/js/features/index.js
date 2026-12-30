import { createFeatureHost } from './host.js';
import { initAiModeling } from './ai-modeling/ai-entry.js';
import { initHomeHub } from './home/home-hub.js';

// Only lightweight, local entry points are registered here. The AI wizard
// and PDF runtime are still loaded on demand, never during normal startup.
export function createAppFeatures(report) {
  return createFeatureHost([
    { id: 'ai-modeling', phase: 'editor', mount: initAiModeling },
    { id: 'home-hub', phase: 'preview', mount: initHomeHub },
  ], report);
}
