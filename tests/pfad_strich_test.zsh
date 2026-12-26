#!/bin/zsh
# Prüft, dass kein Ablauf einen Pfad mit „-“ in der verschachtelten Form ${${VAR:-…-…}:A} bildet: zsh lässt dort das „-“
# als internes Zeichen (Byte 0x9b) im Pfad stehen, die Baubar-Prüfung B sah „halo\x9bspaces“ ohne .git und übersprang sich.
cd "${0:A:h}/.." || exit 1
rc=0
treffer=$(grep -nE '\$\{\$\{[A-Za-z_]+:-[^}]*-[^}]*\}:A\}' tests/*.sh tests/*.zsh 2>/dev/null | grep -v 'pfad_strich_test.zsh')
if [[ -n $treffer ]]; then print -r -- "FEHLER verschachtelte Pfadform mit „-“:"; print -r -- $treffer; rc=1; fi
SPACES=${HALO_SPACES_REPO:-$HOME/halo-spaces}; SPACES=${SPACES:A}
[[ $SPACES == *halo-spaces ]] || { print "FEHLER zweistufige Form verfälscht den Pfad: ${(q+)SPACES}"; rc=1 }
(( rc == 0 )) && print "OK      Pfade mit „-“ bleiben in lauf.sh, gruppe-nach-main.zsh und aufraeumen.sh heil"
exit $rc
