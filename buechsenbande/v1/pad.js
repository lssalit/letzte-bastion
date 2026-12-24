// Controller am Handy über Bluetooth oder am Laptop über Kabel oder Bluetooth (PS4, Switch und andere, über die Gamepad-Schnittstelle des Browsers).
// Meldet dieselben Eingaben wie das Handy im Fernseher-Modus: ["s",x,y,rennt], ["b",dx,dy], ["k",Knopf,0/1],
// dazu ["p",was] für Menüs. Was gerade gilt, entscheidet das Spiel.
window.PAD = (() => {
  // Nummern nach der Anordnung "standard". A und B liegen je nach Gerät vertauscht, deshalb tun beide dasselbe, X und Y genauso.
  // oben: an der Platte auspacken, sonst springen oder aussteigen
  const KNOEPFE = { feuer: [7], sprung: [5], greifen: [0, 1], oben: [2, 3], wechsel: [6, 4] }, RENNEN = 10;
  // Wenn A, B, X und Y zum Umsehen dienen
  const MIT_TASTEN = { feuer: [7], greifen: [5], oben: [4], wechsel: [6] };
  // Steuerkreuz im Spiel: Befehl an die eigenen KI-Dosen
  const MENUE = { ok: [0, 1], zurueck: [2, 3], start: [9], menue: [8], links1: [4], rechts1: [5] };
  const RICHTUNG = { hoch: 12, runter: 13, links: 14, rechts: 15 };
  const TOT = 0.16, BLICK = 0.72;
  const viele = new Map();  // Nummer des Controllers -> Leser
  let ziel = null, ziel_viele = null, aktiv = -1, mein = null, alt = 0, schild, schild_t;

  const zettel = (text, dauer = 2600, tun = null) => {
    if (!schild) {
      schild = document.createElement('div');
      schild.style.cssText = 'position:fixed;left:50%;top:14%;transform:translateX(-50%);z-index:9;padding:8px 18px;border-radius:10px;background:#16210fe6;color:#ffc933;font-weight:700;font-size:18px;white-space:nowrap';
      document.body.append(schild);
    }
    schild.onpointerdown = e => { e.preventDefault(); e.stopPropagation(); schild.hidden = true; tun?.(); };
    schild.style.pointerEvents = tun ? 'auto' : 'none';
    schild.textContent = text; schild.hidden = false;
    clearTimeout(schild_t); schild_t = setTimeout(() => { schild.hidden = true; }, dauer);
  };
  const pads = () => { try { return [...navigator.getGamepads()].filter(p => p && p.connected); } catch { return []; } };
  const an = (p, i) => !!p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.35);
  const hebel = (x = 0, y = 0) => { const l = Math.hypot(x, y), n = Math.min(1, (l - TOT) / 0.76); return l < TOT ? [0, 0] : [x / l * n, y / l * n]; };
  const roh = p => p.mapping !== 'standard';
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

  // Viele Controller melden ihre Achsen anders als vorgesehen: Sticks ruhen neben der Mitte, Schultertasten liegen als Achse dazwischen
  // und stehen dauernd am Anschlag. achsen() lernt je Achse die Mitte: der Wert, bei dem sie am längsten still steht.
  const achsen = () => {
    const l = [];
    return {
      messen(p, jetzt, dt) {
        p.axes.forEach((v, i) => {
          const a = l[i] ??= { m: 0, sicher: 0, mittel: v, still: 0, lebt: false };
          // Manche Browser melden 0, bis eine Achse sich zum ersten Mal rührt.
          // Wandert sie von dort los, war 0 die Mitte. Springt sie gleich an den Anschlag, war es keine.
          if (v !== 0 && !a.lebt) { a.lebt = true; if (Math.abs(v) < 0.9) a.sicher = 0.6; }
          if (!a.lebt) return;
          if (Math.abs(v - a.mittel) > 0.09) { a.mittel = v; a.still = 0; return; }
          a.mittel += (v - a.mittel) * Math.min(1, dt * 4); a.still += dt;
          if (Math.abs(a.mittel) > 0.93) return;  // am Anschlag, dort hält ihn ein Daumen oder es ist kein Stick
          if (Math.abs(a.mittel - a.m) < 0.09) { a.sicher = Math.min(5, a.sicher + dt); a.m += (a.mittel - a.m) * Math.min(1, dt * 2); }
          else if (a.still > Math.max(0.7, a.sicher)) { a.m = a.mittel; a.sicher = a.still; }
        });
      },
      // Steht eine Achse am Anschlag, ohne dass je eine Mitte zu sehen war, ist sie kein Stick.
      stick: i => !!l[i] && !(l[i].lebt && l[i].sicher < 0.5 && (l[i].still > 1.2 || roh_still(l[i]))),
      wert: (p, i) => normal(p.axes[i] || 0, l[i]?.m || 0),
    };
  };
  const roh_still = a => a.still > 0.4 && Math.abs(a.mittel) > 0.93;
  const normal = (v, m) => Math.max(-1, Math.min(1, (v - m) / Math.max(0.25, v > m ? 1 - m : 1 + m)));

  // --- Sticks selbst einstellen: ein Fenster fragt Ruhe und vier Richtungen ab.
  // Ergebnis je Controller: { art: Womit man umsieht, s: je [Achse, Mitte, Anschlag] oder null für links x, y, rechts x, y, t: Tasten zum Umsehen für rechts, links, hoch, runter oder null }
  // Manche Nachbauten melden den rechten Stick kaputt, etwa in Ruhe schon ganz rechts. Dann fehlt nur diese Seite:
  // Das Fenster misst beide Seiten einzeln (halb), die fehlende kann man auf eine Taste legen. Geht gar nichts, schaut man mit vier Tasten um.
  const SCHRITTE = ['Linken Stick ganz nach RECHTS', 'Linken Stick ganz nach UNTEN', 'Rechten Stick ganz nach RECHTS', 'Rechten Stick ganz nach UNTEN'];
  const TASTEN = ['Taste für RECHTS schauen', 'Taste für LINKS schauen', 'Taste für OBEN schauen', 'Taste für UNTEN schauen'];
  const gelernt = p => { try { const g = JSON.parse(NETZ.lager.lies('lenkung.' + p.id)); return g?.s ? g : null; } catch { return null; } };
  const ARTEN = [['stick', 'Rechter Stick'], ['schulter', 'Schultertasten'], ['tasten', 'A, B, X, Y']];
  let lehre = null;
  const lehre_zu = text => { lehre.kasten.remove(); lehre = null; if (text) zettel(text); };
  const leer = () => ({ art: '', l: [], tasten: null, halb: null, druck: true, ruhe: null, summe: null, n: 0, ab: 0, los: true, laerm: [], g: null, spanne: null, weite: null, kreis: 0, zuletzt: 0, seit: 0 });
  // Was schon gemessen ist, bleibt. Dann fragt das Fenster nur noch nach den Tasten.
  const anfangen = art => {
    if (!lehre.id) return;
    const s = gelernt(lehre)?.s || [];
    Object.assign(lehre, leer(), { art });
    if (art !== 'stick' && s[0] && s[1] && (art === 'tasten' || s[3])) { lehre.l = [s[0], s[1], null, art === 'tasten' ? null : s[3]]; lehre.tasten = []; }
  };
  const lehre_auf = nr => {
    if (lehre) return;
    const kasten = document.createElement('div');
    kasten.style.cssText = 'position:fixed;inset:0;z-index:20;background:#16210ff2;color:#f7f7f0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:12px;text-align:center;font-family:inherit;touch-action:manipulation';
    kasten.innerHTML = '<b style="font-size:24px"></b><div style="font-size:16px;color:#cbd6c4"></div><pre style="margin:0;font-size:12px;color:#8fa085;white-space:pre-wrap"></pre><div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px">' + ARTEN.map(a => `<button>${a[1]}</button>`).join('') + '</div><div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px"><button>Überspringen</button><button>Zurück</button><button>Zurücksetzen</button><button>Schließen</button></div>';
    const alle = [...kasten.querySelectorAll('button')], arten = alle.slice(0, 3), k = alle.slice(3);
    for (const b of alle) b.style.cssText = 'height:44px;padding:0 12px;font-size:15px;width:auto';
    for (const b of k) { b.style.background = '#3b4a33'; b.style.color = '#f7f7f0'; }
    arten.forEach((b, i) => { b.onclick = () => anfangen(ARTEN[i][0]); });
    for (const was of ['pointerdown', 'touchstart', 'mousedown']) kasten.addEventListener(was, e => e.stopPropagation());
    k[0].onclick = () => lehre.halb?.fertig ? speichern() : lehre.halb && !lehre.tasten && lehre.l.length === 2 ? seite(null) : weiter(null);
    k[1].onclick = () => { if (lehre.halb?.fertig) { lehre.halb.fertig = false; lehre.tasten = []; lehre.druck = true; } else Object.assign(lehre, leer()); };
    k[2].onclick = () => { if (lehre.id) NETZ.lager.schreib('lenkung.' + lehre.id, ''); stand++; lehre_zu('Zurückgesetzt'); };
    k[3].onclick = () => lehre_zu('');
    document.body.append(kasten);
    lehre = { nr, kasten, arten, k, ...leer() };
    anlaufen();
  };
  let stand = 0;  // zählt Änderungen, damit jeder Leser neu nachsieht
  const speichern = () => {
    const l = lehre.l.slice(0, 4);
    while (l.length < 4) l.push(null);
    if (lehre.id) NETZ.lager.schreib('lenkung.' + lehre.id, JSON.stringify({ art: lehre.art, s: l, t: lehre.tasten }));
    const t = lehre.tasten || [];
    const text = lehre.art === 'tasten' ? 'Fertig. ZR schießt, R nimmt, L springt und packt aus, ZL wechselt' : 'Fertig. ' + (t.includes(7) ? 'R' : 'ZR') + ' schießt, A nimmt, X springt und packt aus, ' + (t.includes(6) ? 'L' : 'ZL') + ' wechselt';
    stand++; lehre_zu(''); zettel(text, 6000);
  };
  const auf_tasten = () => { lehre.art = 'tasten'; lehre.halb = null; lehre.tasten = []; lehre.druck = true; lehre.l = [lehre.l[0] || null, lehre.l[1] || null]; };
  // null: übersprungen, dann bleibt es bei der eigenen Erkennung
  const weiter = wert => {
    if (lehre.halb && lehre.tasten) { lehre.tasten = lehre.halb.rechts ? [wert ?? -1, -1, -1, -1] : [-1, wert ?? -1, -1, -1]; speichern(); return; }
    if (lehre.tasten) { 
      lehre.tasten.push(wert ?? -1);
      if (lehre.tasten.length < (lehre.art === 'schulter' ? 2 : 4)) return;
      while (lehre.tasten.length < 4) lehre.tasten.push(-1);
      return speichern();
    }
    if (!lehre.ruhe) return;
    lehre.l.push(wert); lehre.los = true; lehre.ab = 0;
    // Wer mit Tasten umsieht, braucht vom rechten Stick höchstens hoch und runter.
    if (lehre.l.length === 2 && lehre.art === 'tasten') return auf_tasten();
    if (lehre.l.length === 2 && lehre.art === 'schulter') lehre.l.push(null);
    if (lehre.l.length < 4) return;
    if (lehre.halb) lehre.halb.fertig = true;
    else if (lehre.art === 'schulter') { lehre.tasten = []; lehre.druck = true; }
    else speichern();
  };
  // Eine Seite des halben Sticks ist gemessen: erst rechts, dann links. null: es kam nichts an.
  const seite = d => {
    const h = lehre.halb, i = h.achse, m = lehre.ruhe[i];
    h.d.push(d); lehre.los = true; lehre.ab = 0;
    if (h.d.length < 2) return;
    const [re, li] = h.d;
    // Gehen beide in dieselbe Richtung, zählt links, denn rechts steht die Achse ja schon am Anschlag.
    if (re && li && re * li < 0) { lehre.halb = null; weiter([i, m, m + (Math.abs(re) > Math.abs(li) ? re : -li)]); }
    else { h.rechts = !!li; weiter(li ? [i, m, m - li] : re ? [i, m, m + re] : null); }
  };
  const lehren = (alle, jetzt) => {
    const p = alle.find(x => x.index === lehre.nr) || alle[0], [titel, satz, zahlen] = lehre.kasten.children;
    lehre.arten.forEach(b => { b.hidden = !p || !!lehre.art; });
    lehre.k[0].hidden = lehre.k[1].hidden = !p || !lehre.art;
    if (!p) { lehre.id = ''; zahlen.textContent = ''; titel.textContent = 'Kein Controller gefunden'; satz.textContent = 'Anstecken und eine Taste drücken.'; return; }
    lehre.id = p.id;
    zahlen.textContent = p.id + '\n' + (p.mapping || 'ohne Zuordnung') + '\nAchsen ' + p.axes.map((v, i) => i + ': ' + v.toFixed(3)).join('   ') + '\nTasten ' + p.buttons.map((b, i) => b.pressed || b.value > 0.1 ? i : '').filter(x => x !== '').join(' ');
    if (!lehre.art) {
      const g = gelernt(p), art = g && (g.art || 'stick');
      titel.textContent = 'Womit willst du dich umsehen?';
      satz.textContent = art ? 'Eingestellt: ' + ARTEN.find(a => a[0] === art)[1] : 'Tippe auf eine der drei Möglichkeiten.';
      return;
    }
    const fertig = !!lehre.halb?.fertig;
    lehre.k[0].textContent = fertig ? 'Ohne Taste fertig' : 'Überspringen';
    lehre.k[1].textContent = fertig ? 'Taste wählen' : 'Zurück';
    if (fertig) {
      const h = lehre.halb, i = h.achse, z = d => d ? (lehre.ruhe[i] + d).toFixed(3) : 'nichts';
      titel.textContent = 'Nach ' + (h.d[0] && h.d[1] ? 'rechts und links kommt dasselbe an' : !h.d[0] && !h.d[1] ? 'rechts und links kommt nichts an' : (h.rechts ? 'rechts' : 'links') + ' kommt nichts an');
      satz.textContent = 'Alles andere ist eingestellt. Ein Bild hiervon hilft beim Nachsehen.';
      zahlen.textContent += '\nAchse ' + i + ' losgelassen: ' + lehre.ruhe[i].toFixed(3) + ', rechts: ' + z(h.d[0]) + ', links: ' + z(h.d[1]) + '\nIm Kreis: ' + lehre.weite.map((w, n) => n + ' von ' + w[0].toFixed(3) + ' bis ' + w[1].toFixed(3)).join(', ');
      return;
    }
    if (lehre.tasten) {
      const h = lehre.halb;
      titel.textContent = TASTEN[h ? +!h.rechts : lehre.tasten.length];
      satz.textContent = h ? 'Diese Richtung meldet dein Controller nicht. Am besten ' + (h.rechts ? 'R' : 'L') + ' nehmen, dann bleibt der Daumen am Stick.' : lehre.art === 'schulter' ? 'Drücke die Schultertaste, die du dafür willst.' : 'Am besten A, B, X und Y, so wie sie liegen.';
      // Wer A, B, X und Y nimmt, braucht die Schultertasten zum Schießen, Nehmen, Springen und Wechseln.
      const t = p.buttons.findIndex((b, i) => (i < (h || lehre.art === 'schulter' ? 8 : 4) || i > 11 && i < 16) && an(p, i));
      if (t < 0) lehre.druck = false;
      else if (!lehre.druck && !lehre.tasten.includes(t)) { lehre.druck = true; weiter(t); }
      return;
    }
    // Manche Handys melden 0, bis ein Stick sich rührt. Deshalb erst bewegen, dann die Ruhe messen.
    if (!lehre.kreis) lehre.kreis = jetzt;
    if (!lehre.ruhe && jetzt - lehre.kreis < 3500) { const w = lehre.weite ||= p.axes.map(() => [9, -9]); p.axes.forEach((v, i) => { w[i] = [Math.min(w[i][0], v), Math.max(w[i][1], v)]; }); titel.textContent = 'Beide Sticks im Kreis drehen'; satz.textContent = 'Noch ' + Math.ceil((3500 - jetzt + lehre.kreis) / 1000) + ' Sekunden'; return; }
    if (!lehre.ruhe) {
      titel.textContent = 'Beide Sticks loslassen'; satz.textContent = 'Kurz warten …';
      if (!lehre.ab) { lehre.ab = jetzt; lehre.summe = p.axes.map(() => 0); lehre.n = 0; }
      if (jetzt - lehre.ab > 900) { p.axes.forEach((v, i) => { lehre.summe[i] += v; if (lehre.n) lehre.laerm[i] = Math.max(lehre.laerm[i] || 0, Math.abs(v - lehre.summe[i] / (lehre.n + 1))); }); lehre.n++; }
      if (jetzt - lehre.ab > 2200) { lehre.ruhe = lehre.summe.map(x => x / lehre.n); lehre.laerm = p.axes.map((_, i) => Math.min(0.3, lehre.laerm[i] || 0)); lehre.ab = 0; }
      return;
    }
    // Je Achse: Abstand zur Ruhe, geglättet. So stören weder Rauschen noch eine zweite Achse, die ein wenig mitwandert.
    const dt = Math.min(0.1, (jetzt - (lehre.zuletzt || jetzt)) / 1000); lehre.zuletzt = jetzt;
    const g = lehre.g ||= p.axes.map(() => 0), spanne = lehre.spanne ||= p.axes.map(() => [9, -9]);
    p.axes.forEach((v, i) => {
      g[i] += ((Math.abs(lehre.ruhe[i]) > 1.01 ? 0 : v - lehre.ruhe[i]) - g[i]) * Math.min(1, dt * 7);
      if (!lehre.los) { spanne[i][0] = Math.min(spanne[i][0], v); spanne[i][1] = Math.max(spanne[i][1], v); }
    });
    if (lehre.los) {
      titel.textContent = 'Loslassen'; satz.textContent = '';
      lehre.ab ||= jetzt;
      const still = g.every((d, i) => Math.abs(d) < Math.max(0.12, 2 * lehre.laerm[i]));
      if (jetzt - lehre.ab > 500 && still || jetzt - lehre.ab > 2500) { lehre.los = false; lehre.ab = jetzt; lehre.spanne = null; lehre.seit = 0; }
      return;
    }
    // Für den rechten Stick braucht es noch zwei Achsen, die nicht schon in Ruhe am Anschlag stehen.
    if (lehre.l.length === 2 && lehre.art === 'stick' && !lehre.halb) {
      const frei = lehre.ruhe.map((_, i) => i).filter(i => !lehre.l.some(w => w && w[0] === i)), fest = frei.filter(i => Math.abs(lehre.ruhe[i]) >= 0.9 && Math.abs(lehre.ruhe[i]) <= 1.01);
      if (frei.length - fest.length < 2) {
        if (fest.length !== 1 || frei.length !== 2) { auf_tasten(); return; }
        lehre.halb = { achse: fest[0], rechts: true, d: [], fertig: false };
      }
    }
    if (lehre.halb && lehre.l.length === 2) {
      // Kommt eine Weile nichts an, geht es von selbst weiter.
      const d = g[lehre.halb.achse], rest = 5000 - (jetzt - lehre.ab);
      titel.textContent = lehre.halb.d.length ? 'Rechten Stick ganz nach LINKS' : SCHRITTE[2];
      satz.textContent = 'und dort halten, noch ' + Math.max(1, Math.ceil(rest / 1000)) + ' Sekunden';
      if (Math.abs(d) < 0.15) lehre.seit = 0; else lehre.seit ||= jetzt;
      if (lehre.seit && jetzt - lehre.seit > 550) seite(d); else if (rest <= 0) seite(null);
      return;
    }
    titel.textContent = SCHRITTE[lehre.l.length]; satz.textContent = 'und dort halten (' + (lehre.l.length + 1) + ' von 4)';
    if (lehre.art === 'schulter' && lehre.l.length === 3 && jetzt - lehre.ab > 6000) return weiter(null);
    const links = i => lehre.l.some(w => w && w[0] === i), reicht = i => Math.abs(g[i]) > Math.max(0.15, 2.5 * lehre.laerm[i]);
    const wahl = g.map((_, i) => i).filter(i => !links(i) && reicht(i) && (lehre.art !== 'schulter' || Math.abs(lehre.ruhe[i]) < 0.9)).sort((a, b) => Math.abs(g[b]) - Math.abs(g[a]))[0];
    if (jetzt - lehre.ab > 4000) {
      // Es geht nicht voran: zeigen, was sich seit Beginn dieses Schritts bewegt hat.
      zahlen.textContent += '\nBewegt: ' + (spanne.map((s, i) => s[1] - s[0] > 0.1 ? i + ' von ' + s[0].toFixed(3) + ' bis ' + s[1].toFixed(3) + ' (Ruhe ' + lehre.ruhe[i].toFixed(3) + ')' : '').filter(Boolean).join(', ') || 'nichts') + '\nVergeben: ' + lehre.l.map(w => w ? w[0] : '-').join(' ');
      if (wahl === undefined && g.some((_, i) => links(i) && reicht(i))) satz.textContent = 'Der Stick meldet dasselbe wie ein schon eingestellter. Bitte ein Bild davon schicken.';
    }
    if (wahl === undefined) { lehre.seit = 0; return; }
    lehre.seit ||= jetzt;
    if (jetzt - lehre.seit > 550) weiter([wahl, lehre.ruhe[wahl], lehre.ruhe[wahl] + g[wahl]]);
  };

  // Liest einen Controller und meldet Änderungen an ziel.
  const leser = ziel => {
    let war = {}, rennt = false, gesendet = '0,0,0', zeit = 0, wieder = 0, neu = true, eigen, kenne = -1, halten = 0, gedreht = 0, belegt = KNOEPFE;
    const ax = achsen();
    // links x, y, rechts x, y
    const sticks = p => {
      if (kenne !== stand) {
        kenne = stand; eigen = gelernt(p);
        // Dienen nur eine oder zwei Tasten zum Umsehen, behalten alle anderen ihre Aufgabe.
        const t = eigen?.t?.filter(i => i >= 0) || [];
        belegt = eigen?.art === 'tasten' || t.length > 2 ? MIT_TASTEN : Object.fromEntries(Object.entries(KNOEPFE).map(([n, l]) => [n, l.filter(i => !t.includes(i))]));
        // Schaut man mit ZR um, schießt R.
        if (!belegt.feuer.length) belegt = { ...belegt, feuer: [5], sprung: [] };
      }
      const mit = i => i < p.axes.length && ax.stick(i) ? ax.wert(p, i) : 0;
      const fest = ([i, m, voll]) => Math.max(-1, Math.min(1, ((p.axes[i] || 0) - m) / (voll - m || 1)));
      if (eigen) return [0, 1, 2, 3].map(i => eigen.s[i] ? fest(eigen.s[i]) : i > 1 && eigen.t ? 0 : mit(i));
      if (!roh(p)) return [0, 1, 2, 3].map(mit);
      const l = [2, 3, 4, 5].filter(i => i < p.axes.length && ax.stick(i));
      return [mit(0), mit(1), ...(l.length > 1 ? [mit(l[0]), mit(l[1])] : [0, 0])];
    };
    // Der erste Druck meldet nur an, sonst startet er gleich die Runde.
    const flanke = (n, jetzt, tun) => { if (!!war[n] !== jetzt) { war[n] = jetzt; if (!neu) tun(jetzt); } };
    return {
      loslassen() {
        for (const n in war) if (war[n] && n[0] === 'k') ziel('k', n.slice(1), 0);
        if (gesendet !== '0,0,0') ziel('s', 0, 0, 0);
        war = {}; rennt = false; gesendet = '0,0,0';
      },
      schritt(p, jetzt, dt) {
        ax.messen(p, jetzt, dt);
        if (!an(p, MENUE.menue[0])) halten = jetzt;
        else if (jetzt - halten > 1800) { halten = jetzt + 1e9; lehre_auf(p.index); return; }
        const [lx, ly, rx, ry] = sticks(p);
        for (const [n, l] of Object.entries(belegt)) flanke('k' + n, l.some(i => an(p, i)), w => ziel('k', n, +w));
        for (const [n, l] of Object.entries(MENUE)) flanke('m' + n, l.some(i => an(p, i)), w => { if (w) ziel('p', n); });

        const [x, y] = hebel(lx, ly), weit = Math.hypot(x, y);
        flanke('rennen', an(p, RENNEN), w => { if (w) rennt = !rennt; });
        if (weit < 0.5) rennt = false;
        const s = [+x.toFixed(2) || 0, +y.toFixed(2) || 0, +rennt], t = s.join();
        if (t !== gesendet || (t !== '0,0,0' && jetzt - zeit > 250)) { ziel('s', ...s); gesendet = t; zeit = jetzt; }

        // Kleine Ausschläge drehen fein, große schnell.
        const [bx, by] = hebel(rx, ry), r = Math.hypot(bx, by);
        if (r) { const f = Math.pow(r, 0.7) * BLICK * dt; ziel('b', +(bx * f).toFixed(5), +(by * f * 0.85).toFixed(5)); }

        // Tasten drehen erst langsam und dann schneller, damit man auch fein zielen kann.
        if (eigen?.t) {
          const t = eigen.t.map(i => +(i >= 0 && an(p, i))), qx = t[0] - t[1], qy = t[3] - t[2];
          gedreht = qx || qy ? gedreht + dt : 0;
          if (gedreht) { const f = Math.min(0.62, 0.16 + gedreht * 0.9) * dt; ziel('b', +(qx * f).toFixed(5), +(qy * f * 0.6).toFixed(5)); }
        }

        // Steuerkreuz oder linker Stick wählt in Menüs. Gedrückt halten wiederholt.
        const k = kreuz(p);
        for (const n of Object.keys(RICHTUNG)) flanke('kb_' + n, k[n], w => { if (w) ziel('k', 'b_' + n, 1); });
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
    if (b && b.index !== aktiv) { mein?.loslassen(); aktiv = b.index; mein = leser(ziel); zettel('Controller verbunden. Zum Einstellen hier tippen', 6000, () => lehre_auf(aktiv)); ziel('p', 'da'); }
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
  let laeuft = false;  // auf der Startseite erst, wenn jemand die Einstellung öffnet
  const anlaufen = () => { if (!laeuft) { laeuft = true; requestAnimationFrame(lauf); } };
  const lauf = jetzt => {
    requestAnimationFrame(lauf);
    const dt = Math.min(0.05, (jetzt - alt) / 1000); alt = jetzt;
    const alle = pads();
    if (lehre) { mein?.loslassen(); for (const l of viele.values()) l.loslassen(); lehren(alle, jetzt); return; }
    if (ziel_viele || ziel) (ziel_viele ? mehrere : einer)(alle, jetzt, dt);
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
    start(fn) { anlaufen(); ziel = fn; if (aktiv >= 0) ziel('p', 'da'); },
    // Für den Laptop: fn(Nummer des Controllers, ...Eingabe). Sagt sie beim ersten Druck false, ist kein Platz mehr.
    start_viele(fn) { anlaufen(); ziel_viele = fn; },
    in_post: (...e) => { post.push(JSON.stringify(e)); if (post.length > 400) post.splice(0, 200); },
    holen: () => post.splice(0).join('\n'),
    einstellen: (nr = aktiv) => lehre_auf(nr), da: () => aktiv >= 0, menue, malen,
  };
})();
