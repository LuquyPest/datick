// Which of Datick's languages is a text written in? By its everyday words, on this server: enough to
// know that a message needs no translation before asking an AI (utils/aiTranslate.js, v12.4).
const WORDS = {
  fr: 'je tu il elle nous vous ils le la les un une des du de et est sont pas ne que qui dans pour avec sur mon ma mes votre vos notre bonjour merci bonsoir plus mais ou où ce cette ça ai avez suis fait quand comment depuis toujours ne',
  en: 'i you he she we they the a an of and is are not that which in for with on my your our hello thanks thank please hi more but or this these it have has am was when how since still can cannot do does don be to',
  es: 'yo tú él ella nosotros ustedes el la los las un una unos de del y es son no que quien en para con sobre mi mis su sus nuestro hola gracias buenos buenas más pero o este esta eso he ha estoy tengo cuando cómo desde todavía por se puedo',
  de: 'ich du er sie wir ihr der die das ein eine einen von und ist sind nicht dass was in für mit auf mein meine ihre unser hallo danke bitte guten mehr aber oder dieser diese es habe haben hat bin war wenn wie seit noch kann zu den dem kein',
  it: 'io tu lui lei noi voi il lo la gli le un una di del della e è sono non che chi in per con su mio mia miei vostro nostro ciao grazie buongiorno più ma o questo questa ho hai ha quando come da ancora si posso dal alla',
  pt: 'eu você ele ela nós vocês o a os as um uma uns de do da e é são não que quem em para com sobre meu minha seu sua nosso olá obrigado obrigada bom mais mas ou este esta isso tenho está estou quando como desde ainda por se posso no na',
};
const SETS = Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, new Set(w.split(' '))]));

// → 'fr' … or null when it is not clear: too short, two languages close to each other, another language
function guess(text) {
  const words = String(text || '').replace(/https?:\/\/\S+/g, ' ').toLowerCase().match(/\p{L}+/gu) || [];
  if (!words.length) return null;
  const scores = Object.entries(SETS).map(([l, set]) => [l, words.filter(w => set.has(w)).length]).sort((a, b) => b[1] - a[1]);
  const [[lang, best], [, second]] = scores;
  // « Merci ! »: one word is enough when it belongs to one language only
  if (best === 1 && second === 0 && words.length <= 4) return lang;
  return best >= 2 && best >= second * 1.4 && best / words.length >= 0.15 ? lang : null;
}

module.exports = { guess };
