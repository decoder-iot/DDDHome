import { HomeAssistantClient } from './ha-client.js';
import { editorState } from '../../core/state/editor-state.js';

// The transport belongs to the session, not to a particular panel. The
// final dispatch guard applies even to commands delayed before edit mode.
export const ha = new HomeAssistantClient({ canCallService: () => !editorState.editMode });
