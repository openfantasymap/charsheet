// Every query the viewer runs, in one place (tests/web_smoke.mjs runs them all under Node).
// $known: node ids the players' view may show beyond the open ones (from a Tabula fold).
export const Q = {
  adventure: "MATCH (a:Adventure) RETURN a.id AS id, a.meta AS meta",
  counts: "MATCH (n:Node) RETURN n.kind AS kind, count(*) AS n ORDER BY kind",
  nodesGM: "MATCH (n:Node) RETURN n.id AS id, n.kind AS kind, n.visibility AS visibility, n.disclosure AS disclosure, " +
    "coalesce(n['name_' + $lang], n.name_en, n.id) AS name ORDER BY id",
  nodesPlayers: "MATCH (n:Node) WHERE n.visibility = 'players' AND (n.disclosure = 'open' OR n.id IN $known) " +
    "RETURN n.id AS id, n.kind AS kind, n.visibility AS visibility, n.disclosure AS disclosure, " +
    "coalesce(n['name_' + $lang], n.name_en, n.id) AS name ORDER BY id",
  edgesGM: "MATCH (a:Node)-[r]->(b:Node) RETURN a.id AS a, toLower(type(r)) AS type, b.id AS b, r.visibility AS visibility",
  edgesPlayers: "MATCH (a:Node)-[r]->(b:Node) WHERE r.visibility = 'players' AND a.visibility = 'players' AND b.visibility = 'players' " +
    "AND (a.disclosure = 'open' OR a.id IN $known) AND (b.disclosure = 'open' OR b.id IN $known) " +
    "RETURN a.id AS a, toLower(type(r)) AS type, b.id AS b, r.visibility AS visibility",
  // the lenses' graph (graph.js). The players' rows hold no gm_* or play_* property at all, and
  // nothing of a sheet (sheet_*) unless the sheet says its visibility is players.
  graphNodesGM: "MATCH (n:Node) RETURN properties(n) AS p ORDER BY n.id",
  graphNodesPlayers: "MATCH (n:Node) WHERE n.visibility = 'players' AND (n.disclosure = 'open' OR n.id IN $known) " +
    "RETURN n.id AS id, [k IN keys(n) WHERE NOT (k STARTS WITH 'gm_' OR k STARTS WITH 'play_' OR " +
    "(k STARTS WITH 'sheet_' AND coalesce(n.sheet_visibility, 'gm') <> 'players')) | [k, n[k]]] AS kv ORDER BY n.id",
  graphEdgesGM: "MATCH (a:Node)-[r]->(b:Node) RETURN a.id AS a, toLower(type(r)) AS type, b.id AS b, properties(r) AS p ORDER BY a, type, b",
  graphEdgesPlayers: "MATCH (a:Node)-[r]->(b:Node) WHERE r.visibility = 'players' AND a.visibility = 'players' AND b.visibility = 'players' " +
    "AND (a.disclosure = 'open' OR a.id IN $known) AND (b.disclosure = 'open' OR b.id IN $known) " +
    "RETURN a.id AS a, toLower(type(r)) AS type, b.id AS b, [k IN keys(r) WHERE NOT (k STARTS WITH 'gm_' OR k STARTS WITH 'play_') | [k, r[k]]] AS kv " +
    "ORDER BY a, type, b",
  node: "MATCH (n:Node {id: $id}) RETURN properties(n) AS p",
  links: "MATCH (n:Node {id: $id})-[r]-(m:Node) RETURN startNode(r) = n AS out, toLower(type(r)) AS type, m.id AS id, " +
    "coalesce(m['name_' + $lang], m.name_en, m.id) AS name, m.visibility AS mvis, r.visibility AS rvis ORDER BY type, id",
  issues: "MATCH (i:Issue) RETURN i.id AS id, i.kind AS kind, i.severity AS severity, i.detail AS detail, i.nodes AS nodes " +
    "ORDER BY CASE i.severity WHEN 'error' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END, i.kind, i.id",
  nodeIssues: "MATCH (i:Issue)-[:INVOLVES]->(:Node {id: $id}) RETURN i.kind AS kind, i.severity AS severity, i.detail AS detail",
};

export const EXAMPLES = [
  ["Secrets and how many clues lead to each",
    "MATCH (s:Secret) OPTIONAL MATCH (c:Node)-[:POINTS_TO|REVEALS]->(s) WHERE c.kind <> 'secret' RETURN s.id AS secret, count(DISTINCT c) AS clues ORDER BY clues, secret"],
  ["Who knows what about the ninth pier",
    "MATCH (n:NPC)-[:KNOWS]->(c:Clue) WHERE c.d_subject = 'ninth' RETURN n.name_en AS who, c.id AS clue, c.gm_truth AS truth"],
  ["Scenes in evening 3",
    "MATCH (s:Scene)-[:PART_OF]->(:Act {id: 'evening-3'}) RETURN s.id AS scene, s.name_en AS name ORDER BY scene"],
];
