# Nacht-Commits sichern (Maintainer 12.12.2026 über director: „ja“): Der Nachtlauf committet auf dem lokalen main von
# ~/halo-spaces und pusht wegen der Push-Sperre 01:30–09:00 nicht; was dort liegen bleibt, blockiert das Vorspulen.
# Am Ende des Laufs (auch bei Abbruch) schiebt nacht_sichern solche Commits als Zweig pruef/nacht-<datum>-<kurzhash> nach
# origin (der Zeitfenster-Hook lässt genau diese Zweige zu, nie main) und setzt das lokale main auf origin/main zurück,
# aber nur nach Beleg (Zweig enthält die Spitze), bei sauberer Arbeitskopie und auf main. Sonst bleibt alles liegen
# und eine Meldung geht ins Protokoll und in die Übergabe (Zeile „Nacht-Commit gesichert: …“, vom Morgenbrief gelesen).
# Zusätzlich steht dort die Zeile „Sicherungszweig noch nicht in main: <Zweig>, <Anzahl> Commits“; verworfen wird nie
# ohne Sicherung UND Push (Maintainer 13.12.2026 über director).
# Gebraucht wird log() (Zeile ins Protokoll); sonst keine Abhängigkeit. Aufruf:
#   nacht_sichern <repo> <übergabe-datei> <datum>
nacht_sichern() {
  emulate -L zsh
  local repo=$1 ueb=$2 datum=$3 spitze vorn zweig titel id aktuell zeile
  [[ -d $repo/.git || -f $repo/.git ]] || return 0
  git -C $repo fetch -q origin 2>/dev/null || { log "Nacht sichern: fetch scheiterte – nichts getan"; return 0 }
  git -C $repo rev-parse -q --verify origin/main >/dev/null 2>&1 || return 0
  vorn=$(git -C $repo rev-list origin/main..main 2>/dev/null)
  [[ -n $vorn ]] || return 0
  spitze=$(git -C $repo rev-parse main) || return 0
  zweig=pruef/nacht-$datum-${spitze[1,8]}
  titel=$(git -C $repo log -1 --format=%s main)
  id=$(git -C $repo log --format=%s origin/main..main | sed -nE 's/.*\(([A-Za-z0-9]{5})\).*/\1/p' | head -1)
  if ! git -C $repo push -q origin main:refs/heads/$zweig 2>/dev/null; then
    zeile="- Nacht-Commit NICHT gesichert (Push nach $zweig scheiterte): $titel, ${id:-–}"
    log "Nacht sichern: Push nach $zweig scheiterte, main bleibt liegen"
    print -r -- $zeile >> $ueb; return 0
  fi
  zeile="- Nacht-Commit gesichert: $zweig, $titel, ${id:-–}"
  git -C $repo fetch -q origin 2>/dev/null
  aktuell=$(git -C $repo branch --show-current 2>/dev/null)
  if [[ $aktuell != main ]]; then
    zeile+=" (lokales main nicht zurückgesetzt: Zweig ist $aktuell)"
  elif [[ -n $(git -C $repo status --porcelain 2>/dev/null) ]]; then
    zeile+=" (lokales main nicht zurückgesetzt: Arbeitskopie nicht sauber)"
  elif ! git -C $repo branch -r --contains $spitze 2>/dev/null | grep -qE "^[[:space:]]*origin/$zweig\$"; then
    zeile+=" (lokales main nicht zurückgesetzt: Beleg auf origin fehlt)"
  else
    git -C $repo reset -q --hard origin/main && zeile+=" (lokales main auf origin/main gesetzt)" \
      || zeile+=" (lokales main nicht zurückgesetzt: reset scheiterte)"
  fi
  # Der Sicherungszweig ist noch nicht in main (Vorfall 13.12.2026, Merge 242e0890): als eigener Punkt in die Übergabe, damit
  # der Zweig-Wächter (tests/zweig-waechter.sh) und der nächste Nachtlauf (Schritt 0 b) ihn aufgreifen
  print -r -- "- Sicherungszweig noch nicht in main: $zweig, $(print -r -- $vorn | wc -l | tr -d ' ') Commits" >> $ueb
  log "Nacht sichern: ${zeile#- }"
  print -r -- $zeile >> $ueb
}
