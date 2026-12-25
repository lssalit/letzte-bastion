# Letzte Bastion zusammen

3D-Verteidigungsspiel im Browser für mehrere Spieler, gebaut mit Godot.

Eine Person eröffnet die Runde, die anderen kommen per QR-Code oder Link dazu.

Benutzt [PeerJS](https://peerjs.com) und qrcode-generator (MIT) sowie die Schrift Barlow (SIL OFL).

`index.html` lädt die aktuelle Fassung aus dem höchsten Ordner (`v25/`). Unter den anderen liegen die älteren Fassungen, damit laufende Runden zu Ende gehen können.

Im Ordner `buechsenbande/` liegt ein zweites Spiel: Büchsenbande, Teamkampf mit Blechdosen für bis zu sechs Personen. https://lssalit.github.io/letzte-bastion/buechsenbande/

Im Ordner `vr-test/` liegt ein Versuch für VR-Brillen: vom Turmdach aus mit beiden Händen schießen. Enthält das WebXR Layers Polyfill (Apache-2.0). https://lssalit.github.io/letzte-bastion/vr-test/
