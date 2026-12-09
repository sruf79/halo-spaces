#!/bin/zsh
# Release unter Tage nach fehlgeschlagenem Nachtlauf (Maintainer 15.11.2026, ENTSCHEIDUNGEN.md „Director entscheidet
# nach fehlgeschlagenem Nachtlauf selbst über ein Release unter Tage“). Einziger Weg, auf dem die Tagesroutine
# veröffentlichen darf; der Director entscheidet vorher, ob es sich lohnt (tests/tagesroutine-auftrag.md,
# docs/release.md „Release unter Tage“). Das Skript erzwingt die unveränderten Bedingungen und ruft dann
# NUR_CI=1 ./release.sh <version> und ./publish.sh <version> <notizen> auf – nie SKIP_TESTS, nie eine Marke von Hand.
#   tests/release-unter-tage.sh --pruefen <version> <notizen>   nur die Bedingungen prüfen, nichts ändern
#   tests/release-unter-tage.sh <version> <notizen>             prüfen, dann release.sh und publish.sh
#   tests/release-unter-tage.sh --volldampf [--pruefen] <version> <notizen>
#     Volldampf (Maintainer 17.11.2026, Wortlaut in ENTSCHEIDUNGEN.md: „volldampf bedeutet maximale produktivität …
#     das betrifft … die anzahl der releases, einfach alles.“): nur bei aktiver Volldampf-Zeile (volldampf_aktiv);
#     dann entfallen „letzter Nachtlauf ohne Release“ und „höchstens ein Release pro Tag“. Alles andere unverändert.
#     Aufruf von tests/zwischen-release.zsh nach Push und grüner CI samt Windows.
#   tests/release-unter-tage.sh --tag [--director-fehler <Grund>] [--pruefen] <version> <notizen>
#     Tag-Release (ab 2026-12-10 dauerhaft und täglich, Probe 3.–9.12.2026, docs/release.md „Tag-Release“ Punkte 1–8; Fable 30.11.2026 im Auftrag des
#     Maintainers, Schalter freigegeben 1.12.2026). Statt „letzter Nachtlauf ohne Release“ und „heute noch kein Release“:
#     ab 2026-12-10 dauerhaft, täglich (Maintainer 9.12.2026), Beginn 13:00 bis 15:00 (wer wegen „belegt“ wartet, ruft erneut auf),
#     heute noch kein Release am Tag (Tag ab 09:00 = Release unter Tage oder Tag-Release; höchstens zwei je Tag),
#     Woche höchstens 10 Punkte über dem Soll, Stand von origin/main schon um 13:00 auf main mit grünem Push-Lauf samt
#     Mac, mindestens 3 Commits mit Produktcode (extension/, chrome/) seit dem letzten Release – weniger nur mit
#     --director-fehler <Grund> (Fehler nach „Release am Tag: Kriterien“ 1–4). Danach Windows-Lauf zum Stand starten
#     (einmal wiederholt), NUR_CI=1 ./release.sh, ./publish.sh nur vor 16:00. Alles andere wie unten.
#   tests/release-unter-tage.sh --tag --vorab
#     Vorprüfung der Tagesroutine ohne Sprachmodell (tests/tagesroutine.sh, ab 13:00): alle Bedingungen des Tag-Release
#     außer Version, README und Notizdatei (die schreibt erst die Runde); ändert nichts, veröffentlicht nie.
# Bedingungen (eine nicht erfüllt: „ABBRUCH: <Grund>“, Exitcode 1, nichts veröffentlicht):
#   - 09:00 bis 22:00 Wiener Zeit, mit --volldampf bis 24:00 (nie in der Push-Sperre 01:30–09:00)
#   - tests/release-nachtlauf-gescheitert.sh meldet „ja“ (letzter Nachtlauf ohne Release)
#   - heute noch kein Release (höchstens ein reguläres Release pro Tag)
#   - kein CI-Lauf (Runner.Worker), kein Testlauf, keine andere Sitzung am Repo, kein Nachtlauf (belegt())
#   - Zweig main, nichts Ungespeichertes, origin/main in main enthalten und die lokalen Commits darüber ohne
#     Thunderbird-Änderung (nur README, Doku – sonst würde publish.sh Ungeprüftes mitschieben)
#   - Version x.y.z höher als das letzte Release, Tag noch frei, „What's new in x.y.z“ im README (eigener Commit),
#     englische Notizdatei vorhanden
# Danach release.sh mit NUR_CI=1: ohne vollständig grüne CI samt Windows keine Marke, kein Release.
# „Belegt“ übergeht nur die aufrufende Claude-Sitzung selbst (belegt --ohne-aufrufer, belegt über den Prozessbaum,
# tests/lauf-hilfen.zsh aufrufende_sitzung; Freigabe des Maintainers 1.12.2026), fremde Sitzungen und Prozesse nicht.
# Zum Proben: HALO_JETZT=HHMM, HALO_HEUTE=JJJJ-MM-TT, HALO_VOLLDAMPF_JETZT=<ISO-Zeit> (Uhr für volldampf_aktiv), HALO_BERICHTE, HALO_GESCHEITERT=<Zeile statt des Skripts>, HALO_BELEGT=<Grund|leer>,
# beim Tag-Release HALO_TAG_KONTINGENT=„<Woche %> <Soll %>“ (oder „-“ = unlesbar), HALO_TAG_CI=„<conclusion> <createdAt ISO> <mac|->“.
emulate -L zsh
export TZ=Europe/Vienna
HIER=${0:A:h}
REPO=${HALO_REPO:-${HIER:h}}
PRUEFEN= VOLLDAMPF= TAGREL= DFEHLER= VORAB=
while [[ $1 == --* ]]; do
  case $1 in
    (--volldampf) VOLLDAMPF=1; shift ;;
    (--tag) TAGREL=1; shift ;;
    (--director-fehler) DFEHLER=$2; shift 2 ;;
    (--pruefen) PRUEFEN=1; shift ;;
    (--vorab) VORAB=1 PRUEFEN=1; shift ;;
    (*) break ;;
  esac
done
VERSION=$1 NOTIZEN=$2
abbruch() { print -r -- "ABBRUCH: $1 – ${TAGREL:+kein Tag-Release}${TAGREL:-kein Release unter Tage}"; exit 1 }
[[ -n $VORAB && -z $TAGREL ]] && { print -u2 -- "--vorab nur mit --tag"; exit 2 }
[[ -n $VORAB || ( -n $VERSION && -n $NOTIZEN ) ]] || { print -u2 "Aufruf: ${0:t} [--volldampf | --tag [--director-fehler <Grund>]] [--pruefen] <version> <notizen.md> | --tag --vorab"; exit 2 }
[[ -n $TAGREL && -n $VOLLDAMPF ]] && abbruch "--tag und --volldampf schließen sich aus (Volldampf bleibt, wie er ist)"
[[ -n $DFEHLER && -z $TAGREL ]] && abbruch "--director-fehler nur mit --tag"
cd $REPO || abbruch "kein Checkout unter $REPO"

# Uhrzeit
# Volldampf bis 24:00: der Zwischen-Release-Wächter beginnt Pushes bis 22:30, Push-Lauf und Windows brauchen danach bis
# gut eine Stunde („Release vor 01:00“); mit 22:00 scheiterte jeder Push nach etwa 20:45 hier, nachdem er schon auf main war (18.11.2026)
J=${HALO_JETZT:-$(date +%H%M)}; J=$((10#$J))
HEUTE=${HALO_HEUTE:-$(date +%F)} BER=${HALO_BERICHTE:-$HOME/halo-berichte}
ausnahme_ok() { [[ $HALO_TAGREL_AUSNAHME == 2026-12-09 && $HEUTE == 2026-12-09 ]] && (( $1 < 2230 )) }   # <HHMM>
# Tag-Release veröffentlicht spätestens 16:00; gleiche Uhr wie die Prüfung 13:00 bis 15:00 ($J, HALO_JETZT sonst echte Uhr)
tagrel_ende_pruefen() {
  [[ -n $TAGREL ]] || return 0
  if ausnahme_ok $J; then print -r -- "AUSNAHME 9.12.2026 genutzt: Grenze 16:00 übergangen"
  elif (( J >= 1600 )); then abbruch "nach 16:00 – Tag-Release fällt heute aus (die Marke bleibt, der Nachtlauf veröffentlicht)"
  fi
}
if [[ -n $TAGREL ]]; then
  # Tag-Release gilt ab 2026-12-10 dauerhaft und täglich (Maintainer 9.12.2026); vor der Probe (bis 2026-12-02) inaktiv
  [[ $HEUTE > 2026-12-02 ]] || abbruch "Tag-Release erst ab 2026-12-03 (heute $HEUTE)"
  # Prüfung um 13:00, Warten auf einen belegten Mac mini längstens bis 15:00 (Punkt 3)
  # Einmalige Ausnahme 9.12.2026 (Maintainer): nur die Zeitprüfungen entfallen, nur mit HALO_TAGREL_AUSNAHME=2026-12-09, nur an diesem Tag, nur vor 22:30
  if ausnahme_ok $J; then
    print -r -- "AUSNAHME 9.12.2026 genutzt: Zeitprüfung 13:00 bis 15:00 übergangen (jetzt $(printf %04d $J))"
  else
    (( J >= 1300 && J <= 1500 )) || abbruch "Tag-Release nur zwischen 13:00 und 15:00 (jetzt $(printf %04d $J))"
  fi
elif [[ -n $VOLLDAMPF ]]; then
  (( J >= 900 )) || abbruch "nur zwischen 09:00 und 24:00 (Volldampf; jetzt $(printf %04d $J))"
else
  (( J >= 900 && J < 2200 )) || abbruch "nur zwischen 09:00 und 22:00 (jetzt $(printf %04d $J))"
fi
if [[ -n $TAGREL ]]; then
  # Kontingent (Punkt 7): Woche höchstens 10 Punkte über der Sollkurve (wochen_soll, wie die Tagesroutine); unlesbar = aus
  if [[ -n ${HALO_TAG_KONTINGENT+x} ]]; then KW=(${=HALO_TAG_KONTINGENT})
  else
    KW=($(LOG=/dev/null; source $HIER/lauf-hilfen.zsh; zsh $HIER/kontingent.sh >/dev/null 2>&1
          w=$(volldampf_woche_gespeichert) && s=$(wochen_soll) && print -r -- $w ${${=s}[2]}))
  fi
  [[ $KW[1] == <-> && $KW[2] == <->(|.<->) ]] || abbruch "Kontingent nicht lesbar"
  A=$(( KW[1] - KW[2] ))
  (( A <= 10 )) || abbruch "Kontingent: Woche $KW[1] % liegt $(printf %.0f $A) Punkte über dem Soll $KW[2] % (höchstens 10)"
  G="Tag-Release, Woche $KW[1] % bei Soll $KW[2] %"
elif [[ -n $VOLLDAMPF ]]; then
  # Volldampf: nur mit aktiver Zeile in ~/halo-nacht/volldampf.txt (pausiert beim Wochenlimit = normale Regeln bis zum freien Reset)
  # HALO_JETZT ist hier HHMM; die Volldampf-Uhr (ISO) nur zum Proben über HALO_VOLLDAMPF_JETZT
  G=$(LOG=/dev/null; source $HIER/lauf-hilfen.zsh; HALO_JETZT=${HALO_VOLLDAMPF_JETZT:-} volldampf_aktiv) || abbruch "Volldampf nicht aktiv (--volldampf nur mit Volldampf-Zeile)"
  G="Volldampf $G"
else
  # letzter Nachtlauf ohne Release?
  G=${HALO_GESCHEITERT:-$(zsh $HIER/release-nachtlauf-gescheitert.sh)}
  [[ $G == ja* ]] || abbruch "letzter Nachtlauf nicht ohne Release ($G)"
  # höchstens ein Release pro Tag (im Volldampf nicht)
  R=($BER/$HEUTE-halo.spaces-*.md(N))
  (( $#R )) && abbruch "heute schon ein Release (${R[1]:t})"
fi
# belegt? (CI, Testlauf, andere Sitzung, Ungespeichertes, release.sh/publish.sh; dazu der Nachtlauf)
if [[ -n ${HALO_BELEGT+x} ]]; then GR=$HALO_BELEGT
else
  LOG=/dev/null; source $HIER/lauf-hilfen.zsh
  # vorher verwaiste Test-Thunderbird beenden (Umbau P2 K2, Satz P2 des Maintainers 25.11.2026); tut nichts, solange ein
  # Testlauf oder die CI läuft, Protokoll ~/halo-nacht/aufraeumen-testprozesse.log
  verwaiste_tb_beenden >/dev/null
  GR=$(belegt --ohne-aufrufer) || GR=
  [[ -z $GR && -e $HOME/halo-nacht/lauf.lock ]] && kill -0 $(<$HOME/halo-nacht/lauf.lock) 2>/dev/null && GR="Nachtlauf läuft"
fi
[[ -z $GR ]] || abbruch "neon belegt: $GR"
git fetch -q --tags origin main 2>/dev/null || abbruch "git fetch gescheitert"
LETZT=$(git tag -l 'v[0-9]*' --sort=-v:refname | head -1)
[[ -n $LETZT ]] || abbruch "kein Release-Tag gefunden"
if [[ -n $TAGREL ]]; then
  # höchstens zwei am Tag, und Tag-Release und Release unter Tage schließen sich aus: ein Release heute ab 09:00 ist eines am Tag
  N=0
  for t in $(git tag -l 'v[0-9]*' --sort=-v:refname | head -10); do
    z=$(git log -1 --format=%cd --date=format-local:'%F %H%M' $t)
    [[ ${z% *} == $HEUTE ]] || continue
    N=$((N + 1))
    (( 10#${z#* } >= 900 )) && abbruch "heute gab es schon ein Release am Tag ($t, ${z#* })"
  done
  (( N < 2 )) || abbruch "heute schon zwei Releases"
else
  [[ -z $VOLLDAMPF && $(git log -1 --format=%cd --date=format-local:%F $LETZT) == $HEUTE ]] && abbruch "heute schon ein Release ($LETZT)"
fi
# Stand: main, sauber, origin/main enthalten, darüber nur Commits ohne Thunderbird-Änderung
# im Volldampf auch der Worktree-Zweig des Wächters (Upstream origin/main, tests/zwischen-schleife.zsh)
# mit HALO_RELEASE_WORKTREE=1 (tests/release-worktree.zsh, Umbau P5) ein eigener Worktree auf origin/main statt main
if [[ $HALO_RELEASE_WORKTREE == 1 ]]; then
  RW=$(zsh tests/release-worktree.zsh pruefen) || abbruch "${RW#ABBRUCH: }"
else
  [[ $(git rev-parse --abbrev-ref HEAD) == main || ( -n $VOLLDAMPF && $(git rev-parse --abbrev-ref @{upstream} 2>/dev/null) == origin/main ) ]] \
    || abbruch "nicht auf Zweig main"
fi
[[ -z $(git status --porcelain --untracked-files=no) ]] || abbruch "ungespeicherte Änderungen im Repo"
git merge-base --is-ancestor origin/main HEAD || abbruch "origin/main ist nicht in main enthalten (erst abgleichen)"
zsh tests/ci-noetig.sh origin/main HEAD && abbruch "lokale Commits über origin/main ändern Thunderbird (ungeprüft, der Nachtlauf nimmt sie mit)"
# Version, README, Notizen (nicht in der Vorprüfung --vorab: die schreibt erst die Runde)
[[ -z $VORAB ]] && {
[[ $VERSION == <->.<->.<-> ]] || abbruch "Version „$VERSION“ ist nicht x.y.z"
[[ $(print -l ${LETZT#v} $VERSION | sort -V | tail -1) == $VERSION && v$VERSION != $LETZT ]] || abbruch "Version $VERSION nicht höher als $LETZT"
git rev-parse -q --verify "v$VERSION" >/dev/null && abbruch "Tag v$VERSION gibt es schon"
git show HEAD:README.md | grep -qF "What's new in $VERSION" || abbruch "README ohne „What's new in $VERSION“ (eigener Commit „README: Versionshinweise $VERSION“)"
[[ -s $NOTIZEN ]] || abbruch "Notizdatei $NOTIZEN fehlt oder ist leer"
}
if [[ -n $TAGREL ]]; then
  # Stand (Punkt 2): origin/main lag um 13:00 schon auf main, Push-Lauf grün samt Mac (Linux und Mac; Windows folgt unten)
  SHA=$(git rev-parse origin/main)
  CI=${HALO_TAG_CI-$(gh run list -R sruf79/halo-spaces -w test.yml -b main -c $SHA -e push -L 1 --json databaseId,conclusion,createdAt \
        --jq '.[0] | select(. != null) | "\(.conclusion) \(.createdAt) \(.databaseId)"' 2>/dev/null)}
  CI=(${=CI})
  if [[ -z ${HALO_TAG_CI+x} && -n $CI[3] ]]; then
    gh run view $CI[3] -R sruf79/halo-spaces --json jobs --jq 'any(.jobs[]; .name == "mac" and .conclusion == "success")' 2>/dev/null \
      | grep -q true && CI[3]=mac || CI[3]=-
  fi
  [[ $CI[1] == success && $CI[3] == mac ]] || abbruch "Stand ${SHA[1,7]} auf main nicht vollständig grün (Push-Lauf: ${CI[1]:-keiner}, Mac: ${CI[3]:--})"
  BIS=$(python3 -I -c 'import sys,datetime as d
c=d.datetime.fromisoformat(sys.argv[1].replace("Z","+00:00")).astimezone()
print("ja" if c.strftime("%F %H%M") <= sys.argv[2] + " 1300" else "nein")' $CI[2] $HEUTE 2>/dev/null)
  [[ $BIS == ja ]] || abbruch "Stand ${SHA[1,7]} kam erst nach 13:00 auf main (Push-Lauf $CI[2]); nur ein Stand, der um 13:00 grün auf main lag"
  # Inhalt (Punkt 4): mindestens drei Commits mit Produktcode seit dem letzten Release
  NP=$(git rev-list --count --no-merges $LETZT..origin/main -- extension chrome)
  if (( NP < 3 )); then
    [[ -n $DFEHLER ]] || abbruch "nur $NP Commits mit Produktcode seit $LETZT (mindestens 3, sonst nur mit --director-fehler <Grund>)"
    G+=", $NP Commits mit Produktcode, Director: $DFEHLER"
  else
    G+=", $NP Commits mit Produktcode"
  fi
fi
print -r -- "OK: Bedingungen erfüllt ($G; letztes Release $LETZT${VORAB:+; Vorprüfung ohne Version, README und Notizen})"
[[ -n $PRUEFEN ]] && exit 0
# Urteil „Release JA“ für den Schweige-Wächter festhalten (release_urteil_setzen in tests/lauf-hilfen.zsh; der Wecker meldet
# an neon und director, wenn 2 Stunden danach kein neueres Release da ist). In einer Unterschale, ein Fehler hält nichts auf.
( LOG=${LOG:-/dev/null}; (( $+functions[release_urteil_setzen] )) || source $HIER/lauf-hilfen.zsh; release_urteil_setzen ) 2>/dev/null \
  || print -r -- "Hinweis: Release-Urteil für den Schweige-Wächter nicht gesetzt (${HALO_NACHT_DIR:-$HOME/halo-nacht}/release-urteil.txt), Release geht weiter"

# Echtes Rot (Push-Lauf zu origin/main rot, auch nach der Wiederholung durch den CI-Wächter, Versuch ≥ 2): Zähler
# ~/halo-nacht/rot-zaehler.txt (rot_eintragen, Schlüssel „Stand <Hash>“) und Meldung an neon mit der Modellstufe
# (Maintainer 18.11.2026, docs/release.md „Rote Änderung auf einen Nebenzweig“). Im Volldampf meldet der Wächter
# (tests/zwischen-schleife.zsh), hier nichts. Zum Proben: HALO_RUT_CI=„<ergebnis> <versuch>“, HALO_PUSH_TROCKEN=1.
rot_melden() {   # <Stand>
  local sha=$1 ci e
  [[ -n $VOLLDAMPF ]] && return 0
  ci=${HALO_RUT_CI-$(gh run list -R sruf79/halo-spaces -w test.yml -b main -c $sha -e push -L 1 --json conclusion,attempt \
        --jq '.[0] | select(. != null) | "\(.conclusion) \(.attempt)"' 2>/dev/null)}
  [[ $ci == failure\ <2-> ]] || return 0
  LOG=${LOG:-/dev/null}; (( $+functions[rot_eintragen] )) || source $HIER/lauf-hilfen.zsh
  e=$(rot_eintragen "Stand ${sha[1,7]}" main $sha) || return 0
  print -r -- "ROT-STUFE: ${e%% *}. Rot von Stand ${sha[1,7]} in 14 Tagen → ${e#* }"
  an_neon "[release-unter-tage] ROT: Release $VERSION, Stand ${sha[1,7]} auf main, Push-Lauf auch nach der Wiederholung rot.
Modellstufe: ${e%% *}. Rot dieses Stands in 14 Tagen → ${e#* } (1 Opus, 2 und 3 Fable unter 50 % im 5-Stunden-Fenster, ab 4 Maintainer); Ursache belegen mit Skill systematic-debugging, belegter trennbarer Verursacher auf einen Nebenzweig, Rest neu prüfen und veröffentlichen (docs/release.md „Rote Änderung auf einen Nebenzweig“; Verursacher nur über tests/rot-nebenzweig.sh zurücknehmen, das zählt selbst).
neon kümmert sich." release-unter-tage || push "Release unter Tage $VERSION rot, neon nicht erreichbar (Stand ${sha[1,7]}, ${e#* })" release-unter-tage
}
if [[ -n $TAGREL ]]; then
  # Windows-Lauf zum Stand starten (Punkt 2), bei Rot einmal wiederholen (Punkt 6); release.sh verlangt ihn für die Marke
  win() {
    local t0=$(date -u +%FT%TZ) id k
    gh workflow run test.yml -R sruf79/halo-spaces -f ziel=windows --ref main 2>/dev/null || return 1
    for k in {1..12}; do   # bis der neue Lauf erscheint (höchstens 6 Min.; Wartepause der GitHub-Abfrage)
      id=$(gh run list -R sruf79/halo-spaces -w test.yml -b main -e workflow_dispatch -c $SHA -L 5 --json databaseId,createdAt \
            --jq "[.[] | select(.createdAt >= \"$t0\")][0].databaseId // empty" 2>/dev/null)
      [[ -n $id ]] && break; sleep 30
    done
    [[ -n $id ]] || return 1
    gh run watch $id -R sruf79/halo-spaces --interval 60 >/dev/null 2>&1
    gh run view $id -R sruf79/halo-spaces --json jobs --jq 'any(.jobs[]; .name == "windows" and .conclusion == "success")' 2>/dev/null | grep -q true
  }
  win || { print -r -- "Windows-Lauf zu ${SHA[1,7]} nicht grün – einmal wiederholen"; win; } \
    || abbruch "Windows-Lauf zu ${SHA[1,7]} auch in der Wiederholung nicht grün (Eintrag „Tests: …“, die Nacht macht weiter)"
fi
NUR_CI=1 ./release.sh $VERSION || { rot_melden $(git rev-parse origin/main); abbruch "release.sh $VERSION gescheitert (keine vollständig grüne CI samt Windows oder Update-Test rot)" }
grep -q '^test=.*Windows: Lauf' dist/release-$VERSION.ok 2>/dev/null || abbruch "Testmarke ohne grünen Windows-Lauf"
# Tag-Release veröffentlicht spätestens 16:00 (Punkt 3), sonst fällt es aus, ohne Nachholen
tagrel_ende_pruefen
./publish.sh $VERSION $NOTIZEN
