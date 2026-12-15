"use strict";

// Image coordinates live in Web Mercator, independent of screen size and zoom.
const OverlayCoordinates = {
  project({ lat, lng }) {
    const radians = Math.PI / 180;
    return { x: lng / 360, y: -Math.log(Math.tan(Math.PI / 4 + Math.max(-85, Math.min(85, lat)) * radians / 2)) / (2 * Math.PI) };
  },
  unproject({ x, y }) {
    return { lat: (2 * Math.atan(Math.exp(-y * 2 * Math.PI)) - Math.PI / 2) * 180 / Math.PI, lng: x * 360 };
  }
};

function createImageOverlay(mapView, drawing) {
  const map = mapView.map;
  const panel = document.getElementById("image-panel");
  const controls = document.getElementById("image-controls");
  const message = document.getElementById("image-message");
  const widthInput = document.getElementById("image-width");
  const heightInput = document.getElementById("image-height");
  const angleInput = document.getElementById("image-angle");
  const opacityInput = document.getElementById("image-opacity");
  const order = document.getElementById("image-order");
  const visible = document.getElementById("image-visible");
  const place = document.getElementById("image-place");
  let image, source, overlay, state, placing = false, generation = 0;
  const canvas = document.createElement("canvas");
  const storageKey = "here-measure-image-v1";

  const handles = createImageHandles(mapView, () => state, next => {
    const rebuild = !state || next.angle !== state.angle || next.width / next.height !== state.width / state.height;
    state = next; render(rebuild);
  }, () => { stopPlacing(); drawing.setMode("pan"); });
  document.getElementById("image-edit").onclick = () => handles.setEditing(document.getElementById("image-edit").getAttribute("aria-pressed") !== "true");

  function stopPlacing() {
    placing = false;
    place.setAttribute("aria-pressed", "false");
  }
  function sync() {
    widthInput.value = (state.width * 40075016.686 * Math.cos(state.lat * Math.PI / 180)).toFixed(2);
    heightInput.value = (state.height * 40075016.686 * Math.cos(state.lat * Math.PI / 180)).toFixed(2);
    angleInput.value = state.angle;
    opacityInput.value = state.opacity * 100;
    document.getElementById("image-opacity-value").value = `${Math.round(state.opacity * 100)}%`;
    order.value = state.order;
    visible.checked = state.visible;
  }
  function render(rebuild = true) {
    if (!image) return;
    const angle = state.angle * Math.PI / 180;
    const w = image.naturalWidth, h = image.naturalHeight;
    const displayHeight = w * state.height / state.width;
    const bw = Math.abs(w * Math.cos(angle)) + Math.abs(displayHeight * Math.sin(angle));
    const bh = Math.abs(w * Math.sin(angle)) + Math.abs(displayHeight * Math.cos(angle));
    if (rebuild) {
      const scale = Math.min(1, 4096 / Math.max(bw, bh));
      canvas.width = Math.max(1, Math.ceil(bw * scale));
      canvas.height = Math.max(1, Math.ceil(bh * scale));
      const ctx = canvas.getContext("2d");
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(angle);
      ctx.drawImage(image, -w * scale / 2, -displayHeight * scale / 2, w * scale, displayHeight * scale);
    }
    const center = OverlayCoordinates.project(state);
    const dx = state.width * bw / w / 2, dy = state.width * bh / w / 2;
    const nw = OverlayCoordinates.unproject({ x: center.x - dx, y: center.y - dy });
    const se = OverlayCoordinates.unproject({ x: center.x + dx, y: center.y + dy });
    const bounds = new H.geo.Rect(nw.lat, nw.lng, se.lat, se.lng);
    if (overlay) {
      overlay.setGeometry(bounds);
      if (rebuild) overlay.setBitmap(canvas);
    } else {
      overlay = new H.map.Overlay(bounds, canvas);
      map.addObject(overlay);
    }
    overlay.setOpacity(state.opacity);
    overlay.setVisibility(state.visible);
    overlay.setZIndex(state.order === "front" ? 5 : 0);
    sync();
    handles.draw();
  }
  async function load(data, name, saved) {
    const token = ++generation;
    const candidate = new Image();
    await new Promise((resolve, reject) => {
      candidate.onload = resolve;
      candidate.onerror = () => reject(new Error("IMAGE_DECODE"));
      candidate.src = data;
    });
    if (token !== generation) return;
    image = candidate; source = data;
    const center = map.getCenter();
    const viewportWidth = document.getElementById("map").clientWidth || 1000;
    // Mercator world width is 256 CSS pixels at zoom 0; no screenToGeo
    // calls at viewport edges (which may lie outside the ground plane).
    const initialWidth = viewportWidth * 0.7 / (256 * 2 ** map.getZoom());
    state = saved || { lat: center.lat, lng: center.lng,
      width: initialWidth,
      angle: 0, opacity: 0.5, order: "back", visible: true };
    state.height = state.height || state.width * image.naturalHeight / image.naturalWidth;
    controls.disabled = false;
    render();
    message.textContent = `${name} · Poravnaj prema raskrsnicama i tačkama na tlu. Ručno poravnanje nije geodetsko merenje.`;
  }
  document.getElementById("image-toggle").disabled = false;
  document.getElementById("image-toggle").onclick = () => { panel.hidden = !panel.hidden; };
  document.getElementById("image-close").onclick = () => { panel.hidden = true; stopPlacing(); handles.setEditing(false); };
  document.getElementById("image-file").onchange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if ((!/^image\/(jpeg|png|webp)$/i.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) || file.size > 30 * 1024 * 1024) {
      message.textContent = "Izaberi JPG, PNG ili WebP do 30 MB."; return;
    }
    let stage = "čitanje fajla";
    message.textContent = "Učitavanje slike…";
    try {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file);
      });
      stopPlacing();
      stage = "prikaz na mapi";
      await load(data, file.name);
    } catch (error) {
      message.textContent = error.message === "IMAGE_DECODE"
        ? "Pregledač ne može da otvori ovaj fajl. Sačuvaj ga kao JPG ili PNG pa pokušaj ponovo."
        : `Učitavanje nije uspelo: ${stage} (${error.name || "Error"}).`;
    }
    event.target.value = "";
  };
  place.onclick = () => {
    placing = !placing;
    if (placing) { handles.setEditing(false); drawing.setMode("pan"); }
    place.setAttribute("aria-pressed", String(placing));
    message.textContent = placing ? "Klikni na mapu da postaviš centar slike. Esc otkazuje." : "Položaj zaključan; mapa se slobodno pomera.";
  };
  document.querySelectorAll("[data-mode]").forEach(button => button.addEventListener("click", () => { stopPlacing(); handles.setEditing(false); }));
  document.addEventListener("keydown", event => { if (event.key === "Escape") stopPlacing(); });
  map.addEventListener("tap", event => {
    if (!placing || !image) return;
    const p = event.currentPointer;
    const point = map.screenToGeo(p.viewportX, p.viewportY);
    if (point) { state.lat = point.lat; state.lng = point.lng; render(false); stopPlacing(); }
  });
  widthInput.onchange = () => {
    const metres = Number(widthInput.value);
    if (Number.isFinite(metres) && metres >= 1 && metres <= 100000) {
      state.width = metres / (40075016.686 * Math.cos(state.lat * Math.PI / 180)); render();
    } else sync();
  };
  heightInput.onchange = () => {
    const metres = Number(heightInput.value);
    if (Number.isFinite(metres) && metres >= 1 && metres <= 100000) {
      state.height = metres / (40075016.686 * Math.cos(state.lat * Math.PI / 180)); render();
    } else sync();
  };
  angleInput.oninput = () => {
    const angle = Number(angleInput.value);
    if (Number.isFinite(angle) && angle >= -180 && angle <= 180) { state.angle = angle; render(); }
  };
  opacityInput.oninput = () => { state.opacity = Number(opacityInput.value) / 100; render(false); };
  order.onchange = () => { state.order = order.value; render(false); };
  visible.onchange = () => { state.visible = visible.checked; render(false); };
  document.querySelectorAll("[data-image-scale]").forEach(button => {
    button.onclick = () => { state.width *= Number(button.dataset.imageScale); state.height *= Number(button.dataset.imageScale); render(false); };
  });
  document.querySelectorAll("[data-image-move]").forEach(button => {
    button.onclick = () => {
      const direction = button.dataset.imageMove;
      const p = OverlayCoordinates.project(state);
      const step = Number(document.getElementById("image-step").value) / (40075016.686 * Math.cos(state.lat * Math.PI / 180));
      p.x += direction === "east" ? step : direction === "west" ? -step : 0;
      p.y += direction === "south" ? step : direction === "north" ? -step : 0;
      Object.assign(state, OverlayCoordinates.unproject(p)); render(false);
    };
  });
  document.getElementById("image-fit").onclick = () => map.getViewModel().setLookAtData({ bounds: overlay.getGeometry() });
  document.getElementById("image-remove").onclick = () => {
    generation++; stopPlacing(); handles.setEditing(false);
    if (overlay) map.removeObject(overlay);
    overlay = image = source = state = null; controls.disabled = true;
    message.textContent = "Slika uklonjena. Sačuvana kopija ostaje dostupna preko Učitaj sačuvano.";
  };
  async function database() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(storageKey, 1);
      request.onupgradeneeded = () => request.result.createObjectStore("images");
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
  }
  document.getElementById("image-save").onclick = async () => {
    let db;
    try {
      db = await database();
      await new Promise((resolve, reject) => {
        const tx = db.transaction("images", "readwrite");
        tx.objectStore("images").put({ source, state: { ...state } }, "current");
        tx.oncomplete = resolve; tx.onerror = tx.onabort = reject;
      });
      message.textContent = "Slika i položaj sačuvani u ovom pregledaču.";
    } catch { message.textContent = "Čuvanje nije uspelo. Proveri slobodan prostor i dozvole pregledača."; }
    finally { db?.close(); }
  };
  document.getElementById("image-restore").onclick = async () => {
    let db;
    try {
      db = await database();
      const saved = await new Promise((resolve, reject) => {
        const request = db.transaction("images").objectStore("images").get("current");
        request.onsuccess = () => resolve(request.result); request.onerror = reject;
      });
      if (!saved) { message.textContent = "Nema sačuvane slike u ovom pregledaču."; return; }
      stopPlacing(); await load(saved.source, "Sačuvana slika", saved.state);
      map.getViewModel().setLookAtData({ bounds: overlay.getGeometry() });
    } catch { message.textContent = "Sačuvana slika nije dostupna."; }
    finally { db?.close(); }
  };
}
