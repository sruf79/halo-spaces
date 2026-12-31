# Kopierliste der Sitzungs-Skripte (Repo tests/ → ~/.config/halo-spaces/), gemeinsam genutzt von
# tests/mac-mini-setup.sh (skripte_kopieren, kopiert bzw. --check) und vom Nachtlauf-Abschluss
# (sk_kopien_melden: nur lesen, meldet veraltete oder fehlende Kopien an neon; Maintainer 7.12.2026).
# Paare: Quelle in tests/, Ziel in ~/.config/halo-spaces/ (gleicher Name).
SK_DIR=${SK_DIR:-$HOME/.config/halo-spaces}
SK_PAARE=(mac-remote-control.sh remote-control.sh neon-hook.sh neon-hook.sh
          board.sh board.sh neon-stand.sh neon-stand.sh
          vorpruefung.zsh vorpruefung.zsh github-vorpruefung.sh github-vorpruefung.sh
          ci-runde.zsh ci-runde.zsh issue-abgleich.sh issue-abgleich.sh
          github-komm-waechter.sh github-komm-waechter.sh board-uebergabe.zsh board-uebergabe.zsh
          aufraeumen.sh aufraeumen.sh haeufung.py haeufung.py inaktivitaet.sh inaktivitaet.sh
          bericht-html.py bericht-html.py gh-wdh.zsh gh-wdh.zsh
          ci-wiederholen.sh ci-wiederholen.sh ci-waechter.sh ci-waechter.sh
          board-nummern.zsh board-nummern.zsh komm-abgleich.sh komm-abgleich.sh
          # 24-Stunden-Schleife (Bauplan 20.12.2026 Schritt E, Board O1_J8); eigene Werte des Testrechners (NUR_TAG) stehen
          # in ~/.config/halo-spaces/lauf-lokal.conf, die nie überschrieben wird; zeitfenster-hook.sh nicht: der Hook läuft aus
          # dem Checkout, Hooks bleiben Satz des Maintainers (Befund orga 20.12.2026)
          lauf.sh lauf.sh lauf.conf lauf.conf gruppe-nach-main.zsh gruppe-nach-main.zsh lauf-hilfen.zsh lauf-hilfen.zsh
          stillstand-waechter.sh stillstand-waechter.sh zweig-waechter.sh zweig-waechter.sh
          sitzungen-leeren.sh sitzungen-leeren.sh
          frei-messen.zsh frei-messen.zsh gruppe-waehlen.zsh gruppe-waehlen.zsh
          leitstand-status.zsh leitstand-status.zsh morgenbrief.sh morgenbrief.sh
          # Teile 5–7 (Auswahlregel; die Schleife ruft sie aus ihrem Klon, die alten Läufe aus ~/.config)
          abnahme-je-lauf.zsh abnahme-je-lauf.zsh fehlversuch.zsh fehlversuch.zsh ursachensuche.zsh ursachensuche.zsh
          sparmodus-arbeit.zsh sparmodus-arbeit.zsh sparmodus-luecke.zsh sparmodus-luecke.zsh
          wochen-neustart.zsh wochen-neustart.zsh)
# sk_veraltet <Quellordner> <Zielordner>: Zieldateinamen, die fehlen oder vom Repo abweichen (eine je Zeile)
sk_veraltet() {
  local q z
  for q z in $SK_PAARE; do
    cmp -s $1/$q $2/$z || print -r -- $z
  done
}
# sk_kopien_melden <Quellordner> <Zielordner>: meldet veraltete oder fehlende Kopien per an_neon (kein iPhone),
# bei aktuellen Kopien nichts; nur lesend, nie ein Abbruch (Rückgabe immer 0)
sk_kopien_melden() {
  local liste
  liste=$(sk_veraltet $1 $2 2>/dev/null) || return 0
  [[ -z $liste ]] && return 0
  an_neon "[nachtlauf] Veraltete oder fehlende Kopien in $2 (Repo-Stand tests/ ist neuer): ${(j:, :)${(f)liste}}. Bitte nach Sicherung mit ganzem Unterschied auf den Repo-Stand bringen (tests/mac-mini-setup.sh)." >/dev/null 2>&1
  return 0
}
