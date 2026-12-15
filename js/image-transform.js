"use strict";

// All manipulation takes place in Mercator world coordinates, not screen pixels.
const ImageTransform = {
  point(s, u, v) {
    const c = OverlayCoordinates.project(s), a = s.angle * Math.PI / 180;
    return { x: c.x + Math.cos(a) * u * s.width - Math.sin(a) * v * s.height,
      y: c.y + Math.sin(a) * u * s.width + Math.cos(a) * v * s.height };
  },
  drag(s, kind, start, current) {
    const result = { ...s }, c = OverlayCoordinates.project(s);
    if (kind === "move") {
      Object.assign(result, OverlayCoordinates.unproject({ x: c.x + current.x - start.x, y: c.y + current.y - start.y }));
      return result;
    }
    if (kind === "rotate") {
      const u = { x: start.x - c.x, y: start.y - c.y }, v = { x: current.x - c.x, y: current.y - c.y };
      if (Math.hypot(v.x, v.y) < Math.min(s.width, s.height) * 0.05) return result;
      const delta = Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y);
      result.angle = ((s.angle + delta * 180 / Math.PI + 540) % 360) - 180;
      return result;
    }
    const [u, v] = kind.split(",").map(Number);
    const anchor = this.point(s, -u, -v), a = s.angle * Math.PI / 180;
    const dx = current.x - start.x, dy = current.y - start.y;
    const lx = Math.cos(a) * dx + Math.sin(a) * dy;
    const ly = -Math.sin(a) * dx + Math.cos(a) * dy;
    if (u && v) {
      // A corner scales uniformly around the fixed opposite corner.
      const vx = 2 * u * s.width, vy = 2 * v * s.height;
      const scale = Math.max(0.02, Math.min(50, 1 + (lx * vx + ly * vy) / (vx * vx + vy * vy)));
      result.width *= scale; result.height *= scale;
    } else if (u) result.width = Math.max(s.width * 0.02, Math.min(s.width * 50, s.width + lx / (2 * u)));
    else result.height = Math.max(s.height * 0.02, Math.min(s.height * 50, s.height + ly / (2 * v)));
    Object.assign(result, OverlayCoordinates.unproject({
      x: anchor.x + Math.cos(a) * u * result.width - Math.sin(a) * v * result.height,
      y: anchor.y + Math.sin(a) * u * result.width + Math.cos(a) * v * result.height
    }));
    return result;
  }
};

function createImageHandles(mapView, getState, update, onEditing) {
  const map = mapView.map, host = document.getElementById("map");
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.classList.add("image-handles"); svg.hidden = true;
  host.parentNode.appendChild(svg);
  function element(tag, attrs) {
    const node = document.createElementNS(ns, tag);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    svg.appendChild(node); return node;
  }
  const body = element("polygon", { "data-action": "move", class: "image-outline" });
  const stem = element("line", { class: "image-rotate-stem" });
  const positions = [[-.5,-.5],[0,-.5],[.5,-.5],[.5,0],[.5,.5],[0,.5],[-.5,.5],[-.5,0]];
  const handles = positions.map(([u,v]) => element("circle", { r: 7, "data-action": `${u},${v}`, class: "image-resize-handle" }));
  const rotate = element("circle", { r: 10, "data-action": "rotate", class: "image-rotate-handle" });
  const title = document.createElementNS(ns, "title"); title.textContent = "Povuci za rotaciju oko centra"; rotate.appendChild(title);
  let editing = false, drag = null, pending = null, frame = 0;
  function screen(u,v) { return map.geoToScreen(OverlayCoordinates.unproject(ImageTransform.point(getState(),u,v))); }
  function draw() {
    const state = getState(); svg.style.display = editing && state?.visible ? "block" : "none";
    if (!editing || !state) return;
    const points = positions.map(([u,v]) => screen(u,v));
    if (points.some(p => !p)) return;
    body.setAttribute("points", [0,2,4,6].map(i => `${points[i].x},${points[i].y}`).join(" "));
    handles.forEach((node,i) => { node.setAttribute("cx",points[i].x); node.setAttribute("cy",points[i].y); });
    const center = screen(0,0), top = points[1], length = Math.hypot(top.x-center.x,top.y-center.y) || 1;
    const rx = top.x + (top.x-center.x) / length * 38, ry = top.y + (top.y-center.y) / length * 38;
    stem.setAttribute("x1",top.x); stem.setAttribute("y1",top.y); stem.setAttribute("x2",rx); stem.setAttribute("y2",ry);
    rotate.setAttribute("cx",rx); rotate.setAttribute("cy",ry);
  }
  function pointer(event) {
    const rect = host.getBoundingClientRect();
    const p = map.screenToGeo(event.clientX-rect.left,event.clientY-rect.top);
    return p && OverlayCoordinates.project(p);
  }
  function flush() { frame = 0; if (pending) { update(pending); pending = null; } }
  function end(event, cancel = false) {
    if (!drag || (event && event.pointerId !== drag.id)) return;
    const original = drag.state;
    if (frame) cancelAnimationFrame(frame);
    flush();
    const id = drag.id; drag = null;
    if (svg.hasPointerCapture(id)) svg.releasePointerCapture(id);
    mapView.setNavigationEnabled(true);
    if (cancel) update(original);
  }
  svg.addEventListener("pointerdown", event => {
    if (!editing || event.button !== 0 || drag) return;
    const action = event.target.getAttribute("data-action"), start = pointer(event);
    if (!action || !start) return;
    event.preventDefault(); event.stopPropagation();
    drag = { id: event.pointerId, action, start, state: { ...getState() } };
    mapView.setNavigationEnabled(false);
    svg.setPointerCapture(event.pointerId);
  });
  svg.addEventListener("pointermove", event => {
    if (!drag || event.pointerId !== drag.id) return;
    event.preventDefault(); event.stopPropagation();
    const current = pointer(event); if (!current) return;
    pending = ImageTransform.drag(drag.state,drag.action,drag.start,current);
    if (!frame) frame = requestAnimationFrame(flush);
  });
  svg.addEventListener("pointerup", event => end(event));
  svg.addEventListener("pointercancel", event => end(event,true));
  svg.addEventListener("lostpointercapture", event => end(event,true));
  svg.addEventListener("click", event => event.stopPropagation());
  window.addEventListener("blur", () => end(null,true));
  document.addEventListener("keydown", event => { if (event.key === "Escape") { end(null,true); setEditing(false); } });
  function setEditing(value) {
    end(null); editing = Boolean(value && getState());
    if (editing) {
      map.getViewModel().setLookAtData({ tilt: 0 });
      onEditing();
    }
    document.getElementById("image-edit").setAttribute("aria-pressed",String(editing));
    document.getElementById("image-edit").textContent = editing ? "Zaključaj sliku" : "Podesi mišem";
    draw();
  }
  map.addEventListener("mapviewchange",draw);
  new ResizeObserver(draw).observe(host);
  return { draw, setEditing };
}
