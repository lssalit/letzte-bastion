// Fernseher-Modus. Ein Laptop zeigt alle Spieler im geteilten Bild, die Handys sind nur Steuerung.
// Jedes Feld ist ein eigenes, unverändertes Spiel in einem Rahmen (?teil=1, 2, ...). Feld 1 ist der Wirt, die anderen sind Gäste.
// Untereinander reden sie hier auf der Seite, dafür bekommt jedes Feld ein eigenes NETZ. Mit den Handys redet die Seite über netz.js.
// Nachrichten zwischen Seite und Handy beginnen mit "f": hin der Stand eines Felds, zurück Eingaben als JSON-Liste.
window.FERN = (() => {
  const FARBEN = ['#00bfa5', '#ff8a1f', '#ab47ff', '#7cb342', '#ff5fa8', '#ffd54f'];
  const STUFEN = ['Leicht', 'Normal', 'Schwer', 'Albtraum'];
  const el = (art, eig = {}, ...kinder) => {
    const e = document.createElement(art);
    for (const [k, w] of Object.entries(eig)) k === 'style' ? e.style.cssText = w : k === 'tipp' ? e.addEventListener('pointerdown', x => { x.preventDefault(); if (!e.disabled) w(x); }) : e[k] = w;
    e.append(...kinder.filter(k => k !== null && k !== undefined));
    return e;
  };
  const stil = text => document.head.append(el('style', { textContent: text }));

  // --- Ein Feld im geteilten Bild ---
  const teil = parent !== window && parent.FERN ? +new URLSearchParams(location.search).get('teil') : 0;
  if (teil) {
    const p = parent.FERN;
    window.NETZ = {
      lager: p.lager, zufall: NETZ.zufall, ich: teil, code: p.code(), fern: () => teil, einstellen: () => p.einstellen(teil), leute: () => p.leute(), steht: () => true,
      senden: (ziel, text) => p.senden(teil, ziel, text), holen: () => p.holen(teil), eingaben: () => p.eingaben(teil), handy: text => p.melden(teil, text),
      lies: k => p.lies(teil, k), schreib: (k, w) => p.schreib(teil, k, w), merken: t => p.merken(t), gemerkt: () => p.gemerkt(), raender: () => '0,0,0,0',
    };
    return { teil, vorrat: p.vorrat };
  }

  // --- Die Seite am Fernseher ---
  // Nummer im Spiel -> { gast, pad, name, da, post, zustand, ein, rahmen, kasten, stand }. gast ist die Nummer des Handys in der Leitung, pad die des Controllers am Laptop.
  const felder = new Map();
  // Diese Wünsche betreffen alle und gehen immer an den Wirt.
  const FUER_ALLE = ['stufe', 'endlos', 'klassen', 'karte', 'start', 'weiter', 'nochmal', 'neu', 'lobby', 'boss'];
  let gitter, tafel, ecke, endtafel, wahl_bild = '', ende_bild = '', malen, status = '';
  const je_feld = (nr, k) => ['klasse', 'autofeuer'].includes(k) ? 'tv.' + k + '.' + nr : k;
  const wirt = () => felder.get(1)?.stand;

  const aufteilen = () => {
    const n = felder.size, spalten = n < 3 ? 1 : n < 5 ? 2 : 3;
    gitter.style.gridTemplateColumns = `repeat(${spalten},minmax(0,1fr))`;
    gitter.style.gridTemplateRows = `repeat(${Math.max(1, Math.ceil(n / spalten))},minmax(0,1fr))`;
    for (const f of felder.values()) f.kasten.classList.toggle('weg', !f.da);
  };
  const tafel_zeigen = () => {
    const s = wirt();
    tafel.hidden = !!s && s.l !== 'VORSTELLUNG';
    ecke.textContent = 'Mitspielen: Code ' + NETZ.code;
    ecke.hidden = !tafel.hidden || s.l !== 'BAUEN';
    tafel.querySelector('ul').replaceChildren(...[...felder].filter(([, f]) => f.da).map(([nr, f]) => el('li', {}, el('i', { style: 'background:' + FARBEN[nr - 1] }), f.name,
      el('small', { textContent: !f.stand ? 'lädt …' : f.stand.kl ? f.stand.kn : 'bereit' }))));
    tafel.querySelector('#tvsatz').textContent = status || (!felder.size ? 'Scannt den Code mit dem Handy. Mit Controller am Laptop: einfach eine Taste drücken.'
      : s ? `Stärke ${STUFEN[s.st]}, ${modus(s)}${s.kl ? ', mit Klassen' : ''}. ${s.kl ? 'Klasse mit L1 und R1 wechseln. ' : ''}Starten könnt ihr am Handy oder hier.` : 'Das Spiel lädt …');
    // Dieselben Knöpfe wie am Handy, für Maus und Controller
    const lob = s?.l === 'VORSTELLUNG' ? JSON.stringify([s.st, s.en, s.ub, s.uw, s.kl, s.ka, s.gem, auto()]) : '';
    if (lob !== wahl_bild) { wahl_bild = lob; const w = tafel.querySelector('#tvwahl'); w.replaceChildren(...(lob ? [el('div', { className: s.ub ? 'reihe4 fuenf' : 'reihe4' }, ...drei(s), ...vor(s)), ...(auto() === null ? [] : [autoknopf(), stickknopf()]), ...los(s)] : [])); if (lob && mit_pad()) PAD.malen(w); }
    const e = s?.l === 'ERGEBNIS' ? JSON.stringify([s.gut, s.w, s.ub]) : '';
    if (e !== ende_bild) { ende_bild = e; endtafel.hidden = !e; endtafel.replaceChildren(...(e ? endknoepfe(s) : [])); if (e && mit_pad()) PAD.malen(endtafel); }
  };
  // Autoschießen gilt hier für alle Controller am Laptop, im Spiel stellt es jeder mit Select oder Minus für sich um.
  const mit_controller = () => [...felder.values()].filter(f => f.da && f.pad >= 0 && f.stand);
  const auto = () => { const l = mit_controller(); return l.length ? l.every(f => f.stand.af) : null; };
  const autoknopf = () => knopf('Autoschießen: ' + (auto() ? 'an' : 'aus'), () => { const w = +!auto(); for (const f of mit_controller()) f.ein.push(JSON.stringify(['t', 'auto', w])); }, 'zwei breit');
  const stickknopf = () => knopf('Controller einstellen', () => PAD.einstellen(letzter), 'zwei breit');
  let letzter = 0;
  const mit_pad = () => [...felder.values()].some(f => f.da && f.pad >= 0);
  // Ein neues Feld, oder eins, dessen Spieler gegangen ist
  const feld_geben = () => {
    for (const [nr, f] of felder) if (!f.da) { f.gast = 0; f.pad = -1; return [nr, f]; }
    const nr = felder.size + 1;
    if (nr > FARBEN.length) return null;
    // Der Reihe nach: Ohne Feld 1 gibt es keinen Wirt.
    const rahmen = el('iframe', { src: location.pathname + '?teil=' + nr, allow: 'autoplay; fullscreen; gamepad' });
    const f = { gast: 0, pad: -1, post: [], zustand: new Map(), ein: [], rahmen, stand: null, kasten: el('div', { className: 'feld' }, rahmen, el('b', {})) };
    f.kasten.style.setProperty('--f', FARBEN[nr - 1]);
    felder.set(nr, f); gitter.append(f.kasten);
    return [nr, f];
  };
  const loslassen = f => f.ein.push('["s",0,0,0]', '["z",0]', '["k","sprung",0]', '["k","feuer",0]');
  const pad_eingabe = (i, ...e) => {
    letzter = i;
    let f = [...felder.values()].find(x => x.pad === i);
    if (e[1] === 'weg' && e[0] === 'p') {
      if (f) { loslassen(f); f.da = false; f.kasten.lastChild.textContent = 'Controller von ' + f.name + ' ist weg'; aufteilen(); tafel_zeigen(); }
      return;
    }
    if (e[0] === 'p' && e[1] === 'da') {
      if (!f) {
        const neu = feld_geben();
        if (!neu) return false;
        f = neu[1]; f.pad = i; f.name = 'Spieler ' + neu[0];
      }
      f.da = true; f.ein.push('["p","da"]'); wahl_bild = ende_bild = '-'; aufteilen(); tafel_zeigen();
      return;
    }
    if (!f) return;
    const l = f.stand?.l;
    if (e[0] === 'p' && (l === 'VORSTELLUNG' || l === 'ERGEBNIS')) {
      if (l === 'VORSTELLUNG' && f.stand.kl && /1$/.test(e[1])) f.ein.push(JSON.stringify(['t', 'klasse', (f.stand.ki + (e[1] === 'rechts1' ? 1 : 3)) % 4]));
      else PAD.menue(l === 'ERGEBNIS' ? endtafel : tafel.querySelector('#tvwahl'), e[1]);
      return;
    }
    f.ein.push(JSON.stringify(e));
    if (f.ein.length > 400) f.ein.splice(0, 200);
  };
  const leute_neu = liste => {
    for (const l of liste) {
      if (l.id < 2) continue;
      let f = [...felder.values()].find(x => x.gast === l.id);
      if (!f) {
        if (!l.da) continue;
        const neu = feld_geben();
        if (!neu) continue;
        f = neu[1]; f.gast = l.id;
      }
      if (f.da && !l.da) loslassen(f);
      f.name = l.name; f.da = l.da;
      f.kasten.lastChild.textContent = l.name + ' ist gerade weg';
      if (l.da && f.text) NETZ.senden(l.id, 'f' + f.text);
    }
    aufteilen(); tafel_zeigen();
  };
  const starten = (code, qr) => {
    malen = qr;
    stil(`#fern{position:fixed;inset:0;background:#120c1c;z-index:5}#fern .gitter{position:absolute;inset:0;display:grid;gap:4px}
#fern .feld{position:relative;overflow:hidden;border-bottom:4px solid var(--f)}#fern iframe{width:100%;height:100%;border:0;display:block}
#fern .feld>b{display:none;position:absolute;inset:0;background:#120c1ccc;place-items:center;font-size:2.4vw}#fern .feld.weg>b{display:grid}
#tafel{position:absolute;inset:0;display:grid;grid-template-columns:auto minmax(0,1fr);gap:5vw;align-items:center;padding:6vh 7vw;background:linear-gradient(90deg,#120c1c 0 45%,#120c1cc0),#120c1c}
#tafel canvas{height:min(56vh,36vw);width:min(56vh,36vw);border-radius:14px;background:#fff}#tafel h1{font-size:5vw}#tafel .code{font-size:7vw;line-height:1.1;letter-spacing:.08em;font-weight:700;color:#ffd54f}
#tvwahl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.7vw}#tvwahl .breit,#tvwahl .reihe4,#tvwahl .reihe3{grid-column:1/-1}#tvwahl .reihe3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.7vw}#tvwahl .reihe4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.7vw}#tvwahl .reihe4.fuenf{grid-template-columns:repeat(5,minmax(0,1fr))}#tvwahl .fuenf button{font-size:.95vw}#tvwahl .reihe4 button{font-size:1.15vw}#fern button{font-size:1.6vw;height:3.6vw;padding:0 .6vw;margin:0}
#endtafel{position:absolute;right:5vw;top:50%;transform:translateY(-50%);width:32vw;display:grid;gap:1vw;padding:1.6vw;border-radius:14px;background:#120c1ce6}#endtafel[hidden]{display:none}
#tafel p{font-size:1.9vw;margin:0 0 1vh}#tafel ul{list-style:none;margin:2vh 0;padding:0;font-size:2.3vw;font-weight:700}#tafel li{display:flex;gap:1vw;align-items:center;margin:0 0 .6vh;font-size:2.3vw}
#tafel i{width:1.8vw;height:1.8vw;border-radius:4px}#tafel small{font-weight:500;color:#b9adc4;font-size:1.7vw}
#ecke{position:absolute;left:72%;top:8px;transform:translateX(-50%);padding:4px 14px;border-radius:8px;background:#120c1cd0;color:#ffd54f;font-weight:700;font-size:1.4vw}`);
    gitter = el('div', { className: 'gitter' });
    const c = el('canvas', { width: 1, height: 1 });
    tafel = el('div', { id: 'tafel' }, c, el('div', {}, el('h1', { textContent: 'Letzte Bastion' }), el('div', { className: 'code', textContent: code }),
      el('p', { textContent: location.host + location.pathname.replace(/\/$/, '') }), el('ul'), el('p', { id: 'tvsatz' }), el('div', { id: 'tvwahl' })));
    endtafel = el('div', { id: 'endtafel', hidden: true });
    ecke = el('div', { id: 'ecke', hidden: true });
    document.body.append(el('div', { id: 'fern' }, gitter, tafel, ecke, endtafel));
    // Die Knöpfe hier gehen gleich an den Wirt statt über die Leitung.
    sag = (...e) => felder.get(1)?.ein.push(JSON.stringify(e));
    PAD.start_viele(pad_eingabe);
    NETZ.tv = true;
    NETZ.hoerer = (von, text) => {
      const f = [...felder.values()].find(x => x.gast === von);
      if (!f || text[0] !== 'f') return;
      let e; try { e = JSON.parse(text.slice(1)); } catch { return; }
      const ziel = FUER_ALLE.includes(e[1]) && e[0] === 't' ? felder.get(1) : f;
      ziel.ein.push(JSON.stringify(e));
      if (ziel.ein.length > 400) ziel.ein.splice(0, 200);
    };
    NETZ.start('wirt', code, 'Fernseher', (was, wert) => {
      if (was === 'offen') { malen(c, location.origin + location.pathname + '#' + code); status = ''; tafel_zeigen(); }
      if (was === 'sucht' || was === 'fehler') { status = wert; tafel_zeigen(); }
      if (was === 'leute') leute_neu(wert);
    });
    tafel_zeigen();
  };

  // --- Das Handy als Steuerung ---
  let stand = null, pult, zuletzt = '';
  let sag = (...e) => NETZ.senden(0, 'f' + JSON.stringify(e));
  const knopf = (text, tun, art = '') => el('button', { textContent: text, className: art, tipp: tun });
  const tipp = (...e) => () => { sag('t', ...e); navigator.vibrate?.(8); };

  const klassenwahl = s => s.kl ? [el('div', { className: 'reihe4' }, ...s.kls.map((k, i) => knopf(k[0], tipp('klasse', i), i === s.ki ? '' : 'zwei'))), el('p', { textContent: s.kls[s.ki][1] })] : [];
  const modus = s => s.ub ? 'Boss üben' : s.en ? 'Endlos' : 'Fünf Wellen';
  const bosse = s => s.ub ? [el('div', { className: 'reihe4 fuenf' }, ...[...(s.ka === 1 ? ['Rexkönigin', 'Bergspinne', 'Riesenflugechse', 'Tunnelpython', 'Triceratops', 'Tarnklaue'] : ['Königin', 'Bergspinne', 'Drachenlibelle', 'Tunnelwurm', 'Rammkäfer', 'Tarnmantis']), 'Sebi', 'Bugzilla', 'Zwei Bosse', ...(s.ka === 1 ? ['Langhals'] : [])].map((n, i) => knopf(n, tipp('boss', i + 1), i + 1 === s.ub ? '' : 'zwei')))] : [];
  const vor = s => s.ub ? [knopf('Vor Welle ' + s.uw, tipp('boss', 0), 'zwei')] : [];
  const drei = s => [knopf('Stärke: ' + STUFEN[s.st], tipp('stufe'), 'zwei'), knopf(modus(s), tipp('endlos'), 'zwei'), knopf('Klassen: ' + (s.kl ? 'an' : 'aus'), tipp('klassen'), 'zwei'), knopf('Karte: ' + ['Schlucht', 'Dschungel', 'Wüste'][s.ka], tipp('karte'), 'zwei')];
  const los = s => [...bosse(s), ...(s.gem && !s.ub ? [knopf('Weiter bei Welle ' + s.gem, tipp('weiter'), 'breit')] : []), knopf('Los geht’s', tipp('start'), 'breit')];
  const endknoepfe = s => [...(s.gut && !s.ub ? [] : [knopf('Welle ' + s.w + ' noch einmal', tipp('nochmal'))]), ...(s.ub ? [] : [knopf('Ganz von vorn', tipp('neu'), s.gut ? '' : 'zwei')]), knopf('Zurück ins Hauptmenü', tipp('lobby'), 'zwei')];
  const lobby = s => el('div', { className: 'karte' }, el('h1', { textContent: 'Dein Handy steuert' }), s.ub ? null : el('p', { textContent: 'Das Bild ist am Fernseher.' }), ...klassenwahl(s),
    el('div', { className: s.ub ? 'reihe4 fuenf' : 'reihe4' }, ...drei(s), ...vor(s)), ...los(s), knopf('Knöpfe anordnen, Claw', anordnen, 'zwei'));
  const ende = s => el('div', { className: 'karte' }, el('h1', { textContent: s.gut ? 'Die Bastion steht!' : 'Der Turm ist gefallen' }), ...endknoepfe(s));
  const halt = () => el('div', { className: 'karte' }, el('h1', { textContent: 'Pause' }), el('p', { textContent: 'Das Spiel steht für alle still.' }), knopf('Weiterspielen', tipp('halt', 0)), knopf('Alle zurück ins Hauptmenü', tipp('lobby'), 'zwei'), knopf('Knöpfe anordnen, Claw', anordnen, 'zwei'));
  // Ausschnitt der Karte am Handy: Größe und Mitte, von -1 bis 1
  const karte_lupe = { mal: 1, x: 0, y: 0 };
  const bau = s => {
    const boden = el('i'), turm = el('span', { className: 'turm' });
    const karte = el('div', { className: 'plan' }, boden, turm);
    const plaetze = s.pl.map((p, i) => {
      const e = el('span', { className: 'platz' + (p[2] ? ' falle' : '') + (p[3] ? ' voll' : '') + (i === s.gw ? ' an' : ''), textContent: p[3] ? p[3] + (p[4] + 1) : '+' });
      karte.append(e);
      return e;
    });
    const L = karte_lupe;
    const legen = () => {
      L.mal = Math.min(4, Math.max(1, L.mal));
      const r = 1 - 1 / L.mal, w = Math.hypot(L.x, L.y);
      if (w > r) { L.x *= r / w; L.y *= r / w; }
      const ort = (e, x, y) => { e.style.left = 50 + (x - L.x) * L.mal * 50 + '%'; e.style.top = 50 + (y - L.y) * L.mal * 50 + '%'; };
      ort(boden, 0, 0); ort(turm, 0, 0);
      boden.style.width = boden.style.height = 100 * L.mal + '%';
      turm.style.width = turm.style.height = 13 * L.mal + '%';
      s.pl.forEach((p, i) => ort(plaetze[i], p[0], p[1]));
    };
    legen();
    // Ein Finger wählt oder schiebt, zwei vergrößern. Beim Tippen zählt der nächste Platz, dann muss man nicht genau treffen.
    const finger = new Map();
    let tippt = false, ab = null;
    const stelle = e => { const r = karte.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1]; };
    const um = (mal, p) => { const alt = L.mal; L.mal = Math.min(4, Math.max(1, alt * mal)); L.x += p[0] / alt - p[0] / L.mal; L.y += p[1] / alt - p[1] / L.mal; };
    karte.addEventListener('pointerdown', e => { e.preventDefault(); karte.setPointerCapture(e.pointerId); ab = stelle(e); finger.set(e.pointerId, ab); tippt = finger.size === 1; });
    karte.addEventListener('pointermove', e => {
      if (!finger.has(e.pointerId)) return;
      const p = stelle(e), alt = finger.get(e.pointerId);
      if (finger.size === 1) {
        if (tippt && Math.hypot(p[0] - ab[0], p[1] - ab[1]) < 0.08) return;
        tippt = false; L.x -= (p[0] - alt[0]) / L.mal; L.y -= (p[1] - alt[1]) / L.mal;
      } else {
        const q = [...finger].find(f => f[0] !== e.pointerId)[1];
        L.x -= (p[0] - alt[0]) / 2 / L.mal; L.y -= (p[1] - alt[1]) / 2 / L.mal;
        um(Math.hypot(p[0] - q[0], p[1] - q[1]) / Math.max(0.05, Math.hypot(alt[0] - q[0], alt[1] - q[1])), [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]);
      }
      finger.set(e.pointerId, p); legen();
    });
    const weg = e => {
      if (!finger.delete(e.pointerId) || !tippt || e.type !== 'pointerup') { tippt = false; return; }
      tippt = false;
      const x = ab[0] / L.mal + L.x, y = ab[1] / L.mal + L.y;
      let best = -1, weit = 0.3 / L.mal;
      s.pl.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < weit) { weit = d; best = i; } });
      if (best >= 0) tipp('platz', best)(); else if (Math.hypot(x, y) < 0.16) tipp('platz', 98)();
    };
    karte.addEventListener('pointerup', weg); karte.addEventListener('pointercancel', weg);
    const lupe = el('div', { className: 'lupe' }, knopf('+', () => { um(1.6, [0, 0]); legen(); }, 'zwei'), knopf('-', () => { um(1 / 1.6, [0, 0]); legen(); }, 'zwei'));
    return el('div', { className: 'bau' }, el('div', { className: 'planrand' }, karte, lupe), el('div', { className: 'rechts' },
      el('div', { className: 'kopf' }, el('b', { textContent: s.titel }), el('b', { className: 'geld', textContent: '◆ ' + s.g })),
      ...(s.gw < 0 ? [el('p', { textContent: 'Tippe links einen Bauplatz an. Eckig sind Fallen auf dem Weg, rund sind Geschütze.' }), knopf('Waffen für alle verbessern, ab ◆ ' + s.wp, tipp('platz', 99), 'zwei'), knopf('Turm verbessern, ab ◆ ' + s.tp, tipp('platz', 98), 'zwei'), ...klassenwahl(s)]
        : s.an.map((a, i) => { const k = knopf('', tipp('angebot', i), 'zwei angebot'); k.classList.toggle('teuer', !a[2]); k.append(el('span', {}, el('b', { textContent: a[0] }), a[3] ? el('small', { textContent: a[3] }) : null), el('b', { className: 'geld', textContent: a[1] ? (a[4] ? '+' : '◆ ') + a[1] : '' })); return k; })),
      s.gw >= 97 ? el('div', { className: 'reihe', style: 'margin-top:auto' }, knopf('Zurück', tipp('platz', s.gw), 'zwei'), knopf(s.los, tipp('los'), 'gelb')) : knopf(s.los, tipp('los'), 'gelb')));
  };

  // Gleiche Anordnung und gleiche Regeln wie steuerung.gd
  // [Abstand von der Seite, Abstand von unten, Radius, Zeichen, von links]
  const KNOEPFE = { feuer: [152, 142, 60, '✛'], feuer2: [330, 440, 52, '✛', 1], sprung: [54, 82, 40, '⌃'], wurf: [268, 68, 36, '●'], granate: [256, 184, 36, '✹'], pause: [54, 514, 30, 'II'], stick: [130, 120, 66, '', 1] };
  const CLAW = { sprung: [180, 435, 1.15, 0], wurf: [300, 445, 1.1, 0], granate: [415, 445, 1.1, 0] };
  // Eigene Anordnung auf diesem Handy: Name: [seitlich, unten, Größe, von links]
  let lage = { claw: false, plaetze: {} };
  try { const g = JSON.parse(NETZ.lager.lies('knoepfe') || 'null'); if (g && g.plaetze) lage = g; } catch { /* Standard */ }
  const platz = n => { const k = KNOEPFE[n], p = lage.plaetze[n]; return p ? [p[0], p[1], k[2] * p[2], p[3]] : [k[0], k[1], k[2], k[4]]; };
  const einheit = (w, h) => Math.min(w, h) / 560 * (w < h ? 0.9 : 1);
  const mitte_von = (n, w, h, u) => { const p = platz(n), g = p[2] * u, x = p[3] ? p[0] * u : w - p[0] * u; return [Math.min(w - g, Math.max(g, x)), n === 'pause' && !lage.plaetze.pause ? 46 * u : Math.min(h - g, Math.max(g, h - p[1] * u)), g]; };
  const legen = (e, o) => { e.style.left = o[0] - o[2] + 'px'; e.style.top = o[1] - o[2] + 'px'; e.style.width = e.style.height = 2 * o[2] + 'px'; e.style.fontSize = o[2] + 'px'; e.style.lineHeight = 2 * o[2] - 4 + 'px'; };

  /** Knöpfe mit dem Finger verschieben, ein zweiter Finger ändert die Größe. */
  const anordnen = () => {
    if (document.getElementById('anordnen')) return;
    let w = 1, h = 1, u = 1, links = 0, oben = 0, wahl = 'feuer', griff = null;
    const finger = new Map(), kreise = {}, feld = el('div', { className: 'kampf' });
    const malen = () => {
      const r = feld.getBoundingClientRect(); w = r.width; h = r.height; links = r.left; oben = r.top; u = einheit(w, h);
      for (const n in kreise) { kreise[n].hidden = n === 'feuer2' && !lage.claw; legen(kreise[n], mitte_von(n, w, h, u)); kreise[n].classList.toggle('wahl', n === wahl); }
    };
    const groesse = mal => { const p = platz(wahl); lage.plaetze[wahl] = [p[0], p[1], Math.min(2.5, Math.max(0.5, p[2] / KNOEPFE[wahl][2] * mal)), p[3] ? 1 : 0]; malen(); };
    const setzen = (x, y) => {
      const g = platz(wahl)[2]; x = Math.min(w - g * u, Math.max(g * u, x)); y = Math.min(h - g * u, Math.max(g * u, y));
      const l = x < w / 2 ? 1 : 0;
      lage.plaetze[wahl] = [Math.round((l ? x : w - x) / u), Math.round((h - y) / u), g / KNOEPFE[wahl][2], l]; malen();
    };
    const abstand = () => { const [a, b] = [...finger.values()]; return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; };
    for (const n in KNOEPFE) feld.append(kreise[n] = el('div', { className: 'kreis ' + n, textContent: n === 'stick' ? '✥' : KNOEPFE[n][3] }));
    const vorlage = claw => () => { lage = { claw, plaetze: claw ? JSON.parse(JSON.stringify(CLAW)) : {} }; wahl = 'feuer'; malen(); };
    const zu = () => { NETZ.lager.schreib('knoepfe', JSON.stringify(lage)); removeEventListener('resize', malen); decke.remove(); };
    const kasten = el('div', { className: 'kasten' }, el('p', { textContent: 'Ziehen verschiebt. Ein zweiter Finger macht größer oder kleiner.' }),
      el('div', { className: 'reihe2' }, knopf('Zwei Daumen', vorlage(false), 'zwei'), knopf('Claw', vorlage(true), 'zwei')),
      el('div', { className: 'reihe3' }, knopf('Kleiner', () => groesse(1 / 1.1), 'zwei'), knopf('Größer', () => groesse(1.1), 'zwei'), knopf('Fertig', zu)));
    const decke = el('div', { id: 'anordnen' }, feld, kasten);
    const wo = t => [t.clientX - links, t.clientY - oben];
    decke.addEventListener('touchstart', e => {
      if (kasten.contains(e.target)) return;
      e.preventDefault();
      for (const t of e.changedTouches) {
        const p = wo(t);
        if (!finger.size) {
          let weit = 1; griff = null;
          for (const n in kreise) { if (kreise[n].hidden) continue; const o = mitte_von(n, w, h, u), d = Math.hypot(p[0] - o[0], p[1] - o[1]) / (o[2] + 6 * u); if (d < weit) { weit = d; wahl = n; griff = [o[0] - p[0], o[1] - p[1]]; } }
        }
        if (griff) finger.set(t.identifier, p);
      }
      malen();
    }, { passive: false });
    decke.addEventListener('touchmove', e => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (!finger.has(t.identifier)) continue;
        const alt = abstand(), p = wo(t);
        finger.set(t.identifier, p);
        if (finger.size > 1) {
          groesse(abstand() / Math.max(1, alt));
          const o = mitte_von(wahl, w, h, u), a = [...finger.values()][0]; griff = [o[0] - a[0], o[1] - a[1]];
        } else setzen(p[0] + griff[0], p[1] + griff[1]);
      }
    }, { passive: false });
    const los = e => { for (const t of e.changedTouches) finger.delete(t.identifier); };
    decke.addEventListener('touchend', los); decke.addEventListener('touchcancel', los);
    pult.after(decke); addEventListener('resize', malen); malen();
  };
  let feld = null;
  const kampf = () => {
    const wurzel = el('div', { className: 'kampf' }, el('div', { className: 'stick' }, el('i')), el('div', { className: 'leben' }, el('i')), el('p', { className: 'info' }));
    const kreise = {};
    const DA = Object.keys(KNOEPFE).filter(n => n !== 'stick' && (n !== 'feuer2' || lage.claw) && (n !== 'granate' || stand?.kl));
    for (const n of DA) wurzel.append(kreise[n] = el('div', { className: 'kreis ' + n, textContent: KNOEPFE[n][3] }));
    const finger = new Map();
    let u = 1, w = 1, h = 1, links = 0, oben = 0, stick = null, s = [0, 0, 0], gesendet = '', zeit = 0, bx = 0, by = 0, lebt = true;
    const ort = n => mitte_von(n, w, h, u);
    const mass = () => {
      const r = wurzel.getBoundingClientRect();
      w = r.width; h = r.height; links = r.left; oben = r.top; u = einheit(w, h);
      for (const n in kreise) legen(kreise[n], ort(n));
      stick_malen();
    };
    const stick_malen = () => {
      const o = ort('stick'), r = o[2], m = stick ? stick.mitte : o, e = wurzel.firstChild;
      e.style.cssText = `left:${m[0] - r}px;top:${m[1] - r}px;width:${2 * r}px;height:${2 * r}px`;
      const d = stick ? [stick.ort[0] - m[0], stick.ort[1] - m[1]] : [0, 0], l = Math.max(1, Math.hypot(...d) / r);
      e.firstChild.style.transform = `translate(${d[0] / l}px,${d[1] / l}px)`;
      e.classList.toggle('rennt', !!s[2]);
    };
    const ziehen = p => {
      const r = ort('stick')[2];
      stick.ort = p;
      const hoch = [stick.start[0] - p[0], stick.start[1] - p[1]];
      stick.rastet = hoch[1] > r * 2.5 && Math.abs(hoch[0]) < r * 1.3;
      let d = [p[0] - stick.mitte[0], p[1] - stick.mitte[1]], l = Math.hypot(...d);
      const frei = r * (d[1] < 0 && Math.abs(d[0]) < -d[1] ? 1.45 : 1.1);
      if (l > frei) { stick.mitte = [p[0] - d[0] / l * frei, p[1] - d[1] / l * frei]; d = [d[0] / l * frei, d[1] / l * frei]; l = frei; }
      const t = Math.min(1, Math.max(0, (l / r - 0.12) / 0.53)), vorn = l ? -d[1] / l : 0;
      const rennt = stick.rastet || (s[2] ? l / r >= 1.05 && vorn > 0.5 : l / r >= 1.25 && vorn > 0.7);
      s = l ? [+(d[0] / l * t).toFixed(3), +(d[1] / l * t).toFixed(3), +rennt] : [0, 0, 0];
    };
    const drueck = (n, an) => { if (n === 'pause') { if (an) sag('t', 'halt', 1); return; } sag('k', n === 'feuer2' ? 'feuer' : n, +(an || n.startsWith('feuer') && [...finger.values()].some(f => f.n && f.n.startsWith('feuer')))); kreise[n].classList.toggle('an', an); };
    const wo = t => [t.clientX - links, t.clientY - oben];
    wurzel.addEventListener('touchstart', e => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        const p = wo(t), n = DA.find(k => { const o = ort(k); return Math.hypot(p[0] - o[0], p[1] - o[1]) < o[2] + 8 * u; }), s0 = ort('stick');
        const links = Math.hypot(p[0] - s0[0], p[1] - s0[1]) < s0[2] * 1.7 || p[0] < w * 0.42 && (!lage.claw || p[1] > h * 0.35);
        if (!n && links && !stick) { stick = { id: t.identifier, start: p, mitte: p, ort: p, rastet: false }; s = [0, 0, 0]; stick_malen(); continue; }
        finger.set(t.identifier, { p, n, neu: true });
        if (n) { drueck(n, true); navigator.vibrate?.(8); }
      }
    }, { passive: false });
    wurzel.addEventListener('touchmove', e => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        const p = wo(t);
        if (stick && t.identifier === stick.id) { ziehen(p); stick_malen(); continue; }
        const f = finger.get(t.identifier);
        if (!f) continue;
        if (f.neu) f.neu = false; else { bx += p[0] - f.p[0]; by += p[1] - f.p[1]; }
        f.p = p;
      }
    }, { passive: false });
    const weg = e => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (stick && t.identifier === stick.id) { s = stick.rastet ? [0, -1, 1] : [0, 0, 0]; stick = null; stick_malen(); continue; }
        const f = finger.get(t.identifier);
        finger.delete(t.identifier);
        if (f?.n) drueck(f.n, false);
      }
    };
    wurzel.addEventListener('touchend', weg, { passive: false });
    wurzel.addEventListener('touchcancel', weg, { passive: false });
    const lauf = jetzt => {
      if (!lebt) return;
      const lang = Math.max(w, h);
      if (bx || by) { sag('b', +(bx / lang).toFixed(5), +(by / lang).toFixed(5)); bx = by = 0; }
      const t = s.join();
      // Auch ohne Änderung ab und zu, falls der Fernseher zwischendurch losgelassen hat
      if (t !== gesendet || jetzt - zeit > 250) { if (t !== gesendet || t !== '0,0,0') sag('s', ...s); gesendet = t; zeit = jetzt; }
      requestAnimationFrame(lauf);
    };
    requestAnimationFrame(lauf);
    addEventListener('resize', mass);
    return { wurzel, mass, zu() { lebt = false; removeEventListener('resize', mass); if (gesendet !== '0,0,0') sag('s', 0, 0, 0); },
      zeigen(z) {
        wurzel.querySelector('.leben i').style.width = z.h * 100 + '%';
        wurzel.querySelector('.info').textContent = z.weg > 0 ? (z.hi > 0 ? 'Du wirst wiederbelebt: ' + Math.round(z.hi * 100) + ' %' : 'Umgehauen, zurück in ' + z.weg) : z.kl ? z.kn : '';
        kreise.wurf.style.setProperty('--v', z.b); kreise.granate?.style.setProperty('--v', z.gr); kreise.sprung.style.setProperty('--v', z.t);
      } };
  };
  const empfangen = (von, text) => {
    if (text[0] !== 'f') return;
    if (text === 'fe') return PAD.einstellen();
    const neu = JSON.parse(text.slice(1));
    if (stand && neu.h < stand.h - 0.02 && neu.l === 'KAMPF') navigator.vibrate?.(neu.weg ? 200 : 30);
    stand = neu;
    const im_kampf = ['KAMPF', 'GESCHAFFT', 'SCHLUSS'].includes(stand.l);
    if (im_kampf && !stand.hl) {
      if (!feld) { feld = kampf(); pult.replaceChildren(feld.wurzel); feld.mass(); }
      feld.zeigen(stand); zuletzt = ''; return;
    }
    if (feld) { feld.zu(); feld = null; }
    // Nur neu aufbauen, wenn sich etwas Sichtbares ändert
    const bild = JSON.stringify({ ...stand, b: 0, t: 0, h: 0, z: 0, weg: 0 });
    if (bild === zuletzt) return;
    zuletzt = bild;
    pult.replaceChildren(stand.l === 'BAUEN' ? bau(stand) : stand.l === 'ERGEBNIS' ? ende(stand) : im_kampf ? halt() : lobby(stand));
    if (PAD.da() && stand.l !== 'BAUEN') PAD.malen(pult);
  };
  const handy = () => {
    if (pult) return;
    stil(`#pult{position:fixed;inset:0;z-index:5;background:#120c1c;color:#f4eef2;overflow:auto;padding:max(10px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:manipulation}
#pult .karte{max-width:640px;min-height:100%;margin:0 auto;display:flex;flex-direction:column;justify-content:center;gap:9px}#pult p{margin:0}#pult button{height:48px;font-size:18px;padding:0 8px;flex:none}
#pult .reihe3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}#pult .reihe4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}#pult .fuenf{grid-template-columns:repeat(5,minmax(0,1fr))}#pult .reihe4.fuenf button{font-size:clamp(10px,2.1vw,16px)}#pult .reihe4 button{font-size:clamp(12px,2.6vw,17px);padding:0 2px}
#pult .bau{height:100%;display:grid;grid-template-columns:auto minmax(0,1fr);gap:14px}#pult .planrand{position:relative;height:100%;aspect-ratio:1}#pult .plan{position:absolute;inset:0;overflow:hidden;border-radius:14px;background:#120c1c;touch-action:none}#pult .plan i{position:absolute;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(#3f8f4c 0 62%,#b4502c 64% 70%)}#pult .lupe{position:absolute;right:4px;top:4px;display:grid;gap:6px}#pult .lupe button{width:44px;height:44px;padding:0;margin:0;font-size:24px}
#pult .plan span{position:absolute;transform:translate(-50%,-50%)}#pult .turm{left:50%;top:50%;width:13%;height:13%;border-radius:4px;background:#d9dee8}
#pult .platz{width:34px;height:34px;border-radius:50%;border:2px solid #4dd0e1;background:#120c1cc0;font-weight:700;font-size:15px;display:grid;place-items:center}#pult .falle{border-radius:7px;border-color:#ffd54f}#pult .voll{background:#f4eef2;color:#120c1c}#pult .an{outline:4px solid #fff;z-index:1}
#pult .rechts{display:flex;flex-direction:column;gap:8px;overflow:auto}#pult .kopf{display:flex;justify-content:space-between}#pult .geld{color:#ffd54f}#pult .angebot{height:auto;min-height:52px;display:flex;justify-content:space-between;align-items:center;text-align:left;padding:6px 12px;line-height:1.15}#pult .angebot small{display:block;font-weight:500;font-size:14px;color:#cfc3d8}#pult .teuer{opacity:.5}
#pult .bau .reihe4{grid-template-columns:1fr 1fr}#pult .bau .reihe4 button{height:40px;font-size:16px}
#pult .gelb{background:#ffd54f;margin-top:auto}
@media (orientation:portrait){#pult .bau{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}#pult .planrand{height:auto;width:min(100%,50vh);margin:auto}}
#pult .kampf{position:absolute;inset:env(safe-area-inset-top) max(0px,calc(env(safe-area-inset-right) - 12px)) max(0px,calc(env(safe-area-inset-bottom) - 8px)) max(0px,calc(env(safe-area-inset-left) - 12px));touch-action:none}
#pult .kampf>*{pointer-events:none}#pult .kreis{position:absolute;border-radius:50%;border:2px solid #f4eef2;text-align:center;background:#2a2138}#pult .feuer{border-color:#4dd0e1}#pult .kreis.an{background:#6b5c80}
#pult .wurf,#pult .granate,#pult .sprung{border-color:transparent;background:radial-gradient(#2a2138 0 66%,transparent 67%),conic-gradient(#4dd0e1 calc(var(--v,1)*360deg),#4a3f5c 0)}#pult .sprung{background:radial-gradient(#2a2138 0 66%,transparent 67%),conic-gradient(#ffd54f calc(var(--v,1)*360deg),#4a3f5c 0)}
#pult .stick{position:absolute;border-radius:50%;border:2px solid #8d7fa0;background:#2a213880;display:grid;place-items:center}#pult .stick i{width:42%;height:42%;border-radius:50%;background:#f4eef2}#pult .rennt i{background:#4dd0e1}
#anordnen{position:fixed;inset:0;z-index:6;background:#120c1c;touch-action:none;-webkit-user-select:none;user-select:none}#anordnen .kampf{position:absolute;inset:env(safe-area-inset-top) max(0px,calc(env(safe-area-inset-right) - 12px)) max(0px,calc(env(safe-area-inset-bottom) - 8px)) max(0px,calc(env(safe-area-inset-left) - 12px))}#anordnen .kreis{position:absolute;border-radius:50%;border:2px solid #f4eef2;text-align:center;background:#2a2138;box-sizing:border-box}#anordnen .kreis[hidden]{display:none}#anordnen .wahl{outline:4px solid #ffd54f}
#anordnen .kasten{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(44%,420px);display:grid;gap:8px;padding:12px;border-radius:12px;background:#120c1cee}#anordnen p{margin:0;font-size:14px}#anordnen button{height:42px;font-size:16px;padding:0 6px;margin:0}#anordnen .reihe2{display:grid;grid-template-columns:1fr 1fr;gap:8px}#anordnen .reihe3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
#pult .leben{position:absolute;left:50%;top:10px;width:34%;height:12px;transform:translateX(-50%);border-radius:6px;background:#3a3150;overflow:hidden}#pult .leben i{display:block;height:100%;background:#4dd0e1}#pult .info{position:absolute;left:0;right:0;top:30px;text-align:center;font-weight:700}`);
    pult = el('main', { id: 'pult' }, el('div', { className: 'karte' }, el('h1', { textContent: 'Verbunden' }), el('p', { textContent: 'Das Spiel lädt am Fernseher …' })));
    document.body.append(pult);
    NETZ.hoerer = empfangen;
    // Controller: Startkarte und Endbild bedient er hier am Handy, alles andere geht an den Fernseher.
    PAD.start((...e) => {
      const karte = pult.querySelector('.karte');
      if (karte && e[0] === 'p' && e[1] !== 'da') return PAD.menue(karte, e[1]);
      sag(...e);
    });
  };

  return {
    teil: 0, vorrat: null, starten, lager: NETZ.lager, code: () => NETZ.code,
    leute: () => JSON.stringify([...felder].map(([id, f]) => ({ id, name: f.name, da: f.da }))),
    senden(von, ziel, text) {
      for (const [nr, f] of felder) {
        if (nr === von || (ziel && nr !== ziel)) continue;
        if (text[0] === 'z') f.zustand.set(von, text);
        else { f.post.push([von, text]); if (f.post.length > 3000) f.post.splice(0, 1000); }
      }
    },
    holen(nr) {
      const f = felder.get(nr), aus = f.post.splice(0).concat([...f.zustand]);
      f.zustand.clear();
      return aus.map(([v, t]) => v + '\t' + t).join('\n');
    },
    eingaben: nr => felder.get(nr).ein.splice(0).join('\n'),
    lies: (nr, k) => NETZ.lager.lies(je_feld(nr, k)) || '',
    schreib: (nr, k, w) => NETZ.lager.schreib(je_feld(nr, k), w),
    merken: t => NETZ.merken(t), gemerkt: () => NETZ.gemerkt(),
    // Stand eines Felds an sein Handy
    melden(nr, text) {
      const f = felder.get(nr);
      f.text = text; f.stand = JSON.parse(text);
      if (f.gast) NETZ.senden(f.gast, 'f' + text);
      tafel_zeigen();
    },
    // Hängt der Controller am Laptop, öffnet sich das Fenster hier, sonst am Handy.
    einstellen: nr => { const f = felder.get(nr); if (f.pad >= 0) PAD.einstellen(f.pad); else if (f.gast) NETZ.senden(f.gast, 'fe'); },
    als_handy: handy,
    stand: nr => felder.get(nr)?.stand,
  };
})();
