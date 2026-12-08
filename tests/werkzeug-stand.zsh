#!/bin/zsh
# Werkzeug-Stand ohne Claude (Maintainer 7.12.2026 über director, Morgenbrief-Vorprüfung Grund e): schreibt je Programm
# der Liste unten Version und Prüfsumme (sha256 der Binärdatei) nach ~/halo-nacht/werkzeug-stand.tsv. Weicht Version oder
# Prüfsumme von der letzten Messung des Programms ab und hat das Programm eine belegte macOS-Freigabe (Spalte Ort), steht
# in der Zeile zusätzlich „Berechtigung neu freigeben: <Programm> <alt> -> <neu>, <Ort in den Systemeinstellungen>“; diese
# Zeile löst den Morgenbrief aus (tests/morgenbrief.sh, Vorprüfung e). Programme ohne belegte Freigabe (Ort leer) werden
# nur festgehalten („geändert ohne belegte Freigabe: …“), damit es keine Briefe ohne Handlungsbedarf gibt.
#   zsh tests/werkzeug-stand.zsh      Aufruf im Nachtlauf-Abschluss (nachtlauf.sh werkzeug_abschluss) und nach
#                                     brew upgrade/Installation durch neon (docs/testrechner.md „Werkzeug-Stand“)
# Zeilen (Tab): Zeit mit Zone | Programm | Version | sha256 | Vermerk. Der Vermerk enthält keine Klammern und keine
# Hex-Folgen (der Morgenbrief kürzt beides weg); die Prüfsumme steht nur in Spalte 4. Vermerke: „erste Messung“ (nie eine
# Handlungszeile), „unverändert“, „Berechtigung neu freigeben: …“, „geändert ohne belegte Freigabe: …“, „fehlt: <Pfad>“
# (Version und Prüfsumme „-“; die nächste Messung vergleicht mit der letzten Zeile mit Prüfsumme).
# Ausgabe: eine Zusammenfassung auf stdout (fürs Protokoll), keine Meldung, kein Netz. Ein fehlendes oder unlesbares
# Programm ist ein Vermerk, nie ein Abbruch. Exitcode 1 nur, wenn die Datei nicht beschreibbar ist.
# Proben: HALO_WERKZEUG_STAND (Datei), HALO_NACHT_DIR (Ordner statt ~/halo-nacht), HALO_WERKZEUG_LISTE (eigene Liste,
# Format wie WZ_LISTE, Zeilen mit # werden übersprungen), HALO_JETZT (Zeit der Messung, ISO mit Zone).
emulate -L zsh
setopt extendedglob
path=(~/.local/bin /opt/homebrew/bin /usr/local/bin /Library/Frameworks/Python.framework/Versions/Current/bin $path)

NACHT=${HALO_NACHT_DIR:-$HOME/halo-nacht}
TSV=${HALO_WERKZEUG_STAND:-$NACHT/werkzeug-stand.tsv}
TB=$'\t'
ORT_BH="Systemeinstellungen > Datenschutz & Sicherheit > Bedienungshilfen"
ORT_BA="Systemeinstellungen > Datenschutz & Sicherheit > Bildschirm- & Systemaudioaufnahme"

# Programmliste: Name | Pfad | Art der Version | Ort der belegten Freigabe (leer = nur festhalten, kein Auslöser)
#   Art: flag:<Option> (Programm mit der Option aufrufen), app (Pfad ist ein .app-Bündel: Info.plist und
#   CFBundleExecutable), macos (Systemdatei: Version von macOS)
# Belegt (docs/testrechner.md „halo-zsh“, tests/MAC-MINI.md Abschnitt 6 und „Bildschirmaufnahme“, ~/halo-tour/bildschirmaufnahme.txt):
#   halo-zsh: Bedienungshilfen und Bildschirmaufnahme (Nachtlauf, Wochen-/Doku-Prüfung, Rundgang);
#   /bin/zsh: Bildschirmaufnahme für den Rundgang-LaunchAgent (eingerichtet 5.11.2026).
# Nur festgehalten (keine belegte eigene Freigabe, neon 7.12.2026 „Vorbehalt“): tmux, python3, Thunderbird (der Test braucht
# keine Rechte, Bilder über Marionette), Terminal und sshd-keygen-wrapper (Bildschirmaufnahme nur, wenn der Rundgang von dort
# startet), RustDesk (Fernzugriff des Maintainers). Mit Satz des Maintainers wird ein Ort eingetragen, dann löst es aus.
WZ_LISTE=(
  "halo-zsh|$HOME/.config/halo-spaces/bin/halo-zsh|flag:--version|$ORT_BH und Bildschirm- & Systemaudioaufnahme"
  "zsh|/bin/zsh|flag:--version|$ORT_BA"
  "tmux|tmux|flag:-V|"
  "python3|python3|flag:--version|"
  "Thunderbird|/Applications/Thunderbird.app|app|"
  "Terminal|/System/Applications/Utilities/Terminal.app|app|"
  "sshd-keygen-wrapper|/usr/libexec/sshd-keygen-wrapper|macos|"
  "RustDesk|/Applications/RustDesk.app|app|"
)
if [[ -n $HALO_WERKZEUG_LISTE ]]; then
  WZ_LISTE=()
  [[ -r $HALO_WERKZEUG_LISTE ]] && WZ_LISTE=(${${(f)"$(<$HALO_WERKZEUG_LISTE)"}:#\#*})
fi

jetzt() {
  [[ -n $HALO_JETZT ]] && { print -r -- $HALO_JETZT; return }
  local t=$(date +%Y-%m-%dT%H:%M:%S%z)
  print -r -- "${t[1,-3]}:${t[-2,-1]}"
}
# Befehl mit Frist (5 s, eigene Prozessgruppe, bei Ablauf ganz beendet), damit ein hängendes Programm den Nachtlauf nicht aufhält
mit_frist() {
  if (( $+commands[perl] )); then perl -e '$t = shift; $p = fork; if (!$p) { setpgrp(0, 0); exec @ARGV; exit 127 } $SIG{ALRM} = sub { kill "KILL", -$p; exit 124 }; alarm $t; waitpid($p, 0); exit($? >> 8)' 5 "$@" </dev/null 2>&1
  else "$@" </dev/null 2>&1; fi
}
# Version als kurzes Wort ohne Klammern, Hex-Folgen und Tabs (Vertrag mit der Morgenbrief-Vorprüfung)
sauber() {
  print -r -- "$1" | head -1 | sed -E 's/\([^)]*\)//g; s/\[[^]]*\]//g; s/[0-9A-Fa-f]{7,}//g; s/[[:space:]]+/ /g; s/^ //; s/ $//' | cut -c1-40
}
erstes_zahlwort() { print -r -- "$1" | awk '{ for (i = 1; i <= NF; i++) if ($i ~ /[0-9]/) { print $i; exit } }' }
# setzt BIN (Binärdatei) und VER (Version) oder liefert 1, wenn das Programm fehlt
messen() {   # <Pfad> <Art>
  local p=$1 art=$2 exe roh
  BIN= VER=
  case $art in
    app)
      [[ -d $p ]] || return 1
      exe=$(plutil -extract CFBundleExecutable raw $p/Contents/Info.plist 2>/dev/null)
      BIN=$p/Contents/MacOS/${exe:-${p:t:r}}
      VER=$(plutil -extract CFBundleShortVersionString raw $p/Contents/Info.plist 2>/dev/null) ;;
    macos)
      BIN=$p
      VER="macOS $(sw_vers -productVersion 2>/dev/null)" ;;
    flag:*)
      if [[ $p == */* ]]; then BIN=$p; else BIN=${commands[$p]}; fi
      [[ -n $BIN && -f $BIN ]] && BIN=${BIN:A}
      [[ -n $BIN && -x $BIN ]] || return 1
      roh=$(mit_frist $BIN ${art#flag:})
      VER=$(erstes_zahlwort "$roh") ;;
    *) return 1 ;;
  esac
  [[ -n $BIN && -f $BIN && -r $BIN ]] || return 1
  VER=$(sauber "$VER"); VER=${VER:-?}
  return 0
}

mkdir -p ${TSV:h} 2>/dev/null
if ! { : >> $TSV } 2>/dev/null; then
  print -r -- "Werkzeug-Stand: $TSV nicht beschreibbar, nichts gemessen"
  exit 1
fi

ZEIT=$(jetzt)
typeset -i N=0 GEAENDERT=0 FEHLT=0 ERST=0
HANDLUNG=() NEU=()
for eintrag in $WZ_LISTE; do
  name=${eintrag%%|*}; rest=${eintrag#*|}
  pfad=${rest%%|*}; rest=${rest#*|}
  art=${rest%%|*}; ort=${rest#*|}
  [[ $ort == $rest ]] && ort=
  [[ -n $name && -n $pfad && -n $art ]] || continue
  N+=1
  # letzte Messung mit Prüfsumme (Zeilen mit „fehlt“ zählen nicht)
  alt=$(awk -F'\t' -v n=$name '$2 == n && $4 != "-" && $4 != "" { v = $3; h = $4 } END { if (h != "") print v "\t" h }' $TSV 2>/dev/null)
  alt_ver=${alt%%$TB*} alt_sum=${alt#*$TB}
  if ! messen $pfad $art; then
    FEHLT+=1
    NEU+=("$ZEIT$TB$name$TB-$TB-${TB}fehlt: $pfad")
    continue
  fi
  sum=$(shasum -a 256 $BIN 2>/dev/null | cut -d' ' -f1)
  if [[ -z $sum ]]; then
    FEHLT+=1
    NEU+=("$ZEIT$TB$name$TB-$TB-${TB}fehlt: $BIN nicht lesbar")
    continue
  fi
  # Version nicht lesbar (z. B. Frist abgelaufen), Datei gleich: kein Wechsel
  [[ $VER == '?' && -n $alt && $alt_sum == $sum ]] && VER=$alt_ver
  if [[ -z $alt ]]; then
    ERST+=1; vermerk="erste Messung"
  elif [[ $alt_ver == $VER && $alt_sum == $sum ]]; then
    vermerk="unverändert"
  else
    GEAENDERT+=1
    wechsel="$name $alt_ver -> $VER"
    [[ $alt_ver == $VER ]] && wechsel+=" neue Datei"
    if [[ -n $ort ]]; then
      vermerk="Berechtigung neu freigeben: $wechsel, $ort"
      HANDLUNG+=($vermerk)
    else
      vermerk="geändert ohne belegte Freigabe: $wechsel"
    fi
  fi
  NEU+=("$ZEIT$TB$name$TB$VER$TB$sum$TB$vermerk")
done

[[ -s $TSV ]] || print -r -- "# Zeit${TB}Programm${TB}Version${TB}sha256${TB}Vermerk" >> $TSV
if (( $#NEU )) && ! print -rl -- $NEU >> $TSV 2>/dev/null; then
  print -r -- "Werkzeug-Stand: Schreiben nach $TSV gescheitert"
  exit 1
fi
zusammen="Werkzeug-Stand: $N Programme, $GEAENDERT geändert, $FEHLT fehlt, $ERST erste Messung"
(( $#HANDLUNG )) && zusammen+="; Handlungsbedarf: ${(j:; :)HANDLUNG}"
print -r -- $zusammen
exit 0
