// Bed om en ny tegning af skærmen uden at importere tegningen selv (render.js).
// render.js registrerer sig ved opstart. Modulet har ingen imports, så det kan bruges overalt.
let renderer = () => {};
export function setRenderer(fn) {
  renderer = fn;
}
export function render(force) {
  renderer(force);
}
