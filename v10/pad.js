// Controller am Handy über Bluetooth oder am Laptop über Kabel oder Bluetooth (PS4, Switch und andere, über die Gamepad-Schnittstelle des Browsers).
// Meldet dieselben Eingaben wie das Handy im Fernseher-Modus: ["s",x,y,rennt], ["b",dx,dy], ["k",Knopf,0/1],
// dazu ["z",0/1] für Zielen und ["p",was] für Menüs. Was gerade gilt, entscheidet das Spiel.
window.PAD = (() => {
  // Nummern nach der Anordnung "standard". A und B liegen je nach Gerät vertauscht, deshalb tun beide dasselbe.
  const KNOEPFE = { feuer: [7, 5], sprung: [0, 1], wurf: [2, 3, 4] }, ZIELEN = 6, RENNEN = 10;
  const MENUE = { ok: [0, 1], zurueck: [2, 3], start: [9], menue: [8], links1: [4], rechts1: [5] };
  const RICHTUNG = { hoch: 12, runter: 13, links: 14, rechts: 15 };
  const TOT = 0.16, BLICK = 0.72;
  const viele = new Map();  // Nummer des Controllers -> Leser
  let ziel = null, ziel_viele = null, aktiv = -1, mein = null, alt = 0, schild, schild_t;

  const zettel = text => {
    if (!schild) {
      schild = document.createElement('div');
      schild.style.cssText = 'position:fixed;left:50%;top:14%;transform:translateX(-50%);z-index:9;padding:8px 18px;border-radius:10px;background:#120c1ce6;color:#4dd0e1;font-weight:700;font-size:18px;pointer-events:none;white-space:nowrap';
      document.body.append(schild);
    }
    schild.textContent = text; schild.hidden = false;
    clearTimeout(schild_t); schild_t = setTimeout(() => { schild.hidden = true; }, 2600);
  };
  const pads = () => { try { return [...navigator.getGamepads()].filter(p => p && p.connected); } catch { return []; } };
  const an = (p, i) => !!p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.35);
  const hebel = (x = 0, y = 0) => { const l = Math.hypot(x, y), n = Math.min(1, (l - TOT) / 0.76); return l < TOT ? [0, 0] : [x / l * n, y / l * n]; };
  // Ohne "standard" liegt der rechte Stick der PS4 auf den Achsen 2 und 5, das Steuerkreuz auf Achse 9.
  const roh = p => p.mapping !== 'standard';
  const rechts = p => roh(p) && /054c|dualshock|wireless controller/i.test(p.id) && p.axes.length > 5 ? hebel(p.axes[2], p.axes[5]) : hebel(p.axes[2], p.axes[3]);
  const kreuz = p => {
    const aus = {};
    for (const [n, i] of Object.entries(RICHTUNG)) aus[n] = !roh(p) && an(p, i);
    const h = p.axes[9];
    if (roh(p) && h !== undefined && h <= 1.01) {
      const w = Math.round((h + 1) * 3.5);  // 0 oben, dann im Uhrzeigersinn
      aus.hoch = [7, 0, 1].includes(w); aus.rechts = [1, 2, 3].includes(w); aus.runter = [3, 4, 5].includes(w); aus.links = [5, 6, 7].includes(w);
    }
    return aus;
  };
  const benutzt = p => p.buttons.some((_, i) => i < 16 && !(roh(p) && i > 11) && an(p, i)) || Math.hypot(p.axes[0] || 0, p.axes[1] || 0) > 0.5;

  // Liest einen Controller und meldet Änderungen an ziel.
  const leser = ziel => {
    let war = {}, rennt = false, gesendet = '0,0,0', zeit = 0, wieder = 0, neu = true;
    // Der erste Druck meldet nur an, sonst startet er gleich die Runde.
    const flanke = (n, jetzt, tun) => { if (!!war[n] !== jetzt) { war[n] = jetzt; if (!neu) tun(jetzt); } };
    return {
      loslassen() {
        for (const n in war) if (war[n] && n[0] === 'k') ziel('k', n.slice(1), 0);
        if (war.zielen) ziel('z', 0);
        if (gesendet !== '0,0,0') ziel('s', 0, 0, 0);
        war = {}; rennt = false; gesendet = '0,0,0';
      },
      schritt(p, jetzt, dt) {
        for (const [n, l] of Object.entries(KNOEPFE)) flanke('k' + n, l.some(i => an(p, i)), w => ziel('k', n, +w));
        flanke('zielen', an(p, ZIELEN), w => ziel('z', +w));
        for (const [n, l] of Object.entries(MENUE)) flanke('m' + n, l.some(i => an(p, i)), w => { if (w) ziel('p', n); });

        const [x, y] = hebel(p.axes[0], p.axes[1]), weit = Math.hypot(x, y);
        flanke('rennen', an(p, RENNEN), w => { if (w) rennt = !rennt; });
        if (weit < 0.5) rennt = false;
        const s = [+x.toFixed(2) || 0, +y.toFixed(2) || 0, +rennt], t = s.join();
        if (t !== gesendet || (t !== '0,0,0' && jetzt - zeit > 250)) { ziel('s', ...s); gesendet = t; zeit = jetzt; }

        // Kleine Ausschläge drehen fein, große schnell.
        const [bx, by] = rechts(p), r = Math.hypot(bx, by);
        if (r) { const f = Math.pow(r, 0.7) * BLICK * dt; ziel('b', +(bx * f).toFixed(5), +(by * f * 0.85).toFixed(5)); }

        // Steuerkreuz oder linker Stick wählt in Menüs. Gedrückt halten wiederholt.
        const k = kreuz(p);
        let wohin = Object.keys(k).find(n => k[n]) || '';
        if (!wohin && weit > 0.6) wohin = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'rechts' : 'links') : y > 0 ? 'runter' : 'hoch';
        if (!wohin) war.wohin = '';
        else if (wohin !== war.wohin) { war.wohin = wohin; wieder = jetzt + 420; if (!neu) ziel('p', wohin); }
        else if (jetzt > wieder) { wieder = jetzt + 190; ziel('p', wohin); }
        neu = false;
      },
    };
  };

  // Am Handy zählt der Controller, der zuletzt benutzt wurde.
  const einer = (alle, jetzt, dt) => {
    const b = alle.find(benutzt);
    if (b && b.index !== aktiv) { mein?.loslassen(); aktiv = b.index; mein = leser(ziel); zettel('Controller verbunden'); ziel('p', 'da'); }
    const p = alle.find(x => x.index === aktiv);
    if (p) mein.schritt(p, jetzt, dt);
    else if (aktiv >= 0) { mein.loslassen(); mein = null; aktiv = -1; zettel('Controller getrennt'); }
  };
  // Am Laptop steuert jeder Controller einen eigenen Spieler.
  const mehrere = (alle, jetzt, dt) => {
    for (const p of alle) {
      if (!viele.has(p.index) && benutzt(p) && ziel_viele(p.index, 'p', 'da') !== false) viele.set(p.index, leser((...e) => ziel_viele(p.index, ...e)));
      viele.get(p.index)?.schritt(p, jetzt, dt);
    }
    for (const [i, l] of viele) if (!alle.some(p => p.index === i)) { l.loslassen(); viele.delete(i); ziel_viele(i, 'p', 'weg'); }
  };
  const lauf = jetzt => {
    requestAnimationFrame(lauf);
    const dt = Math.min(0.05, (jetzt - alt) / 1000); alt = jetzt;
    (ziel_viele ? mehrere : einer)(pads(), jetzt, dt);
  };

  // --- Knöpfe einer Webseite mit dem Controller wählen (Startkarte und Endbild am Handy im Fernseher-Modus) ---
  let wahl = { nr: -1, name: '', zahl: 0 };
  const name = b => b.textContent.split(':')[0];
  const finden = karte => {
    const l = [...karte.querySelectorAll('button')];
    let i = l.findIndex(b => name(b) === wahl.name);
    if (i < 0) i = l.length === wahl.zahl ? wahl.nr : l.findLastIndex ? l.findLastIndex(b => !b.classList.contains('zwei')) : l.length - 1;
    i = Math.max(0, Math.min(l.length - 1, i));
    wahl = { nr: i, name: l[i] ? name(l[i]) : '', zahl: l.length };
    return l;
  };
  const malen = karte => { finden(karte).forEach((b, i) => { b.style.outline = i === wahl.nr ? '4px solid #fff' : ''; }); };
  const menue = (karte, was) => {
    const l = finden(karte), b = l[wahl.nr];
    if (!b) return;
    if (was === 'ok' || was === 'start') return b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    const d = { hoch: [0, -1], runter: [0, 1], links: [-1, 0], rechts: [1, 0] }[was];
    if (d) {
      const m = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [x, y] = m(b);
      let best = 1e9;
      l.forEach((e, i) => {
        const [a, c] = m(e), vor = (a - x) * d[0] + (c - y) * d[1], quer = Math.abs((a - x) * d[1]) + Math.abs((c - y) * d[0]);
        const w = vor + quer * (d[1] ? 0.1 : 4);
        if (vor > 4 && w < best) { best = w; wahl = { nr: i, name: name(e), zahl: l.length }; }
      });
    }
    malen(karte);
  };

  // Solange das Handy selbst das Spiel zeigt, holt es sich die Eingaben über NETZ.eingaben() ab.
  const post = [];
  return {
    start(fn) { if (!ziel) requestAnimationFrame(lauf); ziel = fn; if (aktiv >= 0) ziel('p', 'da'); },
    // Für den Laptop: fn(Nummer des Controllers, ...Eingabe). Sagt sie beim ersten Druck false, ist kein Platz mehr.
    start_viele(fn) { if (!ziel_viele) requestAnimationFrame(lauf); ziel_viele = fn; },
    in_post: (...e) => { post.push(JSON.stringify(e)); if (post.length > 400) post.splice(0, 200); },
    holen: () => post.splice(0).join('\n'),
    da: () => aktiv >= 0, menue, malen,
  };
})();
