// HUD: builds chips, routes actions, hint bar, stats.

const hud = () => document.getElementById('hud');

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function group(labelText) {
  const g = el('div', 'hud-group');
  if (labelText) g.appendChild(el('span', 'hud-label', labelText));
  return g;
}

export class HUD {
  constructor({ species, decor, onMode, onAddFish, onRemoveFish, onSelectDecor, onPlaceArm, onNewTank, onViewReset, onDeleteSelected }) {
    this.chips = {};
    const root = hud();
    root.innerHTML = '';

    /* --- fish group --- */
    const fishG = group('fish');
    for (const sp of Object.values(species)) {
      const chip = el('button', 'chip');
      const sw = el('span', 'swatch');
      sw.style.background = sp.swatch;
      chip.append(sw, el('span', null, sp.label));
      const badge = el('b', null, '0');
      chip.appendChild(badge);
      chip.title = `Add ${sp.label} (right-click removes one)`;
      chip.addEventListener('click', () => onAddFish(sp.id));
      chip.addEventListener('contextmenu', (ev) => { ev.preventDefault(); onRemoveFish(sp.id); });
      fishG.appendChild(chip);
      this.chips[`fish:${sp.id}`] = { chip, badge };
    }
    root.appendChild(fishG);

    /* --- aquascape group --- */
    const decG = group('scape');
    const placeChip = el('button', 'chip', '✦ Place');
    placeChip.title = 'Toggle placement mode';
    placeChip.addEventListener('click', () => onPlaceArm());
    decG.appendChild(placeChip);
    this.chips.place = { chip: placeChip };
    for (const d of decor) {
      const chip = el('button', 'chip');
      const sw = el('span', 'swatch');
      sw.style.background = d.color;
      chip.append(sw, el('span', null, d.label));
      chip.style.display = 'none';
      chip.addEventListener('click', () => onSelectDecor(d.id));
      decG.appendChild(chip);
      this.chips[`decor:${d.id}`] = { chip, hidden: true };
    }
    root.appendChild(decG);

    /* --- tools group --- */
    const toolG = group('tools');
    const feedChip = el('button', 'chip action', '◦ Feed');
    feedChip.title = 'Click the tank to scatter food';
    feedChip.addEventListener('click', () => onMode('feed'));
    toolG.appendChild(feedChip);
    this.chips.feed = { chip: feedChip };

    const rmChip = el('button', 'chip danger', '✕ Remove');
    rmChip.title = 'Click a fish or ornament to remove';
    rmChip.addEventListener('click', () => onMode('remove'));
    toolG.appendChild(rmChip);
    this.chips.remove = { chip: rmChip };

    const obsChip = el('button', 'chip', '◉ Observe');
    obsChip.title = 'Free camera (Esc)';
    obsChip.addEventListener('click', () => onMode('observe'));
    toolG.appendChild(obsChip);
    this.chips.observe = { chip: obsChip };
    root.appendChild(toolG);

    /* --- scene group --- */
    const scG = group('scene');
    const viewChip = el('button', 'chip', '⟲ View');
    viewChip.title = 'Reset camera to the default composition';
    viewChip.addEventListener('click', () => onViewReset());
    scG.appendChild(viewChip);
    const newChip = el('button', 'chip', '≋ New tank');
    newChip.title = 'Restock with a fresh aquascape';
    newChip.addEventListener('click', () => onNewTank());
    scG.appendChild(newChip);
    root.appendChild(scG);

    const hint = document.getElementById('hint');
    let hintTimer = null;
    this.defaultHint = hint.textContent;
    this.setHint = (text, ms = 2200) => {
      hint.textContent = text;
      hint.classList.add('flash');
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => {
        hint.textContent = this.defaultHint;
        hint.classList.remove('flash');
      }, ms);
    };

    this.statFish = document.getElementById('stat-fish');
    this.statFed = document.getElementById('stat-fed');
    this.activeMode = 'observe';
  }

  setMode(mode) {
    this.activeMode = mode;
    for (const key of ['feed', 'remove', 'observe']) {
      this.chips[key].chip.classList.toggle('active', mode === key);
    }
    this.chips.place.chip.classList.toggle('warn', mode === 'placeArmed' || mode === 'place');
    this.chips.place.chip.classList.toggle('active', mode === 'placeArmed' || mode === 'place');
  }

  setDecorPalette(visible, selectedId) {
    for (const [key, entry] of Object.entries(this.chips)) {
      if (!key.startsWith('decor:')) continue;
      entry.chip.style.display = visible ? 'flex' : 'none';
      entry.chip.classList.toggle('active', visible && key === `decor:${selectedId}`);
    }
  }

  setFishCount(id, n) {
    const e = this.chips[`fish:${id}`];
    if (e) e.badge.textContent = String(n);
  }

  setStats(totalFish, fed) {
    this.statFish.innerHTML = `<b>${totalFish}</b> fish`;
    this.statFed.innerHTML = `<b>${fed}</b> fed`;
  }
}
