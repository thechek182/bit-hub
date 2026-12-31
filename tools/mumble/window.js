// Mumble's own window.
(async function () {
  const info = await window.hub.info();
  const who = document.getElementById('twWho');
  who.textContent = info.user ? 'Editing as ' + info.user.charAt(0).toUpperCase() + info.user.slice(1) : 'Choose who is editing in BiT Hub first';
  window.Mumble.init();
  window.Mumble.open();
  window.addEventListener('focus', async () => {
    const i = await window.hub.info();
    who.textContent = i.user ? 'Editing as ' + i.user.charAt(0).toUpperCase() + i.user.slice(1) : 'Choose who is editing in BiT Hub first';
  });
})();
