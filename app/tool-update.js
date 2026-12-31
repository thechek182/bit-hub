// The update bar for a tool window. One copy, used by every tool that does not carry its own.
// When a newer BiT Hub is ready, a bar at the top of the window says so and offers to restart.
(function () {
  const bar = document.getElementById('twUpdate'); if (!bar || !window.hub || !window.hub.checkUpdate) return;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  async function check() {
    let r; try { r = await window.hub.checkUpdate(false); } catch (e) { return; }
    if (!r || !(r.newer && r.state === 'ready') || bar.dataset.later === r.available) { bar.hidden = true; return; }
    if (bar.dataset.shown === r.available) return;
    bar.dataset.shown = r.available; bar.innerHTML = ''; bar.hidden = false;
    bar.appendChild(el('span', null, 'An update is ready (BiT Hub v' + r.available + '). Restart to get it.'));
    const go = el('button', null, 'Restart now'); const later = el('button', 'ghost', 'Later');
    go.addEventListener('click', () => window.hub.restart());
    later.addEventListener('click', () => { bar.dataset.later = r.available; bar.hidden = true; });
    bar.appendChild(go); bar.appendChild(later);
  }
  check(); setInterval(check, 30000); window.addEventListener('focus', check);
})();
