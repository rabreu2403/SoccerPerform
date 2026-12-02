// Light keyword tagging of free-text notes (PT, EN, ES).
const RULES: Array<[string, RegExp]> = [
  ["pain", /(?<!\p{L})(dor|doendo|dói|doi|pain|hurts?|sore|dolor|duele|lesão|lesao|injury|lesión|lesion)(?!\p{L})/iu],
  ["sleep", /(?<!\p{L})(sono|dormi|insônia|insonia|sleep|slept|sueño|sueno|dormí)(?!\p{L})/iu],
  ["fatigue", /(?<!\p{L})(cansad[oa]|exaust[oa]|tired|exhausted|fatigue|fadiga)(?!\p{L})/iu],
  ["mood", /(?<!\p{L})(humor|triste|ansios[oa]|feliz|mood|sad|anxious|happy|estresad[oa]|estressad[oa]|stressed)(?!\p{L})/iu],
  ["training", /(?<!\p{L})(treino|jogo|partida|training|practice|game|match|entrenamiento|academia|gym)(?!\p{L})/iu],
];
export function tagNote(text: string): string[] {
  return RULES.filter(([, re]) => re.test(text)).map(([tag]) => tag);
}
