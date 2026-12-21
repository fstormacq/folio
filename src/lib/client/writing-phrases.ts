/**
 * Short lines shown while the local model writes, picked at random (like Claude's spinner words).
 * Half plain, half playful, for university students in Belgium. Static on purpose: on a CPU-only
 * server a second model would wait behind the first one and arrive after the text.
 */

export const coursePhrases = [
	// Plain
	'Je fais le point, chapitre par chapitre…',
	'Je regarde ce qu’il reste à étudier…',
	'Je relis ton avancement…',
	'Je calcule ton rythme…',
	'Je compte les jours avant l’examen…',
	'Je cherche ta prochaine étape…',
	'Je compare le prévu et le fait…',
	'Je pèse chaque chapitre…',
	'Je prépare un conseil concret…',
	'Je cherche le mot juste…',
	'Je mets tes chiffres en phrases…',
	'Je vérifie tes chapitres étudiés…',
	'Je repère le chapitre à attaquer…',
	'Je fais le tri dans tes notes…',
	'Je trace la route jusqu’à l’examen…',
	'Je regarde ta dernière séance…',
	'J’ajuste le plan à ton calendrier…',
	'Je prends du recul sur ce cours…',
	'Je relis la matière vue…',
	'Je cherche par où reprendre…',
	'Je résume ton avancement…',
	'Je vérifie ce qui est prêt…',
	'Je prépare ton analyse…',
	'Je mets les priorités dans l’ordre…',
	'Je rédige, encore un instant…',
	// Playful
	'Je range tes notes mieux que ton kot…',
	'Je mets Netflix en pause…',
	'J’aiguise mes surligneurs fluo…',
	'Je mâchonne mon bic…',
	'Je cherche le chapitre séché jeudi…',
	'Plan plus solide qu’une résolution de blocus…',
	'Je ne juge pas l’heure de ton réveil…',
	'Je refais un café, puis j’écris…',
	'Je cherche mes fiches sous le canapé…',
	'Je dépoussière le syllabus…',
	'Je ferme les quinze onglets ouverts…',
	'Je récupère de la guindaille…',
	'J’écris plus droit qu’un retour de TD…',
	'Je planque ton téléphone deux minutes…',
	'Je relis le syllabus. Oui, en entier…',
	'Je cherche la motivation du dimanche soir…',
	'Je fais semblant d’avoir pris des notes…',
	'Je réchauffe les pâtes du blocus…',
	'Je prends des notes en couleurs…',
	'Je calcule en évitant le dernier épisode…',
	'Je m’assieds au premier rang…',
	'Je décode ton écriture de 8 h…',
	'Je retiens la blague du prof…',
	'Je vide la tasse, je remplis la page…',
	'J’ouvre le cours plutôt que le frigo…'
];

export const sessionPhrases = [
	// Plain
	'Je regarde ton calendrier d’examens…',
	'Je compte les jours de révision…',
	'Je fais le bilan de ta session…',
	'Je prépare ton plan de session…',
	'Je relis tes notes déjà tombées…',
	'Je mets tes examens dans l’ordre…',
	'Je cherche le bon conseil pour chacun…',
	'Je calcule tes crédits…',
	'Je prépare un mot pour la suite…',
	'Je rédige, encore un instant…',
	// Playful
	'Je croise les doigts pour ta session…',
	'Je planifie mieux qu’une veille d’examen…',
	'Je cache la télécommande jusqu’au dernier…',
	'Je range les guindailles jusqu’en juillet…',
	'Je prépare les cafés de la session…',
	'Je compte les dodos avant les vacances…',
	'Je vérifie que ton réveil sonne demain…',
	'Je mets le blocus en mode avion…',
	'Je prépare la playlist de révision…',
	'Je garde le Netflix and chill pour après…'
];

/** A random order, so a long wait does not repeat a line before every other one was shown. */
export function shuffled<T>(items: readonly T[]): T[] {
	const copy = [...items];
	for (let index = copy.length - 1; index > 0; index--) {
		const other = Math.floor(Math.random() * (index + 1));
		[copy[index], copy[other]] = [copy[other], copy[index]];
	}
	return copy;
}
