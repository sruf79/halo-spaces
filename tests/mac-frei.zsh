#!/bin/zsh
# Frei-Prüfung vor jedem eigenen Testlauf der Tagesroutine (Maintainer 9.12.2026: „Vor jedem eigenen Testlauf prüft die
# Tagesroutine, ob der Mac mini frei ist.“, ENTSCHEIDUNGEN.md; Fable-Bericht 9.12.2026 Abschnitt 12 Schritt 2).
# Prüft nur die harten Signale (mac_belegt in lauf-hilfen.zsh: Nachtlauf, Wochen-, Doku-Prüfung, Rundgang, CI auf dem
# Runner, Testlauf, Thunderbird mit Marionette, Ports, Windows-VM, release.sh/publish.sh); eine andere Sitzung, die nur
# im Repo arbeitet, zählt nicht. Kein Claude, kein Netz, ändert nichts.
#   zsh tests/mac-frei.zsh   Ausgabe „frei“ (Exitcode 0) oder „belegt: <Grund>“ (Exitcode 1)
# Zum Proben: HALO_NACHT_DIR (Ordner der Sperrdateien, Standard ~/halo-nacht).
emulate -L zsh
HIER=${0:A:h}
LOG=/dev/null REPO=${HIER:h}
source $HIER/lauf-hilfen.zsh
if g=$(mac_belegt ${HALO_NACHT_DIR:-$HOME/halo-nacht}); then
  print -r -- "belegt: $g"
  exit 1
fi
# Tag-Release hat Vorrang (Maintainer 15.12.2026): ab 12:30 keine neuen langen Läufe am Mac mini, bis der Versuch des Tages gelaufen
# ist oder 15:00 vorbei ist (tag_vorrang in lauf-hilfen.zsh); HALO_JETZT (ISO-Zeit) zum Proben
if g=$(tag_vorrang ${HALO_JETZT_UNIX:-$(date +%s)} ${HALO_NACHT_DIR:-$HOME/halo-nacht}); then
  print -r -- "belegt: $g"
  exit 1
fi
print frei
