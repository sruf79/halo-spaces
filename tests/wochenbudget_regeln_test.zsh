#!/bin/zsh
# Konsistenz der Regeln vom 8.12.2026 (Maintainer: sechs Vorschläge aus dem Bericht „Mehr Fixes je Release“ als
# Dauerregeln, Wortlaut in ENTSCHEIDUNGEN.md): Zahlen nur an einer Quelle, Satz zu h wörtlich gleich, keine alten
# Regeln (Haiku im Sparmodus, 70–80 %-Vorsicht, Drittel-Reserve, 240 Minuten) mehr in Kraft. Nur Dateien lesen,
# kein Claude, kein Netz.  zsh tests/wochenbudget_regeln_test.zsh → je Prüfung OK/FEHLER, Exitcode 1 bei einem Fehler
emulate -L zsh
R=${0:A:h:h}
FEHLER=0
pruefe() { local n=$1; shift; if eval "$@" >/dev/null 2>&1; then print "OK      $n"; else print "FEHLER  $n"; FEHLER=1; fi }
AM=$R/docs/alltagsmodus.md RK=$R/docs/regelwerk-kontingent.md EN=$R/ENTSCHEIDUNGEN.md NL=$R/tests/nachtlauf-auftrag.md

pruefe "ENTSCHEIDUNGEN.md: Wortlaut vom 8.12.2026 mit allen sechs Punkten" \
  'grep -qF "Ich übernehme die sechs Vorschläge aus ~/halo-berichte/2026-12-08-fable-mehr-fixes.md, als Dauerregeln ab sofort." $EN && grep -qF "6. Meine Wünsche zu Ablauf, Tests und Betrieb kommen nicht mehr aufs Board" $EN'
# Satz zu h: in ENTSCHEIDUNGEN.md und docs/alltagsmodus.md wörtlich gleich
satz() { grep -o '„Jede Woche gilt: Ziel ist 99 % des Wochenkontingents.*nicht behindert.“' <(tr '\n' ' ' < $1 | sed 's/  */ /g') | head -1 }
pruefe "Satz zu h: in ENTSCHEIDUNGEN.md und docs/alltagsmodus.md wörtlich gleich" '[[ -n $(satz $EN) && $(satz $EN) == $(satz $AM) ]]'
pruefe "Satz zu h: Endspurt bis 23:30, ab 98 % nichts Neues, bei 99 % Ende" '[[ $(satz $AM) == *"bis 23:30"*"Ab 98 % startet nichts Neues, bei 99 %"* ]]'
# Zahlen: Nachtanteil in docs/alltagsmodus.md und Kopie in tests/budget.conf passen zusammen (4 × 7); feste Anteile für
# Tagesroutine und Sitzungen samt Reserve entfallen seit 20.12.2026 (Lücke 2), die Werte bleiben nur für den Morgenbrief
pruefe "alltagsmodus: Nachtanteil 4 je Nacht, keine festen Anteile für Tagesroutine und Sitzungen mehr" \
  'grep -qF "| Nachtanteil | rund 4 je Nacht (\`ALLTAG_NACHT\` 28 je Woche" $AM && ! grep -qF "| Tagesroutine | 1 je Tag (7 je Woche) |" $AM && ! grep -qF "| 9 je Tag (63 je Woche) |" $AM && grep -qF "Entfallen am 20.12.2026: die Anteils-Tabelle vom 15.12.2026" $AM'
pruefe "budget.conf passt zur Tabelle (28/7/63/1)" \
  '[[ $(grep -E "^ALLTAG_(NACHT|TAG|SITZUNGEN|RESERVE)=" $R/tests/budget.conf | tr "\n" " ") == "ALLTAG_NACHT=28 ALLTAG_TAG=7 ALLTAG_SITZUNGEN=63 ALLTAG_RESERVE=1 " ]]'
pruefe "Zahlen des Budgets nicht in AGENTS.md und den Stellenkarten (nur Verweis)" \
  '! grep -nE "4 Punkte|1 Punkt am Tag|9 Punkte am Tag|28 je Woche|63 je Woche" $R/AGENTS.md $R/docs/stellen/*.md'
pruefe "AGENTS.md verweist auf „Wochenbudget und Endspurt“ und regelt Wünsche zum Ablauf über termine.txt" \
  'grep -qF "„Wochenbudget und Endspurt“" $R/AGENTS.md && grep -qF "Wünsche des Maintainers zu Ablauf, Tests und Betrieb** kommen nicht aufs Board" $R/AGENTS.md'
# alte Regeln an Ort und Stelle bereinigt
pruefe "Sparmodus: kein Haiku mehr als Modell (alltagsmodus, regelwerk, tagesroutine.sh)" \
  '! grep -nE "Sparmodus Haiku|Haiku im Sparmodus|Haiku nur im Sparmodus|nur .SPAR_MODELL. haiku" $AM $RK && grep -q "MODELL_ROUTINE sonnet" $R/tests/tagesroutine.sh && ! grep -qi "MODELL_ROUTINE haiku" $R/tests/tagesroutine.sh'
pruefe "Nachtlauf-Auftrag: keine 70–80 %-Vorsicht und keine Drittel-Reserve mehr in Kraft" \
  '! grep -nE "grob 70–80 %|grob ein Drittel der Nachtzeit" $NL'
pruefe "Nachtlauf-Auftrag: Testzeit-Vorrang nicht mehr in den Vorranglisten" \
  '! grep -qF "Testzeit-Verkürzung" $NL'
pruefe "Sparmodus-Arbeit: keine Grenze von 240 Minuten mehr" \
  '! grep -nE "SPAR_ARBEIT_MAC_MIN_TAG:-240|S_MIN|240 Min\. je Tag" $R/tests/sparmodus-arbeit.zsh $R/tests/tagesroutine.sh'
# Auswahlregel (Maintainer 20.12.2026): Sparmodus samt Reserve und Rate entfallen; freies Kontingent = Soll am Fensterende − Ist
pruefe "Auswahlregel: keine Sparmodus-Reserve mehr im Skript, freies Kontingent = Soll am Fensterende − Ist" '! grep -q "reserve = min(reserve" $R/tests/tagesroutine.sh && grep -qF "frei_k = soll_ende - woche" $R/tests/tagesroutine.sh'
pruefe "regelwerk-kontingent: Endspurt und Bremse 8a (Anteile) als entfallen vermerkt (20.12.2026)" \
  'grep -qF "| **Endspurt** (entfallen 20.12.2026" $RK && grep -qF "8a. **Anteile des Wochenbudgets** (entfallen 20.12.2026" $RK'
pruefe "Auswahlregel: kein Sparmodus, kein SPAR_MAX_AUFWAND mehr in alltagsmodus, regelwerk und AGENTS.md (außer Verlauf)" \
  '! grep -nE "SPAR_MAX_AUFWAND \(|nie wieder automatisch" $AM $RK $R/AGENTS.md && ! grep -nE "^\| Sparmodus|^### Sparmodus" $AM'
exit $FEHLER
