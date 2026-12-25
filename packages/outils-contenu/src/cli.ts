#!/usr/bin/env node
/**
 * Ligne de commande du contenu :
 *   contenu valider <paquet.json> [--dep autre.json]… [--precedente ancienne.json]
 *   contenu convertir-prototype <prototype.html> <sortie.json> [--attendu 1043]
 *   contenu nouvel-id <w|x|g|s> [nombre] [--registre contenu/registre-ids.txt]
 *   contenu statistiques <paquet.json>
 *   contenu construire <source.json> <sortie.json> [--ids ids.json] [--registre contenu/registre-ids.txt]
 *   contenu enrichir <paquet.json> <jmdict-all.json> <sortie.json> --version X.Y.Z
 *   contenu importer-jlpt <dossier vocab> <jmdict-all.json> <sortie.json> --version X.Y.Z [--sauf paquet.json]…
 *   contenu traces <dossier kanjivg> <sortie.json> [--kanji liste.txt]   (ordre des traits, public)
 *   contenu controler-site <dossier construit>   (refuse tout contenu de cours : le site ne publie que du code)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { dirname } from "node:path";
import { validerStructure, type Paquet } from "@japonais/schemas";
import { cleMot } from "@japonais/domaine";
import { construireJlpt, enrichirPaquet, type Jmdict, type MotJlpt } from "./jmdict";
import { nouvelId } from "./ids";
import { problemesDePage, trouverContenuDeCours } from "./public";
import { statistiques, validerContenu } from "./valider";
import { convertirPrototype, lirePrototypeHtml } from "./convertir-prototype";
import { construirePaquet } from "./construire";
import { construireTraces, kanjiJisNiveau1 } from "./traces";

const args = process.argv.slice(2);
const commande = args[0];
const positionnels = args.slice(1).filter((a, i, t) => !a.startsWith("--") && !(t[i - 1] ?? "").startsWith("--"));
const option = (nom: string): string[] => args.flatMap((a, i) => (a === `--${nom}` && args[i + 1] ? [args[i + 1]!] : []));

function lirePaquet(chemin: string): Paquet {
  const brut: unknown = JSON.parse(readFileSync(chemin, "utf8"));
  const r = validerStructure(brut);
  if (!r.ok) {
    console.error(`Structure invalide dans ${chemin} :`);
    for (const e of r.erreurs.slice(0, 20)) console.error(`  ${e.chemin} : ${e.message}`);
    process.exit(1);
  }
  return r.paquet;
}

switch (commande) {
  case "traces": {
    const [dossier, sortie] = positionnels;
    if (!dossier || !sortie) { console.error("Usage : contenu traces <dossier kanjivg> <sortie.json> [--kanji liste.txt]"); process.exit(1); }
    const plus = option("kanji").flatMap((f) => [...readFileSync(f, "utf8")].filter((c) => /\p{Script=Han}/u.test(c)));
    const r = construireTraces(dossier, [...kanjiJisNiveau1(), ...plus]);
    writeFileSync(sortie, JSON.stringify({ licence: "KanjiVG, Ulrich Apel, CC BY-SA 3.0, https://kanjivg.tagaini.net ; extrait arrondi à une décimale, même licence", traces: r.traces }));
    console.log(`${Object.keys(r.traces).length} kanji ; absents de KanjiVG : ${r.manquants.join("") || "aucun"}`);
    break;
  }
  case "controler-site": {
    const [dossier] = positionnels;
    if (!dossier || !existsSync(dossier)) { console.error("Dossier construit introuvable : lance d'abord npm run build."); process.exit(2); }
    const trouves = trouverContenuDeCours(dossier);
    const page = problemesDePage(readFileSync(`${dossier}/index.html`, "utf8"));
    for (const x of page) console.error(`PAGE : ${x}`);
    for (const t of trouves) console.error(`CONTENU DE COURS DANS LE SITE : ${t}`);
    const refus = trouves.length + page.length > 0;
    console.log(refus ? "Publication refusée." : "Site contrôlé : aucun contenu de cours, politique de sécurité en place.");
    process.exit(refus ? 1 : 0);
  }
  case "valider": {
    const [fichier] = positionnels;
    if (!fichier) { console.error("Usage : contenu valider <paquet.json>"); process.exit(2); }
    const paquet = lirePaquet(fichier);
    const dependances = option("dep").map(lirePaquet);
    const precedente = option("precedente")[0];
    const r = validerContenu(paquet, { dependances, ...(precedente ? { precedente: lirePaquet(precedente) } : {}) });
    for (const p of [...r.erreurs, ...r.avertissements]) console.log(`${p.gravite === "erreur" ? "ERREUR" : "avertissement"} ${p.code} ${p.chemin} : ${p.message}`);
    console.log(`\n${paquet.notions.length} notions : ${r.erreurs.length} erreur(s), ${r.avertissements.length} avertissement(s), ${r.infos.length} information(s), ${r.auto_seulement.length} carte(s) evoquer en auto-évaluation seulement.`);
    process.exit(r.ok ? 0 : 1);
  }
  case "convertir-prototype": {
    const [source, sortie] = positionnels;
    if (!source || !sortie) { console.error("Usage : contenu convertir-prototype <prototype.html> <sortie.json> [--attendu N]"); process.exit(2); }
    const { paquet, rapport } = convertirPrototype(lirePrototypeHtml(source));
    const attendu = option("attendu")[0];
    mkdirSync(dirname(sortie), { recursive: true });
    writeFileSync(sortie, JSON.stringify(paquet, null, 1) + "\n", "utf8");
    const { table_ids, ...resume } = rapport;
    writeFileSync(sortie.replace(/\.json$/, "") + ".table-ids.json", JSON.stringify(table_ids, null, 1) + "\n", "utf8");
    console.log(JSON.stringify(resume, null, 2));
    if (attendu && rapport.lignes_source !== Number(attendu)) { console.error(`Total attendu ${attendu}, trouvé ${rapport.lignes_source}`); process.exit(1); }
    break;
  }
  case "nouvel-id": {
    const [prefixe, n] = positionnels;
    if (!prefixe || !/^[wxgs]$/.test(prefixe)) { console.error("Usage : contenu nouvel-id <w|x|g|s> [nombre]"); process.exit(2); }
    const registre = option("registre")[0] ?? "contenu/registre-ids.txt";
    const connus = new Set(existsSync(registre) ? readFileSync(registre, "utf8").split(/\s+/).filter(Boolean) : []);
    const nouveaux: string[] = [];
    for (let i = 0; i < Number(n ?? 1); i++) { const id = nouvelId(prefixe, connus); connus.add(id); nouveaux.push(id); }
    mkdirSync(dirname(registre), { recursive: true });
    appendFileSync(registre, nouveaux.join("\n") + "\n", "utf8");
    console.log(nouveaux.join("\n"));
    break;
  }
  case "construire": {
    const [source, sortie] = positionnels;
    if (!source || !sortie) { console.error("Usage : contenu construire <source.json> <sortie.json> [--ids ids.json]"); process.exit(2); }
    const fichierIds = option("ids")[0] ?? source.replace(/[^/\\]+$/, "ids.json");
    const registre = option("registre")[0] ?? "contenu/registre-ids.txt";
    const connus = new Set(existsSync(registre) ? readFileSync(registre, "utf8").split(/\s+/).filter(Boolean) : []);
    const idsConnus = existsSync(fichierIds) ? (JSON.parse(readFileSync(fichierIds, "utf8")) as Record<string, string>) : {};
    const r = construirePaquet(JSON.parse(readFileSync(source, "utf8")), idsConnus, connus);
    const v = validerStructure(r.donnees);
    if (!v.ok) { for (const e of v.erreurs.slice(0, 20)) console.error(`  ${e.chemin} : ${e.message}`); process.exit(1); }
    writeFileSync(sortie, JSON.stringify(v.paquet, null, 1) + "\n", "utf8");
    writeFileSync(fichierIds, JSON.stringify(r.ids, null, 1) + "\n", "utf8");
    if (r.nouveaux.length) { mkdirSync(dirname(registre), { recursive: true }); appendFileSync(registre, r.nouveaux.join("\n") + "\n", "utf8"); }
    console.log(`${v.paquet.notions.length} notions ; ${r.nouveaux.length} nouvel(s) identifiant(s) attribué(s).`);
    break;
  }
  case "enrichir": {
    const [entree, dico, sortie] = positionnels;
    const version = option("version")[0];
    if (!entree || !dico || !sortie || !version) { console.error("Usage : contenu enrichir <paquet.json> <jmdict-all.json> <sortie.json> --version X.Y.Z"); process.exit(2); }
    const { paquet, rapport } = enrichirPaquet(lirePaquet(entree), JSON.parse(readFileSync(dico, "utf8")) as Jmdict, version);
    writeFileSync(sortie, JSON.stringify(paquet) + "\n", "utf8");
    console.log(JSON.stringify(rapport, null, 2));
    break;
  }
  case "importer-jlpt": {
    const [dossier, dico, sortie] = positionnels;
    const version = option("version")[0];
    if (!dossier || !dico || !sortie || !version) { console.error("Usage : contenu importer-jlpt <OpenJLPT/data/json/vocab> <jmdict-all.json> <sortie.json> --version X.Y.Z [--sauf paquet.json]…"); process.exit(2); }
    const exclus = new Set(option("sauf").flatMap((f) => lirePaquet(f).notions.flatMap((n) => (n.type === "mot" || n.type === "expression" ? [cleMot(n)] : []))));
    const listes = ["n5", "n4", "n3", "n2", "n1"].flatMap((n) => JSON.parse(readFileSync(`${dossier}/${n}.json`, "utf8")) as MotJlpt[]);
    const { paquet, rapport } = construireJlpt(listes, JSON.parse(readFileSync(dico, "utf8")) as Jmdict, exclus, version);
    writeFileSync(sortie, JSON.stringify(paquet) + "\n", "utf8");
    console.log(JSON.stringify(rapport, null, 2));
    break;
  }
  case "statistiques": {
    const [fichier] = positionnels;
    if (!fichier) { console.error("Usage : contenu statistiques <paquet.json>"); process.exit(2); }
    console.log(JSON.stringify(statistiques(lirePaquet(fichier)), null, 2));
    break;
  }
  default:
    console.error("Commandes : valider, convertir-prototype, construire, nouvel-id, statistiques, enrichir, importer-jlpt, controler-site");
    process.exit(2);
}
