// v19.3: ready-made starts for an article. Each opens the editor with its plan already written, as a draft;
// nothing exists before it is saved. t: translates the texts, which become what the person has written.
// A line is [sign, text]: the sign is Markdown, the text is translated on its own.
const text = (t, lines) => lines.map(l => (Array.isArray(l) ? l[0] + t(l[1]) : l)).join('\n');
const WHAT = 'Écris ici…';
const article = (t, question, lines, over = {}) => ({ question: t(question), answer: text(t, lines), status: 'draft', ...over });
const steps = ['Première étape', 'Deuxième étape', 'Troisième étape'].map((s, i) => [`${i + 1}. `, s]);

export const TEMPLATES = [
  { id: 'pas-a-pas', icon: '🪜', title: 'Procédure pas à pas', text: 'Ce qu\'il faut avoir, les étapes, et le résultat attendu.', make: t => article(t, 'Comment…', [
    ['', 'En une phrase : ce que le lecteur saura faire.'], '', ['## ', 'Avant de commencer'], ['- ', 'Ce qu\'il faut avoir'], '', ['## ', 'Les étapes'], ...steps, '', '> [!TIP]', ['> ', 'Un raccourci ou un conseil utile.'], '', ['## ', 'Le résultat'], ['', 'Ce que le lecteur doit voir si tout s\'est bien passé.']]) },
  { id: 'panne', icon: '🛠️', title: 'Résoudre un problème', text: 'Ce que voit le lecteur, la cause, la solution, et quoi faire si rien ne change.', make: t => article(t, 'Que faire quand… ?', [
    ['## ', 'Ce que tu vois'], ['', 'Le message exact ou ce qui ne marche plus.'], '', ['## ', 'Pourquoi'], ['', WHAT], '', ['## ', 'La solution'], ...steps, '', ['## ', 'Si cela ne suffit pas'], ['', 'Ce qu\'il faut préciser au support : l\'heure, le message, une capture.']]) },
  { id: 'question', icon: '💬', title: 'Question et réponse', text: 'Une réponse courte, puis le détail pour qui en a besoin.', make: t => article(t, 'Est-ce que je peux… ?', [
    ['', 'La réponse en une phrase.'], '', ['## ', 'En détail'], ['', WHAT], '', '> [!NOTE]', ['> ', 'Une exception ou un cas particulier.']]) },
  { id: 'service', icon: '🧭', title: 'Présenter un service', text: 'À quoi il sert, pour qui, comment le demander et sous quel délai.', make: t => article(t, 'Le service…', [
    ['', 'À quoi il sert, en une phrase.'], '', ['## ', 'Pour qui'], ['', WHAT], '', ['## ', 'Comment le demander'], ...steps.slice(0, 2), '', ['## ', 'Bon à savoir'], '', `| ${t('Sujet')} | ${t('Réponse')} |`, '| --- | --- |', `| ${t('Délai')} |  |`, `| ${t('Contact')} |  |`]) },
  { id: 'connu', icon: '🚧', title: 'Problème connu', text: 'Qui est touché, comment faire en attendant, et quand ce sera réglé.', make: t => article(t, 'Problème connu : …', [
    '> [!WARNING]', ['> ', 'Ce qui ne marche pas, et depuis quand.'], '', ['## ', 'Qui est concerné'], ['', WHAT], '', ['## ', 'En attendant'], ...steps.slice(0, 2), '', ['## ', 'Où en est-on'], ['', 'La prochaine étape et sa date.']]) },
  { id: 'regle', icon: '📋', title: 'Règle à suivre', text: 'La règle, ce qui est permis, ce qui ne l\'est pas, et à qui demander.', make: t => article(t, 'Règles pour…', [
    ['', 'La règle en une phrase, et pourquoi elle existe.'], '', ['## ', 'Ce qui est permis'], ['- ', WHAT], '', ['## ', 'Ce qui ne l\'est pas'], ['- ', WHAT], '', ['## ', 'Demander une exception'], ['', 'À qui écrire, et ce qu\'il faut préciser.']], { review_every_days: 180 }) },
  { id: 'accueil', icon: '👋', title: 'Premiers pas', text: 'Ce qu\'une personne qui arrive doit faire le premier jour, puis la première semaine.', make: t => article(t, 'Bien démarrer avec…', [
    ['', 'Un mot d\'accueil, et ce que ce guide permet de faire.'], '', ['## ', 'Le premier jour'], ...steps, '', ['## ', 'La première semaine'], ['- ', WHAT], '', ['## ', 'Besoin d\'aide'], ['', 'Où poser ses questions.']]) },
  { id: 'interne', icon: '🔒', title: 'Procédure interne', text: 'Réservée à l\'équipe : quand l\'appliquer, les étapes, et qui prévenir.', make: t => article(t, 'Procédure : …', [
    ['## ', 'Quand l\'appliquer'], ['', WHAT], '', ['## ', 'Les étapes'], ...steps, '', '> [!CAUTION]', ['> ', 'Ce qu\'il ne faut surtout pas faire.'], '', ['## ', 'Qui prévenir'], ['- ', WHAT]], { visibility: 'staff' }) },
];
// The lines a person has to replace (headings can stay), told before publishing (articleChecks.js)
export const bare = line => line.replace(/^(?:>\s*|-\s+|\d+\.\s+)+/, '').trim();
export const PLACEHOLDERS = [...new Set(TEMPLATES.map(x => x.make(s => s)).flatMap(a => [a.question, ...a.answer.split('\n').filter(l => l && !/^(#|\||> \[!)/.test(l)).map(bare)]))];
export const templateOf = id => TEMPLATES.find(x => x.id === id) || null;
