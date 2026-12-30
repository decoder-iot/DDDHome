import * as THREE from 'three';
import { state, nextId } from '../../core/state/state.js';
import { addArea, captureAreas, containsPoint, hasBoundary, validAreaBoundary, closingAreaLoop } from '../../domain/areas/areas.js';
import { toast, $ } from '../../ui/utils.js';
import { WALL_CLOSE_SNAP } from '../../core/constants.js';
import { previewGeom, previewLine, entities, scene, requestRender } from '../../renderer/scene/scene.js';
import { createWall, createRectangleWalls, createDoor, createWindow, rebuildOpeningsFor, computeBoundsFromWalls, buildFloors, splitWallAtPoint } from '../../renderer/scene/entities.js';
import { projectPointToSegment, canCloseChain, resolveDrawingPoint, wallStartOnSegment, alignParallelEndpoint, findClosedLoops, polygonArea, hypot2 } from '../../domain/layout/draw-geom.js';
import { syncOrbitMouseForTool, setViewMode } from '../../renderer/camera/view.js';
import { visibleEditingRect } from '../placement/placement-space.js';
import { pushUndo, historyState } from '../../core/history/undo.js';
import { refreshAreas, getZone, openZonePanel } from '../../ui/labels/overlays.js';
import { applyFloorSnapshot, captureCurrentFloorData, scheduleAutoSave, isFloorSceneReady } from '../../features/floors/floors.js';
import { createFloorTransaction, swapFloorTransaction } from '../../core/history/edit-history.js';
import { canEditKind, isKindVisible } from '../canvas-layers.js';
import { attachedOpenings } from '../transform/wall-move.js';
import { planPixelSize, magnetRadius, collectWallSegments, hitFloorRaw, openingPoint } from '../snapping/editor-snap.js';

export function createDrawingTools({
  getPointer, cancelEditorGesture, isDrawTool, setSnapEnabled, selectEntity, applyOpeningSnap, setTool
}) {
  let wallChainOrigin = null;
  let wallChainCount = 0;
  let wallChainPoints = [];
  let lastWallClickAt = 0;
  let lastWallClickPos = null;
  let zoneChainPoints = [];
  let zoneBoundaryId = null;

  let originMarker = null;
  let snapMarker, alignmentGuide, zoneDraft;
  let openingPreview = null;
  let wallTransactionBefore = null;
  let wallPointSnapshots = [];

  let drawingReturnFloor = null;

  let drawingUiKey = '';
  let drawPointer = null;
  function drawingDraft() {
    return state.currentTool === 'wall' && !!state.wallDrawStart ||
      state.currentTool === 'zone' && zoneChainPoints.length > 0 ||
      state.currentTool === 'rect' && !!state.rectDrawStart;
  }

  function handleDrawingAction(event) {
    const button = event.target.closest('[data-draw-action]');
    if (!button || button.disabled || button.hidden) return;
    const action = button.dataset.drawAction;
    if (action === 'snap') setSnapEnabled(!state.snapEnabled);
    if (action === 'finish') { finishWallChain(); scheduleAutoSave(); setTool('select'); }
    if (action === 'close') {
      if (state.currentTool === 'zone') finishZoneChain(true);
      else if (!tryCloseWallChain()) toast('至少绘制两段墙才能闭合', 'warn');
    }
    if (action === 'back') {
      if (state.currentTool === 'zone') {
        zoneChainPoints.pop();
        syncZoneDraft();
        setOriginMarker(zoneChainPoints[0] || null);
        previewLine.visible = false;
        setDrawMeasure(false);
        requestRender();
      } else removeLastWallPoint();
    }
    if (action === 'cancel') {
      if (state.currentTool === 'wall') cancelWallChain();
      setTool('select');
    }
    if (action === '3d') {
      setTool('select');
      setViewMode('3d', { instant: true });
    }
    syncDrawingActions();
  }

  function syncDrawingActions() {
    const tool = state.currentTool;
    const key = [state.editMode, tool, state.viewMode, state.activeFloorId, drawingReturnFloor,
      wallChainCount, !!state.wallDrawStart, !!state.rectDrawStart, zoneChainPoints.length,
      state.snapEnabled].join('|');
    if (key === drawingUiKey) return;
    drawingUiKey = key;
    $('plan-snap-toggle')?.setAttribute('aria-pressed', String(state.snapEnabled));
    $('btn-undo').disabled = !drawingDraft() && !historyState().undo;
    $('btn-redo').disabled = drawingDraft() || !historyState().redo;
    const bar = $('drawing-actions');
    const drawing = state.editMode && isDrawTool();
    bar.classList.toggle('hidden', !drawing);
    if (!drawing) return;
    const zone = tool === 'zone';
    const current = $('drawing-current');
    if (current.dataset.tool !== tool) {
      const icon = document.querySelector('.tool-btn[data-tool="' + tool + '"] svg');
      current.dataset.tool = tool;
      current.replaceChildren(icon.cloneNode(true), { wall: '画墙', rect: '矩形', door: '画门', window: '画窗', zone: '区域' }[tool]);
    }
    const actions = bar.querySelectorAll('[data-draw-action]');
    for (const button of actions) {
      const action = button.dataset.drawAction;
      if (action === 'snap') {
        button.setAttribute('aria-pressed', String(state.snapEnabled));
        button.title = tool === 'door' || tool === 'window'
          ? '沿墙每 10 厘米吸附，关闭后可沿墙自由放置 (N)'
          : zone ? '接近水平或垂直时自动对齐，近距离吸附墙身、端点和网格 (N)'
          : tool === 'wall' ? '接近水平或垂直时自动对齐，吸附墙端、直角、T 形交点和网格 (N)'
          : '吸附到网格和墙体 (N)';
      } else if (action === '3d') {
        button.hidden = state.viewMode !== 'plan' || drawingReturnFloor !== state.activeFloorId;
      } else if (action === 'finish') {
        button.hidden = tool !== 'wall';
        button.disabled = !wallChainCount;
      } else if (action === 'back' || action === 'close') {
        button.hidden = tool !== 'wall' && !zone;
        button.disabled = action === 'back' ? !drawingDraft() : zone ? zoneChainPoints.length < 3 : wallChainCount < 2;
      }
    }
  }

  function applyDrawingSnapshot(snapshot) {
    const swapped = swapFloorTransaction({ type: 'floorTransaction', value: snapshot }, captureCurrentFloorData());
    if (swapped) applyFloorSnapshot(swapped.next, { clearHistory: false });
  }

  function cancelWallChain() {
    const before = wallTransactionBefore;
    wallTransactionBefore = null;
    finishWallChain();
    if (before) { applyDrawingSnapshot(before); scheduleAutoSave(); }
    syncDrawingActions();
  }

  function removeLastWallPoint() {
    if (!state.wallDrawStart) return;
    if (wallChainPoints.length < 2) { cancelWallChain(); return; }
    const points = wallChainPoints.slice(0, -1);
    const snapshots = wallPointSnapshots.slice();
    const restore = snapshots.pop();
    const before = wallTransactionBefore;
    wallTransactionBefore = null;
    applyDrawingSnapshot(restore);
    wallTransactionBefore = before;
    wallPointSnapshots = snapshots;
    wallChainPoints = points;
    wallChainOrigin = points[0];
    wallChainCount = points.length - 1;
    state.wallDrawStart = points.at(-1);
    lastWallClickAt = 0;
    setWallPreview(state.wallDrawStart, state.wallDrawStart);
    setOriginMarker(wallChainOrigin);
    scheduleAutoSave();
    syncDrawingActions();
  }

  function ensureDrawHelpers() {
    if (!alignmentGuide) {
      const overlay = { color: 0xffbe56, transparent: true, depthTest: false, depthWrite: false, toneMapped: false };
      alignmentGuide = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
        new THREE.LineDashedMaterial({ ...overlay, dashSize: 6, gapSize: 4 })
      );
      alignmentGuide.name = 'drawing-alignment';
      alignmentGuide.geometry.setAttribute('lineDistance', new THREE.Float32BufferAttribute([0, 0], 1));
      snapMarker = new THREE.Mesh(new THREE.RingGeometry(3, 5, 24),
        new THREE.MeshBasicMaterial({ ...overlay, side: THREE.DoubleSide }));
      snapMarker.name = 'drawing-snap';
      snapMarker.rotation.x = -Math.PI / 2;
      for (const helper of [alignmentGuide, snapMarker]) {
        helper.frustumCulled = false;
        helper.renderOrder = 4;
        helper.visible = false;
        previewLine.add(helper);
      }
    }
    if (!originMarker) {
      originMarker = new THREE.Mesh(
        new THREE.RingGeometry(0.09, 0.16, 28),
        new THREE.MeshBasicMaterial({ color: 0x8de8c3, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false })
      );
      originMarker.rotation.x = -Math.PI / 2;
      originMarker.position.y = 0.04;
      originMarker.visible = false;
      originMarker.renderOrder = 2;
      scene.add(originMarker);
    }
    if (!openingPreview) {
      openingPreview = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 0.12),
        new THREE.MeshBasicMaterial({ color: 0x8de8c3, transparent: true, opacity: 0.45, depthWrite: false })
      );
      openingPreview.visible = false;
      openingPreview.renderOrder = 2;
      scene.add(openingPreview);
    }
  }

  function setOriginMarker(pos, closing = false) {
    ensureDrawHelpers();
    if (!pos) {
      originMarker.visible = false;
      requestRender();
      return;
    }
    originMarker.visible = true;
    originMarker.position.set(pos.x, 0.04, pos.z);
    originMarker.scale.setScalar(closing ? 1.35 : 1);
    originMarker.material.color.setHex(closing ? 0xffffff : 0x8de8c3);
    requestRender();
  }

  function setOpeningPreview(snap, kind) {
    ensureDrawHelpers();
    if (!snap) {
      if (openingPreview.visible) requestRender();
      openingPreview.visible = false;
      return;
    }
    const y = (kind === "window" ? 0.9 : 0) + snap.height / 2;
    openingPreview.visible = true;
    openingPreview.scale.set(snap.width, snap.height, 1);
    openingPreview.position.set(snap.x, y, snap.z);
    openingPreview.rotation.set(0, snap.rotY, 0);
    requestRender();
  }

  function setPreviewColor(closing) {
    if (previewLine?.material?.color) {
      previewLine.material.color.setHex(closing ? 0xffffff : 0x8de8c3);
    }
  }

  function syncDrawUi() {
    const placeTools = ["furniture", "device"];
    const drawing =
      state.editMode && (isDrawTool() || placeTools.includes(state.currentTool));
    document.body.classList.toggle("draw-tool", drawing);
    document.body.classList.toggle('structure-drawing', state.editMode && isDrawTool());
    syncOrbitMouseForTool();
  }

  function maybeSplitWallsAt(x, z, excludeId = null, targetId = null) {
    for (const s of collectWallSegments()) {
      if (targetId && s.id !== targetId) continue;
      if (excludeId && s.id === excludeId) continue;
      const proj = projectPointToSegment(x, z, s.x1, s.z1, s.x2, s.z2);
      // Proximity belongs to the snap resolver. Only a real contact may split a wall.
      if (proj.dist > 1e-6) continue;
      const d1 = hypot2(x, z, s.x1, s.z1);
      const d2 = hypot2(x, z, s.x2, s.z2);
      if (d1 < 0.15 || d2 < 0.15) continue;
      if (!canEditKind('opening') && attachedOpenings(s.id).length) continue;
      if (splitWallAtPoint(s.obj, proj.x, proj.z)) return true;
    }
    return false;
  }

  function addZoneForClosedPoints(points, { recordUndo = true } = {}) {
    if (!points || points.length < 3) return false;
    const segs = [];
    for (let i = 0; i < points.length - 1; i++) {
      segs.push({ x1: points[i].x, z1: points[i].z, x2: points[i + 1].x, z2: points[i + 1].z });
    }
    const first = points[0];
    const last = points[points.length - 1];
    if (hypot2(first.x, first.z, last.x, last.z) > 0.05) {
      segs.push({ x1: last.x, z1: last.z, x2: first.x, z2: first.z });
    }
    return applyLoopsAsZones(findClosedLoops(segs), { recordUndo });
  }

  function applyLoopsAsZones(loops, { recordUndo = true } = {}) {
    if (!canEditKind('zone')) return false;
    const before = recordUndo && captureAreas(state);
    let added = false;
    for (const loop of loops) {
      // Walls and the area they enclose are committed as one floor transaction.
      if (state.zones.some(zone => hasBoundary(zone) && zone.points.every(p => containsPoint(loop.points, p)))) continue;
      if (!validAreaBoundary(loop.points)) continue;
      addArea(state, loop.points, nextId('zone'));
      added = true;
    }
    if (added) {
      if (before) pushUndo({ type: 'areaTransaction', value: before });
      refreshAreas();
    }
    return added;
  }

  function syncZonesFromAllWalls(options) {
    return applyLoopsAsZones(findClosedLoops(collectWallSegments()), options);
  }

  function setDrawMeasure(visible, text = "", clientX = 0, clientY = 0) {
    const el = $("draw-measure");
    if (!el) return;
    if (!visible) {
      el.classList.add("hidden");
      return;
    }
    el.textContent = text;
    el.classList.remove("hidden");
    const area = visibleEditingRect() || { left: 0, right: innerWidth, top: 0, bottom: innerHeight };
    const touch = document.body.classList.contains('touch-input');
    el.style.left = `${Math.max(area.left + 8, Math.min(clientX + 18, area.right - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(area.top + 8, Math.min(touch ? clientY - el.offsetHeight - 36 : clientY + 18, area.bottom - el.offsetHeight - 8))}px`;
  }

  function startZoneBoundary(id) {
    if (!isFloorSceneReady() || !canEditKind('zone')) return false;
    const zone = getZone(id);
    if (!zone || hasBoundary(zone)) return false;
    setTool('zone', { boundary: zone });
    return zoneBoundaryId === id;
  }

  // Keep the already placed sides visible as references for the next guide.
  // These are editor helpers only, never actual wall or area geometry.
  function syncZoneDraft() {
    if (zoneDraft) {
      scene.remove(zoneDraft);
      zoneDraft.geometry.dispose();
      zoneDraft = null;
    }
    if (zoneChainPoints.length >= 2) {
      const points = zoneChainPoints.map(p => new THREE.Vector3(p.x, .05, p.z));
      zoneDraft = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), previewLine.material);
      zoneDraft.renderOrder = previewLine.renderOrder;
      zoneDraft.name = 'drawing-area-draft';
      scene.add(zoneDraft);
    }
    requestRender();
  }

  function finishZoneChain(commit = false, boundary = zoneChainPoints) {
    let zone;
    if (commit && boundary.length >= 3 && canEditKind('zone')) {
      if (!validAreaBoundary(boundary)) {
        toast('区域边界不能交叉或重叠，请撤回上一点后重画', 'warn');
        return;
      }
      const area = Math.abs(polygonArea(boundary));
      const existing = state.zones.find(item => hasBoundary(item) && Math.abs(Math.abs(polygonArea(item.points)) - area) < 1e-6
        && boundary.every(p => containsPoint(item.points, p)) && item.points.every(p => containsPoint(boundary, p)));
      if (existing && zoneBoundaryId) {
        toast(`该边界已属于「${existing.name}」，请撤回上一点后重画`, 'warn');
        return;
      }
      if (existing) {
        zone = existing;
        toast('该范围已有区域，可直接改名');
      } else {
        const before = captureAreas(state);
        zone = addArea(state, boundary, nextId('zone'), zoneBoundaryId);
        if (!zone) {
          toast('待补画区域已变更，请重新选择', 'warn');
          setTool('select');
          return;
        }
        pushUndo({ type: 'areaTransaction', value: before });
        refreshAreas();
        const completed = before.zones.some(item => item.id === zone.id);
        toast(completed ? `已补画「${zone.name}」的边界` : '已创建区域，可在右侧命名', 'success');
      }
    }
    zoneChainPoints = [];
    syncZoneDraft();
    zoneBoundaryId = null;
    previewLine.visible = false;
    setOriginMarker(null);
    setDrawMeasure(false);
    if (zone) {
      setTool('select');
      openZonePanel(zone.id);
    }
    syncDrawingActions();
  }

  function finishWallChain() {
    cancelEditorGesture();
    const transactionBefore = wallTransactionBefore;
    const hasSegments = wallChainCount > 0;
    state.wallDrawStart = null;
    wallChainOrigin = null;
    wallChainCount = 0;
    wallChainPoints = [];
    wallPointSnapshots = [];
    lastWallClickAt = 0;
    lastWallClickPos = null;
    previewLine.visible = false;
    setPreviewColor(false);
    setOriginMarker(null);
    setDrawMeasure(false);
    if (state.currentTool === "wall") {
      const hint = $("hint");
      if (hint) hint.textContent = "点击加点 · 绘制操作条完成或闭合 · 双指平移和缩放";
    }
    const b = computeBoundsFromWalls();
    if (b) {
      state.floorBounds = b;
      buildFloors(state.floorBounds);
    }
    if (transactionBefore) {
      const action = hasSegments ? createFloorTransaction(transactionBefore, captureCurrentFloorData()) : null;
      wallTransactionBefore = null;
      if (action) pushUndo(action);
    }
    syncDrawingActions();
  }

  function tryCloseWallChain() {
    if (!state.wallDrawStart || !wallChainOrigin || wallChainCount < 2) return false;
    const o = wallChainOrigin;
    const s = state.wallDrawStart;
    const len = hypot2(s.x, s.z, o.x, o.z);
    if (len >= 0.15) {
      const wall = createWall(s.x, s.z, o.x, o.z, { recordUndo: false });
      maybeSplitWallsAt(s.x, s.z, wall.userData.id);
      maybeSplitWallsAt(o.x, o.z, wall.userData.id);
    }
    const pts = [...wallChainPoints, { x: o.x, z: o.z }];
    const named = addZoneForClosedPoints(pts, { recordUndo: false });
    if (!named) syncZonesFromAllWalls({ recordUndo: false });
    finishWallChain();
    scheduleAutoSave();
    toast(named ? "墙体已闭合 · 已划分区域" : "墙体已闭合", "success");
    return true;
  }

  function constrainWallPoint(hit, start) {
    const zone = state.currentTool === 'zone';
    const wall = state.currentTool === 'wall';
    const segments = state.snapEnabled && isKindVisible('wall') ? collectWallSegments() : [];
    const radius = Math.min(.1, 6 * planPixelSize());
    const origin = zone ? zoneChainPoints.length >= 3 && zoneChainPoints[0]
      : start && start === state.wallDrawStart && wallChainCount >= 2 && wallChainOrigin;
    const point = resolveDrawingPoint(hit, {
      start, origin, snap: state.snapEnabled,
      wallRadius: wall ? magnetRadius() : undefined,
      zoneRadius: zone ? radius : undefined, segments,
    });
    if (!start || !(wall || zone)) return point;
    const aligned = state.snapEnabled ? alignDrawingEndpoint(start, hit, point, segments, radius, zone) : point;
    if (zone) {
      const boundary = closingAreaLoop(zoneChainPoints, aligned, state.snapEnabled ? radius : 0);
      if (boundary) return { ...boundary[0], y: 0, close: true, boundary, magnet: '闭合' };
    }
    return aligned;
  }

  function alignDrawingEndpoint(start, hit, point, segments, radius, zone) {
    // Completed wall strokes are already in segments. An open area has no
    // implicit closing edge until the user actually closes the contour.
    function addEdges(points, closed) {
      for (let i = closed ? 0 : 1; i < points.length; i++) {
        const a = points[i - 1] || points.at(-1), b = points[i];
        segments.push({ x1: a.x, z1: a.z, x2: b.x, z2: b.z });
      }
    }
    if (isKindVisible('zone')) {
      for (const area of state.zones) if (hasBoundary(area)) addEdges(area.points, true);
      if (zone) addEdges(zoneChainPoints, false);
    }
    return alignParallelEndpoint(start, hit, point, segments, radius);
  }

  function setDrawingAids(hit) {
    snapMarker.visible = !!(hit?.magnet || hit?.guide);
    alignmentGuide.visible = !!hit?.guide;
    if (!snapMarker.visible) return;
    const unit = planPixelSize();
    snapMarker.position.set(hit.x, .06, hit.z);
    snapMarker.scale.setScalar(unit);
    if (!hit.guide) return;
    const { position, lineDistance } = alignmentGuide.geometry.attributes;
    position.setXYZ(0, hit.guide.x, .06, hit.guide.z);
    position.setXYZ(1, hit.x, .06, hit.z);
    lineDistance.setX(1, hypot2(hit.x, hit.z, hit.guide.x, hit.guide.z) / unit);
    position.needsUpdate = lineDistance.needsUpdate = true;
  }

  function setWallPreview(from, to, rectangle = false) {
    setDrawingAids(null);
    previewLine.visible = true;
    const points = previewGeom.attributes.position;
    points.setXYZ(0, from.x, .05, from.z);
    points.setXYZ(1, to.x, .05, rectangle ? from.z : to.z);
    if (rectangle) {
      points.setXYZ(2, to.x, .05, to.z);
      points.setXYZ(3, from.x, .05, to.z);
      points.setXYZ(4, from.x, .05, from.z);
    }
    previewGeom.setDrawRange(0, rectangle ? 5 : 2);
    points.needsUpdate = true;
    requestRender();
  }

  function beginWallChain(hit) {
    setDrawMeasure(false);
    wallTransactionBefore = captureCurrentFloorData();
    state.wallDrawStart = { x: hit.x, z: hit.z };
    wallChainOrigin = { ...state.wallDrawStart };
    wallChainCount = 0;
    wallChainPoints = [wallChainOrigin];
    setWallPreview(hit, hit);
    setOriginMarker(wallChainOrigin);
    setPreviewColor(false);
    syncDrawingActions();
  }

  function commitWallClick(e, stroke) {
    const raw = hitFloorRaw(e);
    if (!raw) return;
    const hit = constrainWallPoint(raw, stroke || state.wallDrawStart);
    if (stroke) {
      if (hypot2(stroke.x, stroke.z, hit.x, hit.z) < .15) {
        setOriginMarker(wallChainOrigin);
        return cancelEditorGesture();
      }
      if (stroke !== state.wallDrawStart) {
        if (state.wallDrawStart) finishWallChain();
        beginWallChain(stroke);
      }
    }
    const now = performance.now();
    const isDbl =
      !stroke && lastWallClickAt &&
      now - lastWallClickAt < 320 &&
      lastWallClickPos &&
      hypot2(hit.x, hit.z, lastWallClickPos.x, lastWallClickPos.z) < 0.35;
    lastWallClickAt = stroke ? 0 : now;
    lastWallClickPos = { x: hit.x, z: hit.z };

    if (!state.wallDrawStart) return beginWallChain(hit);

    // Double-click: close if possible, otherwise end open polyline
    if (isDbl) {
      if (wallChainCount >= 2 && tryCloseWallChain()) return;
      finishWallChain();
      toast("已结束折线");
      return;
    }

    if (hit.close) {
      tryCloseWallChain();
      return;
    }

    const len = hypot2(hit.x, hit.z, state.wallDrawStart.x, state.wallDrawStart.z);
    if (len < 0.15) {
      if (wallChainCount >= 1) {
        finishWallChain();
        toast("已结束折线");
      }
      return;
    }

    wallPointSnapshots.push(captureCurrentFloorData());
    const wall = createWall(state.wallDrawStart.x, state.wallDrawStart.z, hit.x, hit.z, { recordUndo: false });
    maybeSplitWallsAt(state.wallDrawStart.x, state.wallDrawStart.z, wall.userData.id);
    maybeSplitWallsAt(hit.x, hit.z, wall.userData.id);
    state.wallDrawStart = { x: hit.x, z: hit.z };
    wallChainCount += 1;
    wallChainPoints.push({ x: hit.x, z: hit.z });
    syncDrawingActions();
    setWallPreview(hit, hit);
    setOriginMarker(wallChainOrigin, state.snapEnabled && canCloseChain(hit.x, hit.z, wallChainOrigin, wallChainCount, WALL_CLOSE_SNAP * 2));
    scheduleAutoSave();
  }

  function commitRectClick(e, stroke) {
    const raw = hitFloorRaw(e);
    if (!raw) return;
    // Both axes must remain free for a diagonal, even with orthogonal walls.
    const hit = constrainWallPoint(raw, null);
    const start = state.rectDrawStart || stroke;
    if (!start) {
      state.rectDrawStart = { x: hit.x, z: hit.z };
      setWallPreview(hit, hit);
      setPreviewColor(false);
      setOriginMarker(hit, false);
      return;
    }
    const before = captureCurrentFloorData();
    const walls = createRectangleWalls(start.x, start.z, hit.x, hit.z, { recordUndo: false });
    state.rectDrawStart = null;
    previewLine.visible = false;
    setOriginMarker(null);
    setDrawMeasure(false);
    if (walls.length) {
      const b = computeBoundsFromWalls();
      if (b) {
        state.floorBounds = b;
        buildFloors(b);
      }
      syncZonesFromAllWalls({ recordUndo: false });
      const action = createFloorTransaction(before, captureCurrentFloorData(), "矩形围墙");
      if (action) pushUndo(action);
      selectEntity(walls[0]);
      setTool("select");
      scheduleAutoSave();
      toast(`矩形围墙 · ${walls.length} 面墙`);
    }
  }

  function commitZoneClick(e) {
    const raw = hitFloorRaw(e);
    if (!raw) return;
    const hit = constrainWallPoint(raw, zoneChainPoints.at(-1));
    if (!zoneChainPoints.length) {
      zoneChainPoints.push({ x: hit.x, z: hit.z });
      syncDrawingActions();
      setOriginMarker(hit, false);
      setWallPreview(hit, hit);
      return;
    }
    if (hit.close) {
      finishZoneChain(true, hit.boundary);
      return;
    }
    const last = zoneChainPoints.at(-1);
    if (Math.hypot(last.x - hit.x, last.z - hit.z) < 1e-6) return;
    zoneChainPoints.push({ x: hit.x, z: hit.z });
    syncDrawingActions();
    syncZoneDraft();
    setWallPreview(hit, hit);
  }

  function commitOpeningClick(e, kind) {
    const raw = hitFloorRaw(e);
    if (!raw) return;
    const snap = openingPoint(raw, kind);
    if (!snap) {
      toast(kind === "window" ? "请靠近长度和高度足够的墙体放置窗户" : "请靠近墙体放置门", "warn");
      return;
    }
    placeOpening(kind, snap);
  }

  /** Both direct placement and the selected wall's shortcuts share one undo step. */
  function placeOpening(kind, snap) {
    if (!isFloorSceneReady() || !['door', 'window'].includes(kind) || !canEditKind(kind)
      || entities.get(snap.id)?.userData.kind !== 'wall') return;
    const create = kind === 'window' ? createWindow : createDoor;
    const obj = create(snap.x, snap.z, snap.rotY, { wallId: snap.id, width: snap.width, height: snap.height });
    applyOpeningSnap(obj, snap);
    rebuildOpeningsFor(obj);
    pushUndo({ type: "addEntities", ids: [obj.userData.id] });
    setTool('select');
    selectEntity(obj, { properties: false });
    scheduleAutoSave();
    toast(kind === "window" ? "窗户已安装到墙体" : "门已安装到墙体", "success");
  }

  function beginWallTouch(info) {
    const touch = info.wallTouch = { point: info.stroke, adjusting: false };
    touch.timer = setTimeout(() => {
      if (getPointer() !== info || !info.wallTouch || info.dragged) return;
      touch.adjusting = true;
      updateDrawingPreview(drawPointer);
    }, 350);
  }

  function endWallTouch(info) {
    if (!info?.wallTouch) return;
    clearTimeout(info.wallTouch.timer);
    info.wallTouch = null;
    $('wall-start-lens').hidden = true;
  }

  function showWallTouch(touch, e, point) {
    touch.point = point;
    touch.dirty = true;
    const lens = $('wall-start-lens');
    lens.hidden = false;
    lens.dataset.adjusting = String(touch.adjusting);
    lens.querySelector('span').textContent = (touch.adjusting ? '沿墙微调' : '长按微调') + ' · ' + point.along.toFixed(2) + ' m';
    const area = visibleEditingRect();
    const left = THREE.MathUtils.clamp(e.clientX - 73, (area?.left ?? 0) + 4, (area?.right ?? innerWidth) - 150);
    const top = e.clientY - 144;
    lens.style.left = left + 'px';
    lens.style.top = (top >= (area?.top ?? 0) ? top : e.clientY + 44) + 'px';
  }

  function updateDrawingPreview(e) {
    const info = getPointer()?.pointerId === e.pointerId ? getPointer() : null;
    if (info?.wallTouch && (!state.snapEnabled || (info.dragged && !info.wallTouch.adjusting))) endWallTouch(info);
    const stroke = info?.dragged && !info.wallTouch?.adjusting ? info.stroke : null;
    const wallStart = stroke || state.wallDrawStart;
    const zone = state.currentTool === 'zone';
    if ((zone && !zoneChainPoints.length) || (state.currentTool === 'wall' && !wallStart)) {
      // Show the exact first vertex before committing it, without a rubber band.
      const raw = hitFloorRaw(e);
      const hit = raw && (info?.wallTouch ? wallStartOnSegment(raw, info.stroke.host) : constrainWallPoint(raw, null));
      previewLine.visible = !!hit?.magnet;
      previewGeom.setDrawRange(0, 0);
      setDrawingAids(hit);
      if (info?.wallTouch && hit) showWallTouch(info.wallTouch, e, hit);
      setDrawMeasure(!!hit?.host && !info?.wallTouch, hit?.magnet, e.clientX, e.clientY);
      requestRender();
      return;
    }
    if (state.currentTool === "wall" && wallStart) {
      const raw = hitFloorRaw(e);
      if (!raw) return;
      const hit = constrainWallPoint(raw, wallStart);
      setWallPreview(wallStart, hit);
      setDrawingAids(hit);
      setPreviewColor(!!(hit.close || hit.magnet));
      setOriginMarker(wallStart === state.wallDrawStart ? wallChainOrigin : wallStart, !!hit.close);
      const len = hypot2(hit.x, hit.z, wallStart.x, wallStart.z);
      const el = $("draw-measure");
      if (el) el.classList.toggle("close", !!hit.close);
      const label = hit.close ? '闭合' : hit.magnet || (hit.guide && '对齐') || (hit.axis === 'z' ? '水平' : hit.axis === 'x' ? '垂直' : '');
      setDrawMeasure(true, (label ? label + ' · ' : '') + len.toFixed(2) + ' m', e.clientX, e.clientY);
      return;
    }
    if (zone && zoneChainPoints.length) {
      const raw = hitFloorRaw(e);
      if (!raw) return;
      const last = zoneChainPoints[zoneChainPoints.length - 1];
      const origin = zoneChainPoints[0];
      const hit = constrainWallPoint(raw, last);
      const closing = hit.close;
      setWallPreview(last, hit);
      setDrawingAids(hit);
      setPreviewColor(closing || hit.magnet);
      setOriginMarker(closing ? hit : origin, closing);
      const label = hit.magnet || (hit.guide && '对齐') || (hit.axis === 'z' ? '水平' : hit.axis === 'x' ? '垂直' : '');
      setDrawMeasure(true, closing ? "闭合区域" : (label ? label + ' · ' : '') + zoneChainPoints.length + ' 点', e.clientX, e.clientY);
      return;
    }
    const rectStart = state.rectDrawStart || stroke;
    if (state.currentTool === "rect" && rectStart) {
      const raw = hitFloorRaw(e);
      if (!raw) return;
      const hit = constrainWallPoint(raw, null);
      setWallPreview(rectStart, hit, true);
      setPreviewColor(false);
      setOriginMarker(rectStart, false);
      setDrawMeasure(
        true,
        `${Math.abs(hit.x - rectStart.x).toFixed(2)} × ${Math.abs(hit.z - rectStart.z).toFixed(2)} m`,
        e.clientX,
        e.clientY
      );
      return;
    }
    if (state.currentTool === "door" || state.currentTool === "window") {
      const raw = hitFloorRaw(e);
      const snap = openingPoint(raw, state.currentTool);
      setOpeningPreview(snap, state.currentTool);
      if (snap) {
        const el = $("draw-measure");
        if (el) el.classList.remove("close");
        setDrawMeasure(true, `距墙起点 ${(snap.t * snap.length).toFixed(2)} m`, e.clientX, e.clientY);
      } else {
        setDrawMeasure(true, "靠近墙体", e.clientX, e.clientY);
      }
      return;
    }
    setOpeningPreview(null);
    setDrawMeasure(false);
  }

  return {
    get wallChainOrigin() { return wallChainOrigin; },
    get zoneBoundaryId() { return zoneBoundaryId; },
    set zoneBoundaryId(value) { zoneBoundaryId = value; },
    get drawPointer() { return drawPointer; },
    set drawPointer(value) { drawPointer = value; },
    set drawingReturnFloor(value) { drawingReturnFloor = value; },
    drawingDraft, handleDrawingAction, syncDrawingActions, cancelWallChain,
    removeLastWallPoint, ensureDrawHelpers, setOriginMarker, setOpeningPreview,
    syncDrawUi, maybeSplitWallsAt, setDrawMeasure, startZoneBoundary,
    finishZoneChain, finishWallChain, tryCloseWallChain, constrainWallPoint,
    beginWallChain, commitWallClick, commitRectClick, commitZoneClick,
    commitOpeningClick, placeOpening, beginWallTouch, endWallTouch,
    updateDrawingPreview,
  };
}
