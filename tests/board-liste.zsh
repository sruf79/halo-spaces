#!/bin/zsh
# Board-Liste sparsam laden (eine GraphQL-Abfrage, Seiten zu 100, nur die Felder, die board.sh und der Leitstand brauchen) statt
# `gh project item-list` (Maintainer 22.12.2026, Abfragelimit). Ausgabe wie `gh project item-list --format json`:
#   {"items":[{id,status,typ,title,content:{id,title,body,type}}], "totalCount":n}
# Exitcode 1 und keine Ausgabe, wenn die Antwort nicht gültig ist; der Aufrufer fällt dann auf `gh project item-list` zurück.
emulate -L zsh
setopt pipefail
roh=$(${GH_WDH_BEFEHL:-gh} api graphql --paginate -f query='query($endCursor:String){user(login:"sruf79"){projectV2(number:1){items(first:100,after:$endCursor){pageInfo{hasNextPage endCursor} nodes{id st:fieldValueByName(name:"Status"){... on ProjectV2ItemFieldSingleSelectValue{name}} ty:fieldValueByName(name:"Typ"){... on ProjectV2ItemFieldSingleSelectValue{name}} content{__typename ... on DraftIssue{id title body} ... on Issue{id title body} ... on PullRequest{id title body}}}}}}}' \
  --jq '.data.user.projectV2.items.nodes[] | {id, status: .st.name, typ: .ty.name, title: .content.title, content: {id: .content.id, title: .content.title, body: .content.body, type: .content.__typename}}' 2>/dev/null </dev/null) || exit 1
[[ $roh == \{* ]] || exit 1
aus=$(print -r -- $roh | jq -cs '{items: ., totalCount: length}' 2>/dev/null) || exit 1
[[ $aus == '{"items":[{'* ]] || exit 1
print -r -- $aus
