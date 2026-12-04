// The film's overlay, installed with context.addInitScript before any page
// loads. Captions, title cards and the cursor are page DOM, so they are in the
// recorded frames exactly when the spec drew them and cannot drift. Adapted
// from the ccc-site walkthrough (fabianvf/ccc-site, tests/video).
//
// Two corner squares carry data for edit.mjs, which reads them back out of the
// video because Playwright's video clock drifts from the test's:
//   bottom-right: magenta while waiting (cut), cyan while waiting (sped up 8x)
//   bottom-left:  the index of the caption on screen, 2 bits per channel
(() => {
  const css = `
    #__ov-note{position:fixed;z-index:2147483647;max-width:340px;padding:12px 16px;border-radius:10px;background:#111827;color:#fff;font:600 18px/1.35 "Red Hat Text",system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.35);pointer-events:none;opacity:0;transition:opacity .25s ease,top .35s ease,left .35s ease}
    #__ov-note.on{opacity:1}
    #__ov-note .ours{display:block;margin-bottom:6px;font:800 12px/1 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#e0b75d}
    #__ov-note.ours{border:2px solid #e0b75d}
    #__ov-note .fresh{display:inline-block;margin-left:8px;padding:2px 6px;border-radius:4px;background:#5dc8e0;color:#0b1a22;font:800 11px/1 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;vertical-align:1px}
    #__ov-cursor{position:fixed;z-index:2147483647;width:28px;height:28px;margin:-3px 0 0 -4px;pointer-events:none;transition:left .5s cubic-bezier(.4,0,.2,1),top .5s cubic-bezier(.4,0,.2,1);filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}
    .__ov-ripple{position:fixed;z-index:2147483646;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid #e0b75d;pointer-events:none;animation:__ov-r .55s ease-out forwards}
    @keyframes __ov-r{from{transform:scale(.3);opacity:1}to{transform:scale(1.4);opacity:0}}
    #__ov-card{position:fixed;inset:0;z-index:2147483646;display:none;align-items:center;justify-content:center;background:rgba(15,18,25,.7);pointer-events:none}
    #__ov-card div{max-width:760px;padding:28px 34px;border-radius:14px;background:#fff;color:#111;font:500 20px/1.45 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.4)}
    #__ov-card h2{margin:0 0 10px;font:800 28px/1.2 system-ui,sans-serif}
    #__ov-fast{position:fixed;top:14px;right:14px;z-index:2147483647;display:none;padding:6px 12px;border-radius:999px;background:#0e7490;color:#fff;font:700 14px/1.2 system-ui,sans-serif;pointer-events:none}
    #__ov-wait,#__ov-idx{position:fixed;bottom:4px;width:8px;height:8px;z-index:2147483647;pointer-events:none}
    #__ov-wait{right:4px;display:none}
    #__ov-idx{left:4px;background:#000}`;

  const el = (id) => {
    let e = document.getElementById(id);
    if (!e) {
      e = document.createElement("div");
      e.id = id;
      document.documentElement.append(e);
    }
    return e;
  };
  const level = (v) => [0, 85, 170, 255][v & 3];
  // What the spec has set on this page. The restore in start() is async, so
  // it must not overwrite a newer call with its older snapshot: a stale
  // "waiting" there would cut everything after it.
  const touched = { waiting: false, index: false };

  const ov = {
    note(text, rect, ours, index, fresh) {
      const e = el("__ov-note");
      ov.index(text ? index : 0);
      if (!text || !rect) {
        e.classList.remove("on");
        return;
      }
      e.className = ours ? "ours" : "";
      const tag = fresh ? '<span class="fresh">New</span>' : "";
      e.innerHTML = ours ? `<span class="ours">Our change${tag}</span><span></span>` : "<span></span>";
      e.lastChild.textContent = text;
      const w = e.offsetWidth, h = e.offsetHeight, gap = 22, W = innerWidth, H = innerHeight;
      // Right of the target, else below it, else above: never on top of it.
      let left = rect.x + rect.width + gap, top = rect.y + rect.height / 2 - h / 2;
      if (left + w > W - 12) {
        left = Math.min(Math.max(12, rect.x + rect.width - w), W - w - 12);
        top = rect.y + rect.height + gap;
        if (top + h > H - 40) top = rect.y - gap - h;
      }
      e.style.left = `${left}px`;
      e.style.top = `${Math.min(Math.max(12, top), H - h - 40)}px`;
      requestAnimationFrame(() => e.classList.add("on"));
    },
    card(title, body, index) {
      const e = el("__ov-card");
      ov.index(title ? index : 0);
      e.style.display = title ? "flex" : "none";
      e.innerHTML = title ? "<div><h2></h2><p style=\"margin:0\"></p></div>" : "";
      if (title) {
        e.querySelector("h2").textContent = title;
        e.querySelector("p").textContent = body;
      }
    },
    cursor(x, y, click) {
      const c = el("__ov-cursor");
      if (!c.innerHTML) c.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M4 2l15 11-6.5 1.2L16 21l-3 1.4-3.4-6.8L4 20z" fill="#fff" stroke="#111" stroke-width="1.5" stroke-linejoin="round"/></svg>';
      c.style.left = `${x}px`;
      c.style.top = `${y}px`;
      if (click) {
        const r = document.createElement("div");
        r.className = "__ov-ripple";
        r.style.left = `${x}px`;
        r.style.top = `${y}px`;
        document.documentElement.append(r);
        setTimeout(() => r.remove(), 700);
      }
    },
    // mode: "" (not waiting), "cut", or "fast"
    waiting(mode) {
      touched.waiting = true;
      const w = el("__ov-wait");
      w.style.display = mode ? "block" : "none";
      w.style.background = mode === "fast" ? "#00ffff" : "#ff00ff";
      const f = el("__ov-fast");
      f.textContent = "8x";
      f.style.display = mode === "fast" ? "block" : "none";
    },
    index(i) {
      touched.index = true;
      el("__ov-idx").style.background = `rgb(${level(i >> 4)},${level(i >> 2)},${level(i)})`;
    },
  };
  window.__ov = ov;

  const start = async () => {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    // Playwright's recorder only takes a frame when the page repaints, so on
    // a still page a card or caption can be drawn and never reach the video.
    // One near-invisible pixel that changes every frame keeps it painting.
    const tick = el("__ov-tick");
    Object.assign(tick.style, { position: "fixed", top: "0", left: "0", width: "1px", height: "1px", zIndex: "2147483647", pointerEvents: "none" });
    let n = 0;
    const paint = () => {
      tick.style.background = `rgba(0,0,0,${(n++ % 2) * 0.01 + 0.01})`;
      requestAnimationFrame(paint);
    };
    requestAnimationFrame(paint);
    // The spec's state survives navigations: re-apply it on every page.
    const s = await window.__overlayState?.();
    if (!s) return;
    if (!touched.waiting) ov.waiting(s.waiting);
    ov.cursor(s.cursor.x, s.cursor.y, false);
    if (!touched.index) ov.index(s.index);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
