import { $, showConfirm, toast } from '../../ui/utils.js';
import { floorState } from '../../core/state/floor-state.js';
import { editorState } from '../../core/state/editor-state.js';

export function createGuide({ rememberPreference, setEditMode, clearCurrentFloor, setViewMode, setEditorWorkspace }) {
  return function initGuide(showChoices, { replay = false } = {}) {
    const overlay = $("guide-overlay");
    if (!overlay || overlay.open) return;
    const choices = $('guide-start');
    const initialFloor = floorState.activeFloorId;

    choices.hidden = !showChoices || innerWidth < 768;
    if (choices.hidden) {
      $('guide-title').textContent = '查看你的家';
      $('guide-desc').textContent = '拖动画面旋转户型，滚轮或双指缩放。轻点灯光标签开关灯，长按调节亮度。未绑定的设备仅为本地模拟。';
    } else {
      $('guide-title').textContent = '从哪里开始？';
      $('guide-desc').textContent = replay
        ? '体验示例会替换全部楼层，从零创建只清空当前楼层。跳过可继续编辑当前户型。'
        : '无需连接 HA，即可体验「南风里」的灯光、窗帘和场景。也可以从空白平面开始绘制自己的户型。';
    }

    function close() {
      overlay.close();
      overlay.classList.remove('visible');
      overlay.classList.add('hidden');
      if (!replay) void rememberPreference('guided', true);
    }

    choices.onclick = async event => {
      const start = event.target.closest('[data-start]')?.dataset.start;
      if (!['demo', 'blank'].includes(start) || choices.hidden || floorState.activeFloorId !== initialFloor || editorState.editMode !== replay) return;
      close();
      if (start === 'demo') {
        if (replay) $('btn-reset').click();
        return;
      }
      if (!replay) setEditMode(true);
      if (replay && !await showConfirm('将清空当前楼层的户型和设备，其他楼层不变。可通过撤销恢复。', {
        title: '重新布置当前楼层', confirmText: '清空并继续', danger: true,
      })) return;
      if (!clearCurrentFloor(initialFloor, { allowEmpty: true })) {
        return toast('当前楼层无法清空，请检查是否冻结了图层或正在切换楼层。', 'warn');
      }
      setViewMode('plan', { instant: true, fit: true, silent: true });
      setEditorWorkspace('layout', {openCatalog:true});
      toast('画好户型后，选中设备并绑定 HA 实体。完成后可从设备栏操作。');
    };

    overlay.oncancel = event => { event.preventDefault(); close(); };
    $("guide-skip").onclick = close;
    overlay.classList.remove("hidden");
    overlay.showModal();
    overlay.classList.add('visible');
  };
}
