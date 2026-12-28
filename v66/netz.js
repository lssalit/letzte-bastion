// Leitung zwischen den Handys. PeerJS bringt sie über einen kurzen Code zusammen, danach reden sie direkt miteinander (WebRTC).
// Stern: Der Wirt hat die Nummer 1, jeder Gast ist nur mit ihm verbunden. Godot liest und schreibt über window.NETZ, siehe netz.gd.
// Texte an Godot beginnen mit "z" (Zustand, nur der neueste zählt) oder "e" (Ereignis). "#" ist nur für hier.
window.NETZ = (() => {
  // Jede Fassung findet nur ihresgleichen. Nur bei Änderungen an den Nachrichten VOR ändern und den alten Wert mit seinem Ordner vorn in ALT eintragen.
  const VOR = 'letzte-bastion-v56-', ALT = [['letzte-bastion-v55-', 'v65'], ['letzte-bastion-v54-', 'v64'], ['letzte-bastion-v53-', 'v63']], HOECHSTENS = 6, STILL = 8000;
  const lager = {
    lies(k) { try { return localStorage.getItem('bastion.' + k); } catch { return null; } },
    schreib(k, w) { try { localStorage.setItem('bastion.' + k, w); } catch {} },
  };
  const zufall = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => 'ABCDEFGHJKLMNPRSTUVWXYZ'[x % 23]).join('');
  // Je Tab ein eigener Ausweis, damit man nach einem Neuladen derselbe Spieler ist
  let ausweis;
  try { ausweis = sessionStorage.getItem('bastion.ausweis'); } catch {}
  if (!ausweis) { ausweis = zufall(16); try { sessionStorage.setItem('bastion.ausweis', ausweis); } catch {} }

  // Nur zum Testen auf dem eigenen Rechner: ?peer=9000 nimmt einen lokalen Vermittler
  const lokal = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('peer');
  // Nur Server von PeerJS. Die Voreinstellung der Bibliothek fragt zusätzlich einen von Google.
  const EIS = { iceServers: [{ urls: 'stun:eu-0.turn.peerjs.com:3478' },
    { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }], sdpSemantics: 'unified-plan' };
  const optionen = () => ({ token: ausweis, ...(lokal ? { host: 'localhost', port: +lokal, path: '/', secure: false, config: { iceServers: [] } } : { config: EIS }) });

  let peer, rolle = '', liste = [], zum_wirt = null, letzte = 0, wach = null, melden = () => {}, takt = 0, mein_name = '', versuch = 0, belegt = 0, gewacht = Date.now(), alt_dran = 0, schritt = 0;  // 0 sucht die eigene Fassung, sonst ALT[alt_dran - 1]
  let mess;
  const gaeste = new Map();          // Nummer -> { ausweis, name, leitung, letzte }
  const post = [];                   // [von, Text]
  const zustand = new Map();         // von -> neuester Zustand
  // tv: Diese Seite ist der Fernseher. am_tv: Der Wirt ist ein Fernseher, dieses Handy steuert nur. hoerer: bekommt dann alle Texte.
  const N = { ich: 0, code: '', tv: false, am_tv: false, hoerer: null };

  const rein = (von, text) => {
    if (N.hoerer) return N.hoerer(von, text);
    if (text[0] === 'z') zustand.set(von, text);
    else { post.push([von, text]); if (post.length > 3000) post.splice(0, 1000); }
  };
  const raus = (leitung, text) => {
    const k = leitung && leitung.open && leitung.dataChannel;
    // Stockt die Leitung, fällt der alte Zustand weg statt sich zu stauen.
    if (!k || k.readyState !== 'open' || (text[0] === 'z' && k.bufferedAmount > 60000)) return;
    try { k.send(text); } catch (e) { console.warn(e); }
  };
  const text_von = d => typeof d === 'string' ? d : new TextDecoder().decode(d);

  // --- Wirt ---
  const leute_senden = () => {
    liste = [{ id: 1, name: mein_name, da: true }, ...[...gaeste].map(([id, g]) => ({ id, name: g.name, da: !!g.leitung }))];
    for (const [id, g] of gaeste) raus(g.leitung, '#' + JSON.stringify({ du: id, leute: liste, tv: N.tv }));
    melden('leute', liste);
  };
  const gast_kommt = leitung => {
    let nr = 0;
    leitung.on('data', d => {
      const t = text_von(d);
      if (nr) { const g = gaeste.get(nr); if (g && g.leitung === leitung) g.letzte = Date.now(); }
      if (t[0] !== '#') { if (nr) rein(nr, t); return; }
      const h = JSON.parse(t.slice(1));
      if (!h.ausweis) return;
      const alt = [...gaeste].find(([, g]) => g.ausweis === h.ausweis);
      const wunsch = h.nr | 0;
      if (alt) nr = alt[0];
      else if (wunsch > 1 && wunsch <= HOECHSTENS && !gaeste.get(wunsch)?.leitung) nr = wunsch;  // der Wirt hat neu geladen, der Gast war schon da
      else {
        for (nr = 2; gaeste.get(nr)?.leitung; nr++);
        if (nr > HOECHSTENS) { nr = 0; raus(leitung, '#' + JSON.stringify({ voll: true })); return; }
      }
      const vorher = gaeste.get(nr)?.leitung;
      gaeste.set(nr, { ausweis: h.ausweis, name: String(h.name || '').slice(0, 12) || 'Gast ' + nr, leitung, letzte: Date.now() });
      if (vorher && vorher !== leitung) vorher.close();
      leute_senden();
    });
    const weg = () => { const g = gaeste.get(nr); if (g && g.leitung === leitung) { g.leitung = null; zustand.delete(nr); leute_senden(); } };
    leitung.on('close', weg);
    leitung.on('error', weg);
  };
  const wirt_werden = () => {
    peer = new Peer(VOR + N.code.toLowerCase(), optionen());
    peer.on('open', () => { belegt = 0; N.ich = 1; melden('offen', N.code); leute_senden(); });
    peer.on('connection', gast_kommt);
    allgemein();
  };

  // --- Gast ---
  const meine_nr = () => { try { const t = sessionStorage.getItem('bastion.nr') || ''; return t.startsWith(N.code) ? +t.slice(N.code.length) : 0; } catch { return 0; } };
  const anrufen = () => {
    if (!peer || peer.destroyed || !peer.open) return;
    const alt = zum_wirt;
    letzte = Date.now();
    const l = zum_wirt = peer.connect((alt_dran ? ALT[alt_dran - 1][0] : VOR) + N.code.toLowerCase(), { serialization: 'raw', reliable: true });
    if (alt) try { alt.close(); } catch {}
    const war_alt = alt_dran && ALT[alt_dran - 1][1];
    l.on('open', () => { if (war_alt) return melden('alt', war_alt); letzte = Date.now(); raus(l, '#' + JSON.stringify({ ausweis, name: mein_name, nr: N.ich || meine_nr() })); });
    // Abgerissen: gleich wieder anrufen, nicht erst nach langer Stille
    l.on('close', () => { if (l === zum_wirt && rolle === 'gast') letzte = Date.now() - 1e6; });
    l.on('data', d => {
      if (l !== zum_wirt) return;
      letzte = Date.now(); versuch = 0;
      const t = text_von(d);
      if (t[0] !== '#') return rein(1, t);
      const h = JSON.parse(t.slice(1));
      if (h.voll) return melden('fehler', 'Die Runde ist voll.');
      if (N.ich !== h.du) { N.ich = h.du; try { sessionStorage.setItem('bastion.nr', N.code + h.du); } catch {} }
      liste = h.leute; N.am_tv = !!h.tv;
      melden('drin', N.code); melden('leute', liste);
    });
  };
  const gast_werden = () => {
    peer = new Peer(optionen());
    peer.on('open', anrufen);
    allgemein();
  };

  // --- Beide ---
  // Nach einer Pause im Hintergrund oder einem Netzwechsel ist die Leitung zum Vermittler oft tot, ohne dass der Browser es merkt.
  // Dann zeigt der Wirt seinen Code, aber niemand findet ihn. Neu anmelden kostet nichts: Leitungen zwischen den Handys bleiben bestehen.
  let angemeldet = 0, offen = Date.now();
  const neu_anmelden = () => {
    if (!rolle || !peer || peer.destroyed || peer.disconnected || !peer.id || Date.now() - angemeldet < 3000) return;
    if (rolle === 'gast' && N.ich) return;
    angemeldet = Date.now();
    const p = peer;
    p.disconnect();
    setTimeout(() => { if (p === peer && !p.destroyed && p.disconnected) p.reconnect(); }, 100);
  };
  addEventListener('online', () => setTimeout(neu_anmelden, 500));
  const neu_aufbauen = () => { try { peer?.destroy(); } catch {} setTimeout(() => (rolle === 'wirt' ? wirt_werden : gast_werden)(), 800); };
  function allgemein() {
    const p = peer;
    p.on('disconnected', () => { if (p === peer && !p.destroyed) setTimeout(() => { if (p === peer && !p.destroyed && p.disconnected) p.reconnect(); }, 1500); });
    p.on('error', e => {
      if (p !== peer) return;
      console.warn('Netz:', e.type, e.message);
      if (e.type === 'peer-unavailable') {
        // Vielleicht läuft die Runde noch in einer älteren Fassung. Jede Absage dauert etwa 5 s, deshalb ist jedes zweite Mal die eigene dran.
        if (rolle === 'gast' && !N.ich) { alt_dran = ++schritt % 2 && (schritt >> 1) % ALT.length + 1; setTimeout(() => { if (p === peer && !N.ich) anrufen(); }, 100); }
        melden('sucht', N.ich ? '' : 'Noch keine Runde mit dem Code ' + N.code + ' gefunden. Stimmt der Code, und ist das Spiel beim Gastgeber gerade offen auf dem Bildschirm? Ich suche weiter …'); return; }
      if (e.type === 'browser-incompatible') { melden('fehler', 'Dieser Browser kann keine Direktverbindung. Nimm Chrome oder Safari.'); return; }
      if (e.type === 'unavailable-id') {
        // Nach einem Neuladen hält der Vermittler den alten Platz noch kurz fest.
        melden('sucht', 'Der Code wird gerade wieder frei …');
        if (++belegt > 25) return melden('fehler', 'Der Code ist noch vergeben. Eröffne bitte eine neue Runde.');
        setTimeout(neu_aufbauen, 2000); return;
      }
      if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
        melden('sucht', 'Der Vermittler antwortet gerade nicht, ich versuche es weiter …');
        // Laufende Leitungen zwischen den Handys brauchen den Vermittler nicht.
        const laeuft = rolle === 'wirt' ? [...gaeste.values()].some(g => g.leitung) : zum_wirt?.open;
        if (!laeuft) setTimeout(() => { if (p === peer) neu_aufbauen(); }, 2500);
      }
    });
  }
  const wachen = () => {
    const jetzt = Date.now();
    // Stand dieses Gerät selbst still (Laden, Hintergrund), sagt das Schweigen der anderen nichts.
    if (jetzt - gewacht > 2500) { letzte = jetzt; for (const g of gaeste.values()) g.letzte = jetzt; if (jetzt - gewacht > 5000) neu_anmelden(); }
    gewacht = jetzt;
    // Bleibt die Anmeldung unbestätigt (Leitung beim Verbinden gestorben, oder der Vermittler hält noch die alte), dann noch einmal
    if (!peer || peer.open || peer.disconnected) offen = jetzt;
    else if (jetzt - offen > 8000) { offen = jetzt; neu_anmelden(); }
    if (rolle === 'wirt') {
      for (const g of gaeste.values()) if (g.leitung && jetzt - g.letzte > STILL) { const l = g.leitung; g.leitung = null; l.close(); leute_senden(); }
      for (const g of gaeste.values()) raus(g.leitung, '#' + JSON.stringify({ du: [...gaeste].find(x => x[1] === g)[0], leute: liste, tv: N.tv }));
    } else if (rolle === 'gast') {
      raus(zum_wirt, '#{}');
      if (jetzt - letzte > (N.ich ? STILL : 9000)) {
        if (!N.ich && versuch) melden('sucht', 'Runde ' + N.code + ' antwortet nicht. Seid ihr in verschiedenen Netzen, geht am besten beide ins selbe WLAN.');
        if (++versuch % 4 === 0 || peer.destroyed) neu_aufbauen(); else anrufen();
        letzte = jetzt;
      }
    }
  };
  const wachbleiben = async () => { try { wach = await navigator.wakeLock?.request('screen'); } catch {} };
  let versteckt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { versteckt = Date.now(); return; }
    if (!rolle) return;
    wachbleiben();
    // Im Hintergrund stand die Uhr still: Niemand soll deshalb sofort hinausfliegen.
    for (const g of gaeste.values()) g.letzte = Date.now();
    if (Date.now() - versteckt > 2000) neu_anmelden();
  });

  return Object.assign(N, {
    lager, zufall,
    start(als, code, name, fn) {
      rolle = als; alt_dran = schritt = 0; N.code = code; mein_name = name; melden = fn;
      wachbleiben();
      (als === 'wirt' ? wirt_werden : gast_werden)();
      if (!takt) takt = setInterval(wachen, 1000);
    },
    ende() {
      clearInterval(takt); takt = 0; rolle = ''; N.ich = 0; gaeste.clear(); liste = [];
      try { peer?.destroy(); } catch {}
      peer = null; zum_wirt = null;
    },
    // Wie viel vom Rand Kerbe, runde Ecken, Home-Balken und Leisten verdecken: links, oben, rechts, unten als Anteil des Bildes
    raender() {
      if (!mess) {
        mess = document.createElement('div');
        mess.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
        document.body.append(mess);
      }
      const s = getComputedStyle(mess), w = innerWidth, h = innerHeight, v = window.visualViewport;
      // Knöpfe halten schon selbst etwas Abstand, deshalb zieht jede Seite ein paar Punkte ab.
      const luft = (x, frei) => Math.max(0, parseFloat(x) - frei);
      let oben = luft(s.paddingTop, 4), unten = luft(s.paddingBottom, 8);
      // Safari legt seine Leisten je nach Fassung über die Seite. Dann ist der sichtbare Teil kleiner als das Bild.
      if (v && Math.abs(v.scale - 1) < 0.01) { oben = Math.max(oben, v.offsetTop); unten = Math.max(unten, h - v.offsetTop - v.height); }
      return [luft(s.paddingLeft, 12) / w, Math.min(oben / h, 0.25), luft(s.paddingRight, 12) / w, Math.min(unten / h, 0.25)].map(x => x.toFixed(4)).join(',');
    },
    leute: () => JSON.stringify(liste),
    lies: k => lager.lies(k) || '',
    schreib: (k, w) => lager.schreib(k, w),
    // Nur im geteilten Bild am Fernseher von Belang, siehe fernseher.js
    fern: () => 0, eingaben: () => PAD.holen(), einstellen: () => PAD.einstellen(),
    steht: () => rolle === 'wirt' ? !!peer?.open : !!zum_wirt?.open,
    senden(ziel, text) {
      if (rolle === 'gast') return raus(zum_wirt, text);
      if (ziel) return raus(gaeste.get(ziel)?.leitung, text);
      for (const g of gaeste.values()) raus(g.leitung, text);
    },
    holen() {
      const aus = post.splice(0).concat([...zustand]);
      zustand.clear();
      return aus.map(([v, t]) => v + '\t' + t).join('\n');
    },
    merken(text) { lager.schreib('stand', JSON.stringify({ code: N.code, zeit: Date.now(), stand: text })); },
    gemerkt() {
      try { const m = JSON.parse(lager.lies('stand')); return m.code === N.code && Date.now() - m.zeit < 864e5 ? m.stand : ''; } catch { return ''; }
    },
  });
})();
