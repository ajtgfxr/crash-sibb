(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  function draw() {
    const seconds = Math.max(0, Math.min(60, Number($('labSeconds').value) || 0));
    $('labMultiplier').textContent = Math.min(25, Math.exp(.14 * seconds)).toFixed(2) + '×';
    const bombs = Math.max(2, Math.min(4, Number($('labBombs').value) || 2));
    const rows = Math.max(1, Math.min(5, Number($('labRows').value) || 1));
    $('labProbability').textContent = (Math.pow((5 - bombs) / 5, rows) * 100).toFixed(2) + '%';
  }
  ['labSeconds', 'labBombs', 'labRows'].forEach(id => $(id).addEventListener('input', draw));
  draw();
})();
