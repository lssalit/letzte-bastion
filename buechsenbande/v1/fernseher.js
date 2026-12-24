// Fernseher-Modus. Ein Laptop zeigt alle Spieler im geteilten Bild, die Handys sind nur Steuerung.
// Jedes Feld ist ein eigenes, unverändertes Spiel in einem Rahmen (?teil=1, 2, ...). Feld 1 ist der Wirt, die anderen sind Gäste.
// Untereinander reden sie hier auf der Seite, dafür bekommt jedes Feld ein eigenes NETZ. Mit den Handys redet die Seite über netz.js.
// Nachrichten zwischen Seite und Handy beginnen mit "f": hin der Stand eines Felds, zurück Eingaben als JSON-Liste.
window.FERN = (() => {
  // Wie in plan.gd und buechsenbande.gd
  const TEAMS = [['Blau', '#4f9bf5'], ['Rot', '#ef6358'], ['Gelb', '#f2b417'], ['Pink', '#f062b4']], HOECHSTENS = 6;
  const STUFEN = ['Leicht', 'Normal', 'Schwer'], TEILUNG = ['Jeder für sich', 'Zwei Teams', 'Alle zusammen'];
  const BEFEHLE = ['Kisten holen', 'Selbst bauen', 'An\u00adgreifen', 'Mit\u00adkommen'], AKTIONEN = { nehmen: 'Nehmen', stapeln: 'Stapeln', ablegen: 'Ablegen', einsteigen: 'Einsteigen' };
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
  const FUER_ALLE = ['stufe', 'teilung', 'ki', 'start', 'neu', 'lobby'];
  let gitter, tafel, ecke, endtafel, wahl_bild = '', ende_bild = '', malen, status = '';
  const je_feld = (nr, k) => k === 'autofeuer' ? 'tv.' + k + '.' + nr : k;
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
    ecke.hidden = !tafel.hidden || s.l !== 'ERGEBNIS';
    // Der Rand zeigt das Team, sobald das Feld seines kennt.
    for (const f of felder.values()) f.kasten.style.setProperty('--f', f.stand ? TEAMS[f.stand.tm][1] : '#72876a');
    tafel.querySelector('ul').replaceChildren(...[...felder].filter(([, f]) => f.da).map(([, f]) => el('li', {}, el('i', { style: 'background:' + (f.stand ? TEAMS[f.stand.tm][1] : '#72876a') }), f.name,
      el('small', { textContent: f.stand ? 'Team ' + TEAMS[f.stand.tm][0] : 'lädt …' }))));
    tafel.querySelector('#tvsatz').textContent = status || (!felder.size ? 'Scannt den Code mit dem Handy. Mit Controller am Laptop: einfach eine Taste drücken.'
      : !s ? 'Das Spiel lädt …' : mit_pad() ? 'Controller: ZR schießt, A nimmt und stapelt, X packt aus und springt, ZL wechselt die Dose. Mit L und R wählt ihr hier euer Team.' : 'Teams und Start wählt ihr am Handy oder hier.');
    // Dieselben Knöpfe wie am Handy, für Maus und Controller
    const lob = s?.l === 'VORSTELLUNG' ? JSON.stringify([s.st, s.tl, s.ki, auto()]) : '';
    if (lob !== wahl_bild) { wahl_bild = lob; const w = tafel.querySelector('#tvwahl'); w.replaceChildren(...(lob ? [...wahl(s), ...(auto() === null ? [] : [autoknopf(), stickknopf()]), los()] : [])); if (lob && mit_pad()) PAD.malen(w); }
    const e = s?.l === 'ERGEBNIS' ? 'ende' : '';
    if (e !== ende_bild) { ende_bild = e; endtafel.hidden = !e; endtafel.replaceChildren(...(e ? endknoepfe() : [])); if (e && mit_pad()) PAD.malen(endtafel); }
  };
  // Autoschießen gilt hier für alle Controller am Laptop, im Spiel stellt es jeder mit Select oder Minus für sich um.
  const mit_controller = () => [...felder.values()].filter(f => f.da && f.pad >= 0 && f.stand);
  const auto = () => { const l = mit_controller(); return l.length ? l.every(f => f.stand.af) : null; };
  const autoknopf = () => knopf('Autoschießen: ' + (auto() ? 'an' : 'aus'), () => { const w = +!auto(); for (const f of mit_controller()) f.ein.push(JSON.stringify(['t', 'auto', w])); }, 'zwei halb');
  const stickknopf = () => knopf('Controller einstellen', () => PAD.einstellen(letzter), 'zwei halb');
  let letzter = 0;
  const mit_pad = () => [...felder.values()].some(f => f.da && f.pad >= 0);
  // Ein neues Feld, oder eins, dessen Spieler gegangen ist
  const feld_geben = () => {
    for (const [nr, f] of felder) if (!f.da) { f.gast = 0; f.pad = -1; return [nr, f]; }
    const nr = felder.size + 1;
    if (nr > HOECHSTENS) return null;
    // Der Reihe nach: Ohne Feld 1 gibt es keinen Wirt.
    const rahmen = el('iframe', { src: location.pathname + '?teil=' + nr, allow: 'autoplay; fullscreen; gamepad' });
    const f = { gast: 0, pad: -1, post: [], zustand: new Map(), ein: [], rahmen, stand: null, kasten: el('div', { className: 'feld' }, rahmen, el('b', {})) };
    felder.set(nr, f); gitter.append(f.kasten);
    return [nr, f];
  };
  const loslassen = f => f.ein.push('["s",0,0,0]', '["k","feuer",0]');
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
      if (l === 'VORSTELLUNG' && /1$/.test(e[1])) f.ein.push('["t","team"]');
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
    stil(`#fern{position:fixed;inset:0;background:#16210f;z-index:5}#fern .gitter{position:absolute;inset:0;display:grid;gap:4px}
#fern .feld{position:relative;overflow:hidden;border-bottom:4px solid var(--f)}#fern iframe{width:100%;height:100%;border:0;display:block}
#fern .feld>b{display:none;position:absolute;inset:0;background:#16210fcc;place-items:center;font-size:2.4vw}#fern .feld.weg>b{display:grid}
#tafel{position:absolute;inset:0;display:grid;grid-template-columns:auto minmax(0,1fr);gap:5vw;align-items:center;padding:6vh 7vw;background:linear-gradient(90deg,#16210f 0 45%,#16210fc0),#16210f}
#tafel canvas{height:min(56vh,36vw);width:min(56vh,36vw);border-radius:14px;background:#fff}#tafel h1{font-size:5vw}#tafel .code{font-size:7vw;line-height:1.1;letter-spacing:.08em;font-weight:700;color:#ffe07a}
#tvwahl{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:.7vw}#tvwahl button{grid-column:span 2}#tvwahl .halb{grid-column:span 3}#tvwahl .breit{grid-column:1/-1}#fern button{font-size:1.6vw;height:3.6vw;padding:0 .6vw;margin:0}
#endtafel{position:absolute;right:5vw;top:50%;transform:translateY(-50%);width:32vw;display:grid;gap:1vw;padding:1.6vw;border-radius:14px;background:#16210fe6}#endtafel[hidden]{display:none}
#tafel p{font-size:1.9vw;margin:0 0 1vh}#tafel ul{list-style:none;display:grid;grid-template-columns:1fr 1fr;margin:2vh 0;padding:0;font-size:2.3vw;font-weight:700}#tafel li{display:flex;gap:1vw;align-items:center;margin:0 0 .6vh;font-size:2.3vw}
#tafel i{width:1.8vw;height:1.8vw;border-radius:4px}#tafel small{font-weight:500;color:#b6c3ae;font-size:1.7vw}
#ecke{position:absolute;left:72%;top:8px;transform:translateX(-50%);padding:4px 14px;border-radius:8px;background:#16210fd0;color:#ffe07a;font-weight:700;font-size:1.4vw}`);
    gitter = el('div', { className: 'gitter' });
    const c = el('canvas', { width: 1, height: 1 });
    tafel = el('div', { id: 'tafel' }, c, el('div', {}, el('h1', { textContent: 'Büchsenbande' }), el('div', { className: 'code', textContent: code }),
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

  const wahl = s => [knopf(TEILUNG[s.tl], tipp('teilung'), 'zwei'), knopf('KI: ' + STUFEN[s.st], tipp('stufe'), 'zwei'), knopf('Leere Teams: ' + (s.ki ? 'KI' : 'leer'), tipp('ki'), 'zwei')];
  const los = () => knopf('Los geht’s', tipp('start'), 'breit');
  const endknoepfe = () => [knopf('Noch einmal', tipp('neu')), knopf('Teams oder KI ändern', tipp('lobby'), 'zwei')];
  const punkt = t => el('i', { className: 'punkt', style: 'background:' + TEAMS[t][1] });
  const lobby = s => el('div', { className: 'karte' }, el('h1', { textContent: 'Dein Handy steuert' }), el('p', { textContent: 'Das Bild ist am Fernseher.' }), teamknopf(s),
    el('div', { className: 'reihe3' }, ...wahl(s)), los());
  const teamknopf = s => { const k = knopf('Mein Team: ' + TEAMS[s.tm][0], tipp('team'), 'zwei'); k.prepend(punkt(s.tm)); return k; };
  const ende = s => el('div', { className: 'karte' }, el('h1', { textContent: s.sg < 0 ? 'Unentschieden' : s.gut ? 'Euer Team gewinnt!' : 'Team ' + TEAMS[s.sg][0] + ' gewinnt' }), ...endknoepfe());
  const halt = () => el('div', { className: 'karte' }, el('h1', { textContent: 'Pause' }), el('p', { textContent: 'Das Spiel steht für alle still.' }), knopf('Weiterspielen', tipp('halt', 0)));

  // Gleiche Anordnung und gleiche Regeln wie steuerung.gd
  const KNOEPFE = { feuer: [152, 142, 58], sprung: [54, 82, 40], greifen: [60, 222, 46], wechsel: [268, 62, 34], befehl: [262, 160, 36], auspacken: [180, 262, 50], pause: [54, 0, 30] };
  let feld = null;
  const kampf = () => {
    const wurzel = el('div', { className: 'kampf' }, el('div', { className: 'stick' }, el('i')), el('div', { className: 'leben' }, el('i')), el('p', { className: 'info' }));
    const kreise = {};
    for (const n of Object.keys(KNOEPFE)) wurzel.append(kreise[n] = el('div', { className: 'kreis ' + n }, el('span')));
    const finger = new Map();
    let u = 1, w = 1, h = 1, links = 0, oben = 0, stick = null, s = [0, 0, 0], gesendet = '', zeit = 0, bx = 0, by = 0, lebt = true;
    const ort = n => [w - KNOEPFE[n][0] * u, n === 'pause' ? 46 * u : h - KNOEPFE[n][1] * u];
    const mass = () => {
      const r = wurzel.getBoundingClientRect();
      w = r.width; h = r.height; links = r.left; oben = r.top; u = Math.min(w, h) / 560 * (w < h ? 0.9 : 1);
      for (const n in kreise) { const [x, y] = ort(n), g = KNOEPFE[n][2] * u; kreise[n].style.cssText += `;left:${x - g}px;top:${y - g}px;width:${2 * g}px;height:${2 * g}px;font-size:${g}px`; }
      stick_malen();
    };
    const stick_malen = () => {
      const r = 66 * u, m = stick ? stick.mitte : [130 * u, h - 120 * u], e = wurzel.firstChild;
      e.style.cssText = `left:${m[0] - r}px;top:${m[1] - r}px;width:${2 * r}px;height:${2 * r}px`;
      const d = stick ? [stick.ort[0] - m[0], stick.ort[1] - m[1]] : [0, 0], l = Math.max(1, Math.hypot(...d) / r);
      e.firstChild.style.transform = `translate(${d[0] / l}px,${d[1] / l}px)`;
      e.classList.toggle('rennt', !!s[2]);
    };
    const ziehen = p => {
      const r = 66 * u;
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
    const drueck = (n, an) => { if (n === 'pause') { if (an) sag('t', 'halt', 1); return; } sag('k', n, +an); kreise[n].classList.toggle('an', an); };
    const wo = t => [t.clientX - links, t.clientY - oben];
    wurzel.addEventListener('touchstart', e => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        const p = wo(t), n = Object.keys(KNOEPFE).find(k => { if (kreise[k].hidden) return false; const o = ort(k); return Math.hypot(p[0] - o[0], p[1] - o[1]) < KNOEPFE[k][2] * u + 8 * u; });
        if (!n && p[0] < w * 0.42 && !stick) { stick = { id: t.identifier, start: p, mitte: p, ort: p, rastet: false }; s = [0, 0, 0]; stick_malen(); continue; }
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
        const text = (n, t, klein = false) => { const e = kreise[n].firstChild; if (e.textContent !== t) e.textContent = t; kreise[n].classList.toggle('wort', klein); };
        const lebt = !z.weg;
        wurzel.querySelector('.leben i').style.width = (z.h || 0) * 100 + '%';
        wurzel.querySelector('.info').textContent = z.raus && !lebt ? 'Euer Team ist raus. Du schaust zu.' : !lebt ? 'Platt! Gleich geht es weiter.' : z.wa + (z.mu > 0 ? ' ' + z.mu : '');
        text('feuer', z.tr ? 'Werfen' : '✛', z.tr); text('sprung', z.wg ? 'Raus' : '⌃', z.wg); text('pause', 'II');
        text('wechsel', '⇄'); text('befehl', BEFEHLE[z.bf], true);
        text('greifen', AKTIONEN[z.ak] || '', true); kreise.greifen.hidden = !lebt || !AKTIONEN[z.ak];
        text('auspacken', z.be ? 'Auspacken' : '', true); kreise.auspacken.hidden = !lebt || !z.be;
        kreise.wechsel.style.borderColor = TEAMS[z.tm][1];
      } };
  };
  const empfangen = (von, text) => {
    if (text[0] !== 'f') return;
    if (text === 'fe') return PAD.einstellen();
    const neu = JSON.parse(text.slice(1));
    if (stand && neu.l === 'SPIEL' && (neu.h < stand.h - 0.02 || neu.weg > stand.weg)) navigator.vibrate?.(neu.weg ? 200 : 30);
    stand = neu;
    const im_kampf = ['SPIEL', 'ENDE'].includes(stand.l);
    if (im_kampf && !stand.hl) {
      if (!feld) { feld = kampf(); pult.replaceChildren(feld.wurzel); feld.mass(); }
      feld.zeigen(stand); zuletzt = ''; return;
    }
    if (feld) { feld.zu(); feld = null; }
    // Nur neu aufbauen, wenn sich etwas Sichtbares ändert
    const bild = JSON.stringify(im_kampf ? [stand.l] : stand);
    if (bild === zuletzt) return;
    zuletzt = bild;
    pult.replaceChildren(stand.l === 'ERGEBNIS' ? ende(stand) : im_kampf ? halt() : lobby(stand));
    if (PAD.da()) PAD.malen(pult);
  };
  const handy = () => {
    if (pult) return;
    stil(`#pult{position:fixed;inset:0;z-index:5;background:#16210f;color:#f7f7f0;overflow:auto;padding:max(10px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:manipulation}
#pult .karte{max-width:640px;min-height:100%;margin:0 auto;display:flex;flex-direction:column;justify-content:center;gap:9px}#pult p{margin:0}#pult button{height:48px;font-size:18px;padding:0 8px;flex:none}
#pult .reihe3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}#pult .punkt{display:inline-block;width:18px;height:18px;border-radius:5px;margin-right:8px;vertical-align:-3px}#pult .reihe3 button{font-size:clamp(13px,3.4vw,18px);line-height:1.1}
#pult .kampf{position:absolute;inset:env(safe-area-inset-top) max(0px,calc(env(safe-area-inset-right) - 12px)) max(0px,calc(env(safe-area-inset-bottom) - 8px)) max(0px,calc(env(safe-area-inset-left) - 12px));touch-action:none}
#pult .kampf>*{pointer-events:none}#pult .kreis{position:absolute;border-radius:50%;border:2px solid #f7f7f0;background:#2a3823;display:grid;place-items:center;text-align:center;font-weight:700;line-height:1.05}#pult .kreis.an{background:#72876a}
#pult .wort span{font-size:max(11px,.36em);hyphens:manual}#pult .auspacken.wort span{font-size:max(11px,.32em)}#pult .feuer{border-color:#ef6358}#pult .greifen{border-color:#e0a04a}#pult .auspacken{border-color:#ffc933;background:#5a4a12}#pult .befehl{border-color:#7fd67a}
#pult .stick{position:absolute;border-radius:50%;border:2px solid #8fa085;background:#2a382380;display:grid;place-items:center}#pult .stick i{width:42%;height:42%;border-radius:50%;background:#f7f7f0}#pult .rennt i{background:#ffc933}
#pult .leben{position:absolute;left:50%;top:10px;width:34%;height:12px;transform:translateX(-50%);border-radius:6px;background:#3b4a33;overflow:hidden}#pult .leben i{display:block;height:100%;background:#ffc933}#pult .info{position:absolute;left:0;right:0;top:30px;text-align:center;font-weight:700}`);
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
