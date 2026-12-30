#!/bin/zsh
# Wartet auf den CI-Lauf (test.yml) für einen gepushten Commit und meldet das
# Ergebnis je Job mit Dauer, bei Rot auch die gescheiterten Prüfungen.
# Für Nachtlauf und Wochenprüfung (tests/MAC-MINI.md Abschnitte 13 und 15): ein
# Aufruf wartet höchstens <minuten>, dann wieder aufrufen, bis der Lauf fertig ist.
#   tests/ci-warten.sh [<commit>] [<minuten>]     Standard: HEAD, 9 Minuten
#   tests/ci-warten.sh --windows [<commit>] [<minuten>]
#     wartet statt auf den Push-Lauf auf den letzten Lauf von Hand zum Commit (der Nachtlauf startet
#     ihn mit `gh workflow run test.yml -f ziel=windows --ref main`, Job windows läuft nicht mehr bei
#     Push); das Ergebnis richtet sich nur nach dem Job windows (windows-github zählt nicht)
#   tests/ci-warten.sh --gezielt [<commit>] [<minuten>]
#     gezielte Reparaturrunde (docs/release.md, Plan Prüfzeit Nr. 3): wartet auf den letzten Lauf von Hand zum Commit
#     (gh workflow run test.yml -f ziel=mac-windows -f only=<Ausdruck> --ref main); grün nur, wenn darin die Jobs mac
#     und windows gelaufen und grün sind. Ob es die richtigen Prüfungen waren, prüft release.sh (tests/gezielte_runde.py)
# Frühmeldung (Schalter, Standard aus: nur mit der Datei ~/halo-nacht/fruehmeldung-an; ohne sie wie früher Rot erst nach
# Ende des Laufs): Rot schon, solange der Lauf noch läuft – sobald ein Job oder ein Schritt (z. B. „Test hell (Teil 2/3)“)
# gescheitert ist oder halo_test.py auf neon eine FEHLER-Zeile in ~/halo-nacht/ci-laufend-<Lauf>-<Versuch>.log
# geschrieben hat (die Datei wird alle 10 s gelesen, GitHub jede Minute). Einmal je Lauf und Versuch (Marke
# ci-laufend-<Lauf>-<Versuch>.gemeldet): ein erneuter Aufruf wartet wie sonst aufs Ende (Exitcode 2, dann Ergebnis).
# Der Lauf selbst läuft zu Ende (bis dahin keine eigenen Testläufe auf neon, Runner.Worker).
# HALO_CI_WARTEN_PFAD: Ordner vor allen anderen im Suchpfad (nur für den Logik-Test, nachgebautes gh)
# Exitcode: 0 grün (oder kein Lauf nötig, tests/ci-noetig.sh), 1 rot (auch Frühmeldung), 2 läuft noch, 3 abgebrochen, 4 kein Lauf zum Commit
emulate -L zsh
path=(${HALO_CI_WARTEN_PFAD:+$HALO_CI_WARTEN_PFAD} /opt/homebrew/bin /usr/local/bin $path)
R=sruf79/halo-spaces
EVENT=push WINDOWS= GEZIELT=
[[ $1 == --windows ]] && { WINDOWS=1 EVENT=workflow_dispatch; shift }
[[ $1 == --gezielt ]] && { GEZIELT=1 EVENT=workflow_dispatch; shift }
SHA=$(git -C ${0:A:h:h} rev-parse ${1:-HEAD} 2>/dev/null) || { print -u2 "Unbekannter Commit: $1"; exit 4 }
MIN=${2:-9}
BIS=$(( $(date +%s) + MIN * 60 ))

# Jobs mit Ergebnis und Dauer (Minuten), z. B. „  mac: success, 32 Min.“
jobs_zeilen() {
  gh run view $1 -R $R --json jobs --jq '.jobs[] | "  \(.name): \(if .status == "completed" then .conclusion else .status end)" +
    (if .status == "completed" and .startedAt and .completedAt then ", \((((.completedAt | fromdate) - (.startedAt | fromdate)) / 60 | floor)) Min." else "" end)'
}

NACHT=~/halo-nacht
FRUEH_AN=; [[ -e $NACHT/fruehmeldung-an ]] && FRUEH_AN=1
[[ -d $NACHT ]] && find $NACHT -maxdepth 1 -name 'ci-laufend-*' -mtime +7 -delete 2>/dev/null

# Frühmeldung: Rot melden, obwohl der Lauf noch läuft, und mit Exitcode 1 enden ($1 Ursache)
frueh_rot() {
  [[ -z $FRUEH_AN || -e ${FRUEH%.log}.gemeldet ]] && return 0  # Schalter aus oder schon gemeldet: aufs Ende warten
  : > ${FRUEH%.log}.gemeldet
  [[ -n $WINDOWS ]] && print -n "Windows-"
  print "CI-Lauf $RUN für ${SHA:0:7}: rot (Frühmeldung: $1; der Lauf läuft noch zu Ende, bis dahin keine eigenen Testläufe auf neon) (https://github.com/$R/actions/runs/$RUN)"
  jobs_zeilen $RUN
  if [[ -s $FRUEH ]]; then
    print "Erste FEHLER-Zeilen (neon, $FRUEH):"
    head -20 $FRUEH | cut -c1-240 | sed 's/^/  /'
  fi
  local J
  for J in ${(f)GESCHEITERT}; do  # schon beendete rote Jobs (z. B. Linux auf GitHub): ihre FEHLER-Zeilen
    [[ $J == *" (läuft)" ]] && continue  # Protokoll eines laufenden Jobs gibt es erst an seinem Ende
    gh run view -R $R --job ${J%% *} --log 2>/dev/null | grep -a 'FEHLER  ' \
      | sed -E 's/^([^	]*)	[^	]*	[^ ]* FEHLER  (.*)$/  \1: \2/' | cut -c1-220 | head -10
  done
  exit 1
}

RUN= VERSUCH= FRUEH= GH_NAECHST=0
while true; do
  if (( $(date +%s) >= GH_NAECHST )); then
    GH_NAECHST=$(( $(date +%s) + 60 ))
    [[ -z $RUN ]] && RUN=$(gh run list -R $R -w test.yml -c $SHA -e $EVENT -L 1 --json databaseId --jq '.[0].databaseId // empty' 2>/dev/null)
    if [[ -n $RUN ]]; then
      INFO=$(gh run view $RUN -R $R --json status,conclusion,createdAt,updatedAt,attempt \
        --jq '"\(.status) \(.conclusion) \((((.updatedAt | fromdate) - (.createdAt | fromdate)) / 60 | floor)) \(.attempt)"' 2>/dev/null)
      [[ ${INFO%% *} == completed ]] && break
      [[ -n $INFO ]] && VERSUCH=${INFO##* } && FRUEH=$NACHT/ci-laufend-$RUN-$VERSUCH.log
      # gescheiterte Jobs bzw. Schritte des laufenden Versuchs („<Job-ID> <Name>“; mit --windows nur der Job windows),
      # nur mit eingeschalteter Frühmeldung und noch nicht gemeldet
      if [[ -n $FRUEH_AN && -n $FRUEH && ! -e ${FRUEH%.log}.gemeldet ]]; then
        GESCHEITERT=$(NUR_WINDOWS=$WINDOWS gh run view $RUN -R $R --json jobs --jq '.jobs[]
            | select(env.NUR_WINDOWS == "" or .name == "windows")
            | select(.conclusion == "failure" or any(.steps[]?; .conclusion == "failure"))
            | "\(.databaseId) \(.name)\(if .status == "completed" then "" else " (läuft)" end)"' 2>/dev/null)
        [[ -n $GESCHEITERT ]] && frueh_rot "gescheitert: ${(j:, :)${(f)GESCHEITERT}#* }"
      fi
    fi
    if [[ -z $RUN && -z $WINDOWS && -z $GEZIELT ]]; then
      # Kein Lauf, weil seit dem letzten grün getesteten Stand nichts Thunderbird direkt
      # betrifft (paths in test.yml, tests/ci-noetig.sh)? Dann gibt es nichts abzuwarten.
      BASIS=""
      for B in $(gh run list -R $R -w test.yml -b main -e push -s success -L 30 --json headSha --jq '.[].headSha' 2>/dev/null); do
        [[ $B != $SHA ]] && git -C ${0:A:h:h} merge-base --is-ancestor $B $SHA 2>/dev/null && { BASIS=$B; break }
      done
      if [[ -n $BASIS ]] && ! $(dirname $0)/ci-noetig.sh $BASIS $SHA; then
        print "Kein CI-Lauf nötig für ${SHA:0:7}: seit ${BASIS:0:7} nichts geändert, was Thunderbird direkt betrifft"
        exit 0
      fi
    fi
  fi
  [[ -n $FRUEH && -s $FRUEH ]] && frueh_rot "FEHLER-Zeile auf neon"
  if (( $(date +%s) >= BIS )); then
    if [[ -z $RUN ]]; then
      if [[ -n $GEZIELT ]]; then
        print "Kein Lauf von Hand (gezielte Reparaturrunde) für ${SHA:0:7} gefunden (gh workflow run test.yml -f ziel=mac-windows -f only=… --ref main gestartet? Läufe erscheinen nach einigen Sekunden)"
      elif [[ -n $WINDOWS ]]; then
        print "Kein Windows-Lauf von Hand für ${SHA:0:7} gefunden (gh workflow run test.yml -f ziel=windows --ref main gestartet? Läufe erscheinen nach einigen Sekunden)"
      else
        print "Kein CI-Lauf für ${SHA:0:7} gefunden (gepusht? Läufe erscheinen nach einigen Sekunden)"
      fi
      exit 4
    fi
    print "CI-Lauf $RUN für ${SHA:0:7} läuft noch (https://github.com/$R/actions/runs/$RUN):"
    jobs_zeilen $RUN
    exit 2
  fi
  sleep 10
done

read -r _ ERGEBNIS DAUER _ <<< $INFO
case $ERGEBNIS in
  success)   T=grün RC=0 ;;
  failure)   T=rot RC=1 ;;
  cancelled) T=abgebrochen RC=3 ;;
  *)         T=$ERGEBNIS RC=1 ;;
esac
if [[ -n $WINDOWS ]]; then
  # nur der Job windows zählt; ohne ihn (anderes ziel, nur Teil der Prüfungen) kein Grün
  W=$(gh run view $RUN -R $R --json jobs --jq '(if any(.jobs[]; .name == "changes" and any(.steps[]?; .name == "Nur Teil der Prüfungen" and .conclusion == "success")) then "teil" else ([.jobs[] | select(.name == "windows") | .conclusion][0] // "fehlt") end)' 2>/dev/null)
  case $W in
    success)   T=grün RC=0 ;;
    cancelled) T=abgebrochen RC=3 ;;
    teil)      T="nicht vollständig (nur Teil der Prüfungen)" RC=1 ;;
    *)         T="rot (Job windows: $W)" RC=1 ;;
  esac
  print -n "Windows-"
elif [[ -n $GEZIELT ]]; then
  # gezielte Reparaturrunde: mac und windows müssen gelaufen und grün sein
  MW=$(gh run view $RUN -R $R --json jobs --jq '[([.jobs[] | select(.name == "mac") | .conclusion][0] // "fehlt"), ([.jobs[] | select(.name == "windows") | .conclusion][0] // "fehlt")] | join(" ")' 2>/dev/null)
  case $MW in
    "success success") T=grün RC=0 ;;
    *cancelled*)       T=abgebrochen RC=3 ;;
    *)                 T="rot (Jobs mac, windows: ${MW:-nicht lesbar})" RC=1 ;;
  esac
  print -n "Gezielter "
fi
print "CI-Lauf $RUN für ${SHA:0:7}: $T nach $DAUER Min. (https://github.com/$R/actions/runs/$RUN)"
jobs_zeilen $RUN
# Fehlerkonsole/-protokoll: nie Rot, nur zur Kenntnis (den Bug trägt der CI-Wächter ein; AGENTS.md „Bauen und testen“).
# Vollständig und eindeutig, weil der Nachtlauf daran „behoben“ prüft: je Meldung einmal mit allen Jobs, ausdrücklich
# „keine Meldungen“ bzw. „nicht lesbar“, und ob mac dunkel lief
if (( RC != 4 )); then
  DUNKEL=$(gh run view $RUN -R $R --json jobs --jq '[.jobs[] | select(.name == "mac") | [.steps[]? | select(.name | startswith("Test dunkel")) | .conclusion] | if length == 0 then null elif all(. == "success") then "success" elif any(. == "failure" or . == "cancelled" or . == "timed_out") then (map(select(. == "failure" or . == "cancelled" or . == "timed_out"))[0]) elif all(. == "skipped") then "skipped" else (map(select(. != "success"))[0] // "unbekannt") end][0] // "kein Job mac"' 2>/dev/null)
  if KLOG=$(gh run view $RUN -R $R --log 2>/dev/null); then
    # Schlüssel wie im CI-Wächter (konsole_zeilen, Board K2i5c): ohne „N× “, ohne „ – während …“, Konsole ohne „ (Datei:Zeile)“,
    # Protokoll ohne „ @ …“; je Schlüssel alle Jobs, alle Prüfungen und „dunkel“. Zeilen der Wiederholung („WDH   KONSOLE …“,
    # halo_test.py) zählen mit.
    KONSOLE=$(print -r -- $KLOG | grep -aE 'KONSOLE  |PROTOKOLL  ' \
      | sed -E 's/^([^	]*)	[^	]*	[^ ]* (WDH +)?(KONSOLE|PROTOKOLL)  (.*)$/\3  \4	\1/' \
      | sed -E '/^PROTOKOLL  /s/ @ [^ 	]+//g' \
      | awk -F'\t' '{
          t = $1; w = ""; d = 0; s = " – während "
          if (match(t, /^(KONSOLE|PROTOKOLL)  [0-9]+× /)) t = (t ~ /^KONSOLE/ ? "KONSOLE  " : "PROTOKOLL  ") substr(t, RLENGTH + 1)
          i = index(t, s); if (i) { w = substr(t, i + length(s)); t = substr(t, 1, i - 1) }
          if (w ~ / · dunkel$/) { d = 1; sub(/ · dunkel$/, "", w) }
          sub(/ und [0-9]+ weiteren$/, "", w)
          if (t ~ /^KONSOLE  /) sub(/ \([^()]*\)$/, "", t)
          if (!(t in j)) { o[++n] = t; j[t] = $2 } else if (index(", " j[t] ", ", ", " $2 ", ") == 0) j[t] = j[t] ", " $2
          if (d) dk[t] = 1
          m = split(w, ps, "; "); for (k = 1; k <= m; k++) if (ps[k] != "" && index("; " p[t] "; ", "; " ps[k] "; ") == 0) p[t] = (p[t] == "" ? "" : p[t] "; ") ps[k]
        }
        END { for (i = 1; i <= n; i++) print "  " o[i] "  [" j[o[i]] (dk[o[i]] ? ", auch dunkel" : "") (p[o[i]] != "" ? "; während " p[o[i]] : "") "]" }')
    if [[ -n $KONSOLE ]]; then
      print "Fehlerkonsole/-protokoll (nur Warnung, kein Rot – der CI-Wächter trägt sie als Bug ein; mac dunkel: $DUNKEL):"
      print -r -- $KONSOLE
    else
      print "Fehlerkonsole/-protokoll: keine Meldungen (mac dunkel: $DUNKEL)"
    fi
  else
    print "Fehlerkonsole/-protokoll: Protokoll des Laufs nicht lesbar – „behoben“ lässt sich damit nicht prüfen"
  fi
fi
if (( RC == 1 )); then
  print "Gescheiterte Prüfungen (Details: gh run view $RUN -R $R --log-failed):"
  gh run view $RUN -R $R --log-failed 2>/dev/null | grep -a 'FEHLER  ' \
    | sed -E 's/^([^	]*)	[^	]*	[^ ]* FEHLER  (.*)$/  \1: \2/' | cut -c1-220 | head -20
fi
exit $RC
