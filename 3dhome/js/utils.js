/** Small DOM / math helpers + UX utilities */

export function $(id) {
  return document.getElementById(id);
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

export function snap(v, grid = 0.1) {
  return Math.round(v / grid) * grid;
}

const TAU = Math.PI * 2;

/** Wrap an angle in radians into [0, 2π), snapping near-2π float residue to 0. */
export function normalizeAngleRad(angle) {
  if (!Number.isFinite(angle)) return angle;
  const remainder = angle % TAU;
  const wrapped = remainder < 0 ? remainder + TAU : remainder;
  return wrapped === 0 || TAU - wrapped < 1e-9 ? 0 : wrapped;
}

/** Preserve the original snapshot for equivalent turns, including legacy negative rotations. */
export function editedAngleRad(before, next) {
  const angle = normalizeAngleRad(next);
  const delta = Math.abs(angle - normalizeAngleRad(before));
  return Math.min(delta, TAU - delta) <= 1e-6 ? before : angle;
}

export function inputAngleRad(before, degrees) {
  // Reduce before multiplying so even very large finite inputs stay finite.
  return editedAngleRad(before, (degrees % 360) * Math.PI / 180);
}

/** Keep sub-degree edits visible; a value rounded up to 360° displays as zero. */
export function displayAngleDeg(angle) {
  return Number((normalizeAngleRad(angle) * 180 / Math.PI).toFixed(3)) % 360;
}

// ---------------------------------------------------------------------------
// Toast notification system (queued, typed, animated)
// ---------------------------------------------------------------------------

const TOAST_ICONS = {
  success: "✓",
  warn: "⚠",
  info: "ℹ",
};

let toastQueue = [];
let toastActive = false;
let activeToastMessage = null;

function processToastQueue() {
  if (toastActive || !toastQueue.length) return;
  toastActive = true;
  const { msg, type, ms } = toastQueue.shift();
  activeToastMessage = msg;
  const container = $("toast-container");
  if (!container) { toastActive = false; activeToastMessage = null; return; }

  const el = document.createElement("div");
  el.className = `toast-item toast-${type}`;
  el.innerHTML = `<span class="toast-icon">${TOAST_ICONS[type] || TOAST_ICONS.info}</span><span class="toast-msg"></span>`;
  el.querySelector(".toast-msg").textContent = msg;
  container.appendChild(el);

  requestAnimationFrame(() => el.classList.add("show"));

  setTimeout(() => {
    el.classList.remove("show");
    el.classList.add("hide");
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      el.remove();
      toastActive = false;
      activeToastMessage = null;
      processToastQueue();
    };
    el.addEventListener("transitionend", finish, { once: true });
    // fallback in case transitionend doesn't fire
    setTimeout(finish, 400);
  }, ms);
}

/**
 * Show a toast notification.
 * @param {string} msg - Message text
 * @param {string|number} [typeOrMs] - 'success'|'warn'|'info' or duration ms
 * @param {number} [ms] - duration ms
 */
export function toast(msg, typeOrMs = "info", ms) {
  if (msg === activeToastMessage || toastQueue.some((item) => item.msg === msg)) return;
  let type = typeOrMs;
  if (typeof typeOrMs === "number") {
    ms = typeOrMs;
    type = "info";
  }
  if (!ms) ms = type === "warn" ? 4000 : 1800;
  toastQueue.push({ msg, type, ms });
  processToastQueue();
}

// ---------------------------------------------------------------------------
// Panel show/hide with animation
// ---------------------------------------------------------------------------

const PANEL_IDS = ["control-panel", "collection-control-panel", "collection-panel", "furniture-control-panel", "edit-panel", "zone-panel", "catalog-panel", "device-catalog-panel", "device-list-panel", "settings-panel", "new-floor-panel", "shortcuts-panel", "editor-layout-tools"];

export function showPanel(id) {
  const el = $(id);
  if (!el) return;
  el.classList.remove("hidden");
  document.dispatchEvent(new CustomEvent('panel-shown', { detail: { id } }));
  requestAnimationFrame(() => {
    if (!el.classList.contains("hidden")) el.classList.add("panel-visible");
  });
}

export function hidePanel(id) {
  const el = $(id);
  if (!el) return;
  if (!el.classList.contains('hidden')) document.dispatchEvent(new CustomEvent('panel-hiding', { detail: { id } }));
  el.classList.remove("panel-visible");
  el.classList.add("hidden");
}

/** Preview has one panel; editing keeps libraries, properties and modals separate. */
export function openExclusivePanel(id) {
  const scope = document.body.classList.contains('edit-mode') && $(id)?.dataset.panelScope;
  for (const pid of PANEL_IDS) {
    if (pid !== id && (!scope || $(pid)?.dataset.panelScope === scope)) hidePanel(pid);
  }
  showPanel(id);
}

// ---------------------------------------------------------------------------
// Custom confirm modal (replaces native confirm())
// ---------------------------------------------------------------------------

let confirmResolve = null;

/**
 * Show a styled confirm dialog. Returns a Promise<boolean>.
 * @param {string} message
 * @param {{ title?: string, confirmText?: string, cancelText?: string, danger?: boolean, requireChoice?: boolean }} [opts]
 */
export function showConfirm(message, opts = {}) {
  const overlay = $("modal-overlay");
  if (!overlay) return Promise.resolve(window.confirm(message));
  if (confirmResolve) return Promise.resolve(false);
  const title = opts.title || "确认操作";
  const confirmText = opts.confirmText || "确认";
  const cancelText = opts.cancelText || "取消";

  $("modal-title").textContent = title;
  $("modal-message").textContent = message;
  const confirmBtn = $("modal-confirm");
  confirmBtn.textContent = confirmText;
  confirmBtn.classList.toggle("danger", !!opts.danger);
  $("modal-cancel").textContent = cancelText;
  overlay.toggleAttribute('data-require-choice', !!opts.requireChoice);

  overlay.classList.remove("hidden");
  overlay.showModal();
  requestAnimationFrame(() => { if (overlay.open) overlay.classList.add("modal-visible"); });

  return new Promise((resolve) => {
    confirmResolve = resolve;
  });
}

export function initModal() {
  const overlay = $("modal-overlay");
  if (!overlay) return;
  const close = (val) => {
    if (overlay.open) overlay.close();
    overlay.classList.remove("modal-visible");
    overlay.classList.add("hidden");
    if (confirmResolve) { confirmResolve(val); confirmResolve = null; }
  };
  $("modal-confirm")?.addEventListener("click", () => close(true));
  $("modal-cancel")?.addEventListener("click", () => close(false));
  const dismiss = () => { if (!overlay.hasAttribute('data-require-choice')) close(false); };
  overlay.addEventListener("cancel", event => { event.preventDefault(); dismiss(); });
  overlay.addEventListener("click", (e) => { if (e.target === overlay) dismiss(); });
}
