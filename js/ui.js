// Utilidades de interfaz compartidas por todas las pantallas.
const $modal = document.getElementById("modal");

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Mensaje corto abajo. actions: [{ label, onClick }] (por ejemplo "Deshacer").
export function toast(msg, actions = []) {
  const t = document.getElementById("toast");
  t.innerHTML = `<span>${esc(msg)}</span>` + actions.map((a, i) => `<button data-i="${i}">${esc(a.label)}</button>`).join("");
  t.querySelectorAll("button").forEach((b) =>
    b.addEventListener("click", () => {
      t.hidden = true;
      actions[b.dataset.i].onClick();
    })
  );
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), actions.length ? 6000 : 2600);
}

export function openModal(html, onReady) {
  $modal.innerHTML = html;
  if (!$modal.open) $modal.showModal();
  $modal.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => $modal.close()));
  onReady?.($modal);
}

$modal.addEventListener("click", (e) => {
  if (e.target === $modal) $modal.close(); // tocar afuera cierra
});

