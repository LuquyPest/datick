// Ready-made texts for the messages of Réglages → Messages envoyés (v22.1), in the six languages: they fill the
// sheet, nothing is saved before « Enregistrer ». short, formal (the polite form), details: named by the page.
const MODELS = {
  welcome: [
    { id: 'short', texts: {
      fr: { 'welcome.default': 'Bien reçu. Nous te répondons ici.' },
      en: { 'welcome.default': 'Got it. We will answer you here.' },
      es: { 'welcome.default': 'Recibido. Te responderemos aquí.' },
      de: { 'welcome.default': 'Angekommen. Wir antworten dir hier.' },
      it: { 'welcome.default': 'Ricevuto. Ti rispondiamo qui.' },
      pt: { 'welcome.default': 'Recebido. Responderemos por aqui.' },
    } },
    { id: 'formal', texts: {
      fr: { 'welcome.default': 'Nous avons bien reçu votre demande. Un membre de l\'équipe vous répondra dans cette conversation.' },
      en: { 'welcome.default': 'We have received your request. A member of the team will answer you in this conversation.' },
      es: { 'welcome.default': 'Hemos recibido su solicitud. Un miembro del equipo le responderá en esta conversación.' },
      de: { 'welcome.default': 'Wir haben Ihre Anfrage erhalten. Ein Teammitglied antwortet Ihnen in dieser Unterhaltung.' },
      it: { 'welcome.default': 'Abbiamo ricevuto la Sua richiesta. Un membro del team Le risponderà in questa conversazione.' },
      pt: { 'welcome.default': 'Recebemos a sua solicitação. Um membro da equipe responderá ao senhor ou à senhora nesta conversa.' },
    } },
    { id: 'details', texts: {
      fr: { 'welcome.default': 'Ton ticket est ouvert. Pour aller plus vite, écris ici ce qui s\'est passé, quand, et ajoute une capture si tu en as une.' },
      en: { 'welcome.default': 'Your ticket is open. To go faster, write here what happened and when, and add a screenshot if you have one.' },
      es: { 'welcome.default': 'Tu ticket está abierto. Para ir más rápido, escribe aquí qué pasó y cuándo, y añade una captura si la tienes.' },
      de: { 'welcome.default': 'Dein Ticket ist offen. Damit es schneller geht, schreib hier, was wann passiert ist, und füge einen Screenshot hinzu, falls du einen hast.' },
      it: { 'welcome.default': 'Il tuo ticket è aperto. Per fare prima, scrivi qui cosa è successo e quando, e aggiungi uno screenshot se ce l\'hai.' },
      pt: { 'welcome.default': 'Seu ticket está aberto. Para agilizar, escreva aqui o que aconteceu e quando, e adicione uma captura se tiver.' },
    } },
  ],
  hours: [
    { id: 'short', texts: {
      fr: { 'hours.closedBody': 'Nous sommes fermés. Réponse à la réouverture, {when}.', 'hours.closedNoDate': 'Nous sommes fermés. Réponse dès notre retour.' },
      en: { 'hours.closedBody': 'We are closed. You will get an answer when we reopen, {when}.', 'hours.closedNoDate': 'We are closed. You will get an answer as soon as we are back.' },
      es: { 'hours.closedBody': 'Estamos cerrados. Respuesta al abrir, {when}.', 'hours.closedNoDate': 'Estamos cerrados. Respuesta en cuanto volvamos.' },
      de: { 'hours.closedBody': 'Wir haben geschlossen. Antwort bei Wiederöffnung, {when}.', 'hours.closedNoDate': 'Wir haben geschlossen. Antwort, sobald wir zurück sind.' },
      it: { 'hours.closedBody': 'Siamo chiusi. Risposta alla riapertura, {when}.', 'hours.closedNoDate': 'Siamo chiusi. Risposta appena torniamo.' },
      pt: { 'hours.closedBody': 'Estamos fechados. Resposta na reabertura, {when}.', 'hours.closedNoDate': 'Estamos fechados. Resposta assim que voltarmos.' },
    } },
    { id: 'formal', texts: {
      fr: { 'hours.closedBody': 'Votre demande est enregistrée. Notre équipe est absente et vous répondra à partir de {when}.', 'hours.closedNoDate': 'Votre demande est enregistrée. Notre équipe est absente et vous répondra à son retour.' },
      en: { 'hours.closedBody': 'Your request is recorded. Our team is away and will answer you from {when}.', 'hours.closedNoDate': 'Your request is recorded. Our team is away and will answer you on its return.' },
      es: { 'hours.closedBody': 'Su solicitud está registrada. Nuestro equipo está ausente y le responderá a partir de {when}.', 'hours.closedNoDate': 'Su solicitud está registrada. Nuestro equipo está ausente y le responderá a su regreso.' },
      de: { 'hours.closedBody': 'Ihre Anfrage ist gespeichert. Unser Team ist nicht da und antwortet Ihnen ab {when}.', 'hours.closedNoDate': 'Ihre Anfrage ist gespeichert. Unser Team ist nicht da und antwortet Ihnen nach der Rückkehr.' },
      it: { 'hours.closedBody': 'La Sua richiesta è registrata. Il nostro team è assente e Le risponderà da {when}.', 'hours.closedNoDate': 'La Sua richiesta è registrata. Il nostro team è assente e Le risponderà al rientro.' },
      pt: { 'hours.closedBody': 'A sua solicitação está registrada. Nossa equipe está ausente e responderá a partir de {when}.', 'hours.closedNoDate': 'A sua solicitação está registrada. Nossa equipe está ausente e responderá ao voltar.' },
    } },
  ],
  stageWaiting: [
    { id: 'short', texts: {
      fr: { 'stage.waiting.body': 'Il nous manque une information : réponds ici.' },
      en: { 'stage.waiting.body': 'We need one more detail: answer here.' },
      es: { 'stage.waiting.body': 'Nos falta un dato: responde aquí.' },
      de: { 'stage.waiting.body': 'Uns fehlt eine Angabe: Antworte hier.' },
      it: { 'stage.waiting.body': 'Ci manca un\'informazione: rispondi qui.' },
      pt: { 'stage.waiting.body': 'Falta uma informação: responda aqui.' },
    } },
    { id: 'formal', texts: {
      fr: { 'stage.waiting.title': '⏳ Votre demande est en attente', 'stage.waiting.body': 'Nous attendons une information pour continuer. Si une question vous a été posée, merci d\'y répondre ici.' },
      en: { 'stage.waiting.title': '⏳ Your request is waiting', 'stage.waiting.body': 'We are waiting for a detail before going on. If you were asked a question, please answer it here.' },
      es: { 'stage.waiting.title': '⏳ Su solicitud está en espera', 'stage.waiting.body': 'Esperamos un dato para continuar. Si se le ha hecho una pregunta, responda aquí, por favor.' },
      de: { 'stage.waiting.title': '⏳ Ihre Anfrage wartet', 'stage.waiting.body': 'Wir warten auf eine Angabe, um weiterzumachen. Falls Ihnen eine Frage gestellt wurde, antworten Sie bitte hier.' },
      it: { 'stage.waiting.title': '⏳ La Sua richiesta è in attesa', 'stage.waiting.body': 'Attendiamo un\'informazione per continuare. Se Le è stata posta una domanda, risponda qui.' },
      pt: { 'stage.waiting.title': '⏳ A sua solicitação está em espera', 'stage.waiting.body': 'Aguardamos uma informação para continuar. Se uma pergunta foi feita, responda aqui, por favor.' },
    } },
  ],
  silenceWarn: [
    { id: 'short', texts: {
      fr: { 'inactive.warn.body': 'Es-tu toujours là ? Sans réponse sous {left} h, nous fermerons ce ticket.' },
      en: { 'inactive.warn.body': 'Are you still there? Without an answer within {left} h, we will close this ticket.' },
      es: { 'inactive.warn.body': '¿Sigues ahí? Sin respuesta en {left} h, cerraremos este ticket.' },
      de: { 'inactive.warn.body': 'Bist du noch da? Ohne Antwort innerhalb von {left} Std. schließen wir dieses Ticket.' },
      it: { 'inactive.warn.body': 'Ci sei ancora? Senza risposta entro {left} h chiuderemo questo ticket.' },
      pt: { 'inactive.warn.body': 'Você ainda está aí? Sem resposta em {left} h, encerraremos este ticket.' },
    } },
    { id: 'formal', texts: {
      fr: { 'inactive.warn.title': '⚠️ Votre demande attend votre réponse', 'inactive.warn.body': 'Nous n\'avons pas eu de nouvelles depuis {warn} h. Sans réponse de votre part sous {left} h, votre demande sera fermée.' },
      en: { 'inactive.warn.title': '⚠️ Your request is waiting for your answer', 'inactive.warn.body': 'We have not heard from you for {warn} h. Without an answer within {left} h, your request will be closed.' },
      es: { 'inactive.warn.title': '⚠️ Su solicitud espera su respuesta', 'inactive.warn.body': 'No tenemos noticias suyas desde hace {warn} h. Sin respuesta en {left} h, su solicitud se cerrará.' },
      de: { 'inactive.warn.title': '⚠️ Ihre Anfrage wartet auf Ihre Antwort', 'inactive.warn.body': 'Wir haben seit {warn} Std. nichts von Ihnen gehört. Ohne Antwort innerhalb von {left} Std. wird Ihre Anfrage geschlossen.' },
      it: { 'inactive.warn.title': '⚠️ La Sua richiesta attende la Sua risposta', 'inactive.warn.body': 'Non abbiamo Sue notizie da {warn} h. Senza risposta entro {left} h, la Sua richiesta verrà chiusa.' },
      pt: { 'inactive.warn.title': '⚠️ A sua solicitação aguarda a sua resposta', 'inactive.warn.body': 'Não temos notícias suas há {warn} h. Sem resposta em {left} h, a sua solicitação será encerrada.' },
    } },
  ],
  resolution: [
    { id: 'short', texts: {
      fr: { 'resolution.body': 'C\'est réglé ? Confirme-le. Sinon, réponds ici.' },
      en: { 'resolution.body': 'Is it solved? Confirm it. Otherwise, answer here.' },
      es: { 'resolution.body': '¿Está resuelto? Confírmalo. Si no, responde aquí.' },
      de: { 'resolution.body': 'Ist es gelöst? Bestätige es. Sonst antworte hier.' },
      it: { 'resolution.body': 'È risolto? Confermalo. Altrimenti rispondi qui.' },
      pt: { 'resolution.body': 'Está resolvido? Confirme. Senão, responda aqui.' },
    } },
    { id: 'formal', texts: {
      fr: { 'resolution.body': 'Nous pensons avoir répondu à votre demande. Merci de le confirmer ; sinon, répondez ici et nous reprendrons.' },
      en: { 'resolution.body': 'We believe we have answered your request. Please confirm it; otherwise, answer here and we will go on.' },
      es: { 'resolution.body': 'Creemos haber respondido a su solicitud. Confírmelo, por favor; si no, responda aquí y continuaremos.' },
      de: { 'resolution.body': 'Wir glauben, Ihre Anfrage gelöst zu haben. Bitte bestätigen Sie es; sonst antworten Sie hier und wir machen weiter.' },
      it: { 'resolution.body': 'Pensiamo di aver risposto alla Sua richiesta. La preghiamo di confermarlo; altrimenti risponda qui e riprenderemo.' },
      pt: { 'resolution.body': 'Acreditamos ter respondido à sua solicitação. Confirme, por favor; senão, responda aqui e continuaremos.' },
    } },
  ],
  closed: [
    { id: 'short', texts: {
      fr: { 'closed.body': 'Ticket fermé. Merci, et à bientôt.' },
      en: { 'closed.body': 'Ticket closed. Thank you, see you soon.' },
      es: { 'closed.body': 'Ticket cerrado. Gracias y hasta pronto.' },
      de: { 'closed.body': 'Ticket geschlossen. Danke und bis bald.' },
      it: { 'closed.body': 'Ticket chiuso. Grazie e a presto.' },
      pt: { 'closed.body': 'Ticket encerrado. Obrigado e até breve.' },
    } },
    { id: 'formal', texts: {
      fr: { 'closed.body': 'Votre demande est fermée. Nous vous remercions de nous avoir contactés et restons à votre disposition.' },
      en: { 'closed.body': 'Your request is closed. Thank you for contacting us; we remain at your disposal.' },
      es: { 'closed.body': 'Su solicitud está cerrada. Le agradecemos que nos haya contactado y seguimos a su disposición.' },
      de: { 'closed.body': 'Ihre Anfrage ist geschlossen. Vielen Dank für Ihre Nachricht; wir sind weiterhin für Sie da.' },
      it: { 'closed.body': 'La Sua richiesta è chiusa. La ringraziamo per averci contattato e restiamo a disposizione.' },
      pt: { 'closed.body': 'A sua solicitação está encerrada. Agradecemos o contato e continuamos à disposição.' },
    } },
  ],
  survey: [
    { id: 'short', texts: {
      fr: { 'rating.ask': '**Ton avis en un clic ?**' },
      en: { 'rating.ask': '**Your opinion in one click?**' },
      es: { 'rating.ask': '**¿Tu opinión en un clic?**' },
      de: { 'rating.ask': '**Deine Meinung mit einem Klick?**' },
      it: { 'rating.ask': '**La tua opinione in un clic?**' },
      pt: { 'rating.ask': '**Sua opinião em um clique?**' },
    } },
    { id: 'formal', texts: {
      fr: { 'rating.ask': '**Êtes-vous satisfait de notre réponse ? Votre avis nous aide à progresser.**' },
      en: { 'rating.ask': '**Are you happy with our answer? Your opinion helps us improve.**' },
      es: { 'rating.ask': '**¿Está satisfecho con nuestra respuesta? Su opinión nos ayuda a mejorar.**' },
      de: { 'rating.ask': '**Sind Sie mit unserer Antwort zufrieden? Ihre Meinung hilft uns, besser zu werden.**' },
      it: { 'rating.ask': '**È soddisfatto della nostra risposta? La Sua opinione ci aiuta a migliorare.**' },
      pt: { 'rating.ask': '**Está satisfeito com a nossa resposta? A sua opinião nos ajuda a melhorar.**' },
    } },
  ],
};
module.exports = { MODELS };
