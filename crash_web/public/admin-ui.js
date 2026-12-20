(() => {
  const tabs = [...document.querySelectorAll('.ad-tab')], panes = [...document.querySelectorAll('.ad-pane')];
  function show(name) {
    if (!panes.some(p => p.id === 'pane-' + name)) name = 'home';
    tabs.forEach(t => t.classList.toggle('on', t.dataset.tab === name));
    panes.forEach(p => p.classList.toggle('on', p.id === 'pane-' + name));
    try { history.replaceState(null, '', '#' + name); } catch {}
  }
  tabs.forEach(t => t.addEventListener('click', () => show(t.dataset.tab)));
  show(location.hash.slice(1) || 'home');
})();
