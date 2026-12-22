// Text of the built-in privacy notice (/confidentialite) in the six languages of the member space.
// It must stay true for any instance: what depends on a setting says so. The facts are those of
// utils/processingRegister.js (record of processing of a space), utils/retention.js and
// utils/webOpening.js — a change there is reported here.
import { MEMBER_LANG } from './member.js';

export const TEXTS = {
  fr: {
    title: 'Confidentialité', back: 'Retour', language: 'Langue',
    intro: '{name} reçoit et suit des demandes de support. Il est installé et administré par son propriétaire. Cette page décrit les données qu\'il traite ; un espace peut la compléter par sa propre politique.',
    sections: [
      ['Données enregistrées', [
        'De quoi te reconnaître et te répondre, selon le moyen utilisé : ton identifiant, ton nom et ton avatar Discord ; ton nom et ton adresse e-mail ; ton numéro de téléphone ou ton compte de messagerie.',
        'Le contenu de tes demandes : sujet, messages, pièces jointes, réponses aux formulaires, note et commentaire de satisfaction.',
        'Si tu appelles le support : ton numéro, le journal des appels et tes messages vocaux.',
        'Si tu signes un document : le nom que tu tapes, ton adresse IP, ton navigateur et l\'heure.',
        'Si tu envoies une demande sans te connecter : une empreinte de ton adresse IP, gardée une heure pour limiter les envois abusifs.',
        'Pour l\'équipe de support : les connexions au dashboard (date, adresse IP, navigateur) et les actions effectuées, pour la sécurité et le suivi.',
      ]],
      ['Pourquoi', 'Pour traiter les demandes de support de l\'espace concerné : les transmettre à son équipe, garder l\'historique de l\'échange et mesurer la qualité du support. L\'outil n\'affiche aucune publicité et ne vend aucune donnée.'],
      ['Qui y a accès', [
        'L\'équipe de l\'espace où la demande a été faite, selon ses droits, et le propriétaire de l\'instance. Les données sont hébergées sur le serveur qu\'il a choisi.',
        'Les responsables ou les membres de ton organisation, si l\'espace leur a ouvert le suivi des demandes de celle-ci.',
        'Les services que l\'espace a reliés, pour ce qui les concerne : Discord, le fournisseur de la boîte e-mail, les messageries et la téléphonie, les autres outils de l\'équipe.',
        'Si l\'espace a activé l\'aide par IA ou la recherche par le sens : le service choisi peut recevoir le sujet et les messages d\'une demande, sans les secrets, les adresses e-mail ni les numéros de téléphone. Les demandes confidentielles ne lui sont jamais envoyées.',
      ]],
      ['Durée de conservation', [
        'Tes demandes : tant que l\'espace existe, ou jusqu\'à la durée fixée par son équipe ; elles sont ensuite anonymisées ou supprimées.',
        'Le journal des appels : un an.',
        'Pour l\'équipe, sauf autre durée choisie par le propriétaire : les connexions 90 jours, le journal des actions un an.',
      ]],
    ],
    rights: 'Tes droits', rightsText: 'Tu peux demander à consulter, à recevoir ou à faire supprimer tes données : l\'équipe de l\'espace dispose des outils pour le faire.',
    contact: 'Contact :', noContact: 'Adresse-toi à l\'équipe de support de l\'espace.',
  },
  en: {
    title: 'Privacy', back: 'Back', language: 'Language',
    intro: '{name} receives and follows up support requests. It is installed and run by its owner. This page describes the data it handles; a space can add its own policy to it.',
    sections: [
      ['Data stored', [
        'What is needed to recognise and answer you, depending on how you contact us: your Discord ID, name and avatar; your name and e-mail address; your phone number or messaging account.',
        'The content of your requests: subject, messages, attachments, form answers, satisfaction rating and comment.',
        'If you call support: your number, the call log and your voice messages.',
        'If you sign a document: the name you type, your IP address, your browser and the time.',
        'If you send a request without signing in: a fingerprint of your IP address, kept for one hour to limit abuse.',
        'For the support team: dashboard sign-ins (date, IP address, browser) and actions taken, for security and follow-up.',
      ]],
      ['Why', 'To handle the support requests of the space concerned: pass them on to its team, keep the history of the conversation and measure the quality of support. The tool shows no advertising and sells no data.'],
      ['Who has access', [
        'The team of the space where the request was made, according to its permissions, and the owner of the instance. The data is hosted on the server they chose.',
        'The managers or the members of your organisation, if the space lets them follow its requests.',
        'The services the space has connected, for what concerns them: Discord, the e-mail provider, messaging and telephony services, the team\'s other tools.',
        'If the space has turned on AI help or search by meaning: the chosen service may receive the subject and messages of a request, without secrets, e-mail addresses or phone numbers. Confidential requests are never sent to it.',
      ]],
      ['How long it is kept', [
        'Your requests: as long as the space exists, or for the time set by its team; they are then anonymised or deleted.',
        'The call log: one year.',
        'For the team, unless the owner chose otherwise: sign-ins 90 days, the activity log one year.',
      ]],
    ],
    rights: 'Your rights', rightsText: 'You can ask to see, receive or delete your data: the team of the space has the tools to do it.',
    contact: 'Contact:', noContact: 'Contact the support team of the space.',
  },
  es: {
    title: 'Privacidad', back: 'Volver', language: 'Idioma',
    intro: '{name} recibe y sigue solicitudes de soporte. Lo instala y administra su propietario. Esta página describe los datos que trata; un espacio puede completarla con su propia política.',
    sections: [
      ['Datos guardados', [
        'Lo necesario para reconocerte y responderte, según el medio utilizado: tu identificador, nombre y avatar de Discord; tu nombre y dirección de correo; tu número de teléfono o cuenta de mensajería.',
        'El contenido de tus solicitudes: asunto, mensajes, archivos adjuntos, respuestas a formularios, valoración y comentario de satisfacción.',
        'Si llamas al soporte: tu número, el registro de llamadas y tus mensajes de voz.',
        'Si firmas un documento: el nombre que escribes, tu dirección IP, tu navegador y la hora.',
        'Si envías una solicitud sin iniciar sesión: una huella de tu dirección IP, guardada una hora para limitar los envíos abusivos.',
        'Para el equipo de soporte: los accesos al panel (fecha, dirección IP, navegador) y las acciones realizadas, por seguridad y seguimiento.',
      ]],
      ['Por qué', 'Para tratar las solicitudes de soporte del espacio correspondiente: transmitirlas a su equipo, conservar el historial de la conversación y medir la calidad del soporte. La herramienta no muestra publicidad ni vende datos.'],
      ['Quién tiene acceso', [
        'El equipo del espacio donde se hizo la solicitud, según sus permisos, y el propietario de la instancia. Los datos se alojan en el servidor que ha elegido.',
        'Los responsables o los miembros de tu organización, si el espacio les permite seguir las solicitudes de esta.',
        'Los servicios que el espacio ha conectado, en lo que les concierne: Discord, el proveedor de correo, los servicios de mensajería y telefonía, las demás herramientas del equipo.',
        'Si el espacio ha activado la ayuda por IA o la búsqueda por significado: el servicio elegido puede recibir el asunto y los mensajes de una solicitud, sin los secretos, las direcciones de correo ni los números de teléfono. Las solicitudes confidenciales nunca se le envían.',
      ]],
      ['Tiempo de conservación', [
        'Tus solicitudes: mientras exista el espacio, o durante el tiempo fijado por su equipo; después se anonimizan o se eliminan.',
        'El registro de llamadas: un año.',
        'Para el equipo, salvo que el propietario haya elegido otra duración: los accesos 90 días, el registro de acciones un año.',
      ]],
    ],
    rights: 'Tus derechos', rightsText: 'Puedes pedir consultar, recibir o eliminar tus datos: el equipo del espacio dispone de las herramientas para hacerlo.',
    contact: 'Contacto:', noContact: 'Dirígete al equipo de soporte del espacio.',
  },
  de: {
    title: 'Datenschutz', back: 'Zurück', language: 'Sprache',
    intro: '{name} nimmt Supportanfragen entgegen und verfolgt sie. Es wird von seinem Eigentümer installiert und verwaltet. Diese Seite beschreibt die verarbeiteten Daten; ein Bereich kann sie durch eine eigene Erklärung ergänzen.',
    sections: [
      ['Gespeicherte Daten', [
        'Was nötig ist, um dich zu erkennen und dir zu antworten, je nach Kontaktweg: deine Discord-ID, dein Name und Avatar; dein Name und deine E-Mail-Adresse; deine Telefonnummer oder dein Messenger-Konto.',
        'Der Inhalt deiner Anfragen: Betreff, Nachrichten, Anhänge, Formularantworten, Bewertung und Kommentar zur Zufriedenheit.',
        'Wenn du den Support anrufst: deine Nummer, das Anrufprotokoll und deine Sprachnachrichten.',
        'Wenn du ein Dokument unterschreibst: der eingegebene Name, deine IP-Adresse, dein Browser und die Uhrzeit.',
        'Wenn du eine Anfrage ohne Anmeldung sendest: ein Fingerabdruck deiner IP-Adresse, eine Stunde lang gespeichert, um Missbrauch zu begrenzen.',
        'Für das Supportteam: Anmeldungen am Dashboard (Datum, IP-Adresse, Browser) und ausgeführte Aktionen, zur Sicherheit und Nachverfolgung.',
      ]],
      ['Wozu', 'Um die Supportanfragen des jeweiligen Bereichs zu bearbeiten: sie an sein Team weiterzuleiten, den Verlauf aufzubewahren und die Qualität des Supports zu messen. Das Werkzeug zeigt keine Werbung und verkauft keine Daten.'],
      ['Wer Zugriff hat', [
        'Das Team des Bereichs, in dem die Anfrage gestellt wurde, je nach Rechten, und der Eigentümer der Instanz. Die Daten liegen auf dem von ihm gewählten Server.',
        'Die Verantwortlichen oder die Mitglieder deiner Organisation, wenn der Bereich ihnen erlaubt, deren Anfragen zu verfolgen.',
        'Die vom Bereich verbundenen Dienste, soweit es sie betrifft: Discord, der E-Mail-Anbieter, Messenger- und Telefondienste, die weiteren Werkzeuge des Teams.',
        'Wenn der Bereich die KI-Hilfe oder die Suche nach Bedeutung aktiviert hat: Der gewählte Dienst kann Betreff und Nachrichten einer Anfrage erhalten, ohne Geheimnisse, E-Mail-Adressen und Telefonnummern. Vertrauliche Anfragen werden ihm nie gesendet.',
      ]],
      ['Aufbewahrungsdauer', [
        'Deine Anfragen: solange der Bereich besteht oder für die von seinem Team festgelegte Dauer; danach werden sie anonymisiert oder gelöscht.',
        'Das Anrufprotokoll: ein Jahr.',
        'Für das Team, sofern der Eigentümer nichts anderes gewählt hat: Anmeldungen 90 Tage, das Aktivitätsprotokoll ein Jahr.',
      ]],
    ],
    rights: 'Deine Rechte', rightsText: 'Du kannst verlangen, deine Daten einzusehen, zu erhalten oder löschen zu lassen: Das Team des Bereichs hat die Werkzeuge dafür.',
    contact: 'Kontakt:', noContact: 'Wende dich an das Supportteam des Bereichs.',
  },
  it: {
    title: 'Privacy', back: 'Indietro', language: 'Lingua',
    intro: '{name} riceve e segue richieste di assistenza. È installato e amministrato dal suo proprietario. Questa pagina descrive i dati che tratta; uno spazio può completarla con la propria informativa.',
    sections: [
      ['Dati registrati', [
        'Ciò che serve per riconoscerti e risponderti, secondo il mezzo usato: il tuo identificativo, nome e avatar Discord; il tuo nome e indirizzo e-mail; il tuo numero di telefono o account di messaggistica.',
        'Il contenuto delle tue richieste: oggetto, messaggi, allegati, risposte ai moduli, voto e commento di soddisfazione.',
        'Se chiami l\'assistenza: il tuo numero, il registro delle chiamate e i tuoi messaggi vocali.',
        'Se firmi un documento: il nome che scrivi, il tuo indirizzo IP, il tuo browser e l\'ora.',
        'Se invii una richiesta senza accedere: un\'impronta del tuo indirizzo IP, conservata un\'ora per limitare gli invii abusivi.',
        'Per il team di assistenza: gli accessi alla dashboard (data, indirizzo IP, browser) e le azioni svolte, per la sicurezza e il monitoraggio.',
      ]],
      ['Perché', 'Per gestire le richieste di assistenza dello spazio interessato: trasmetterle al suo team, conservare la cronologia della conversazione e misurare la qualità dell\'assistenza. Lo strumento non mostra pubblicità e non vende dati.'],
      ['Chi vi ha accesso', [
        'Il team dello spazio in cui è stata fatta la richiesta, secondo i suoi permessi, e il proprietario dell\'istanza. I dati sono ospitati sul server che ha scelto.',
        'I responsabili o i membri della tua organizzazione, se lo spazio permette loro di seguirne le richieste.',
        'I servizi collegati dallo spazio, per ciò che li riguarda: Discord, il fornitore della casella e-mail, i servizi di messaggistica e telefonia, gli altri strumenti del team.',
        'Se lo spazio ha attivato l\'aiuto dell\'IA o la ricerca per significato: il servizio scelto può ricevere l\'oggetto e i messaggi di una richiesta, senza i segreti, gli indirizzi e-mail né i numeri di telefono. Le richieste riservate non gli vengono mai inviate.',
      ]],
      ['Durata di conservazione', [
        'Le tue richieste: finché esiste lo spazio, o per la durata fissata dal suo team; poi vengono anonimizzate o eliminate.',
        'Il registro delle chiamate: un anno.',
        'Per il team, salvo diversa durata scelta dal proprietario: gli accessi 90 giorni, il registro delle azioni un anno.',
      ]],
    ],
    rights: 'I tuoi diritti', rightsText: 'Puoi chiedere di consultare, ricevere o eliminare i tuoi dati: il team dello spazio dispone degli strumenti per farlo.',
    contact: 'Contatto:', noContact: 'Rivolgiti al team di assistenza dello spazio.',
  },
  pt: {
    title: 'Privacidade', back: 'Voltar', language: 'Idioma',
    intro: '{name} recebe e acompanha pedidos de suporte. É instalado e administrado pelo seu proprietário. Esta página descreve os dados que trata; um espaço pode completá-la com a sua própria política.',
    sections: [
      ['Dados registrados', [
        'O necessário para te reconhecer e responder, conforme o meio usado: teu identificador, nome e avatar do Discord; teu nome e endereço de e-mail; teu número de telefone ou conta de mensagens.',
        'O conteúdo dos teus pedidos: assunto, mensagens, anexos, respostas a formulários, nota e comentário de satisfação.',
        'Se ligares para o suporte: teu número, o registro de chamadas e tuas mensagens de voz.',
        'Se assinares um documento: o nome que digitas, teu endereço IP, teu navegador e a hora.',
        'Se enviares um pedido sem entrar na conta: uma impressão digital do teu endereço IP, guardada por uma hora para limitar envios abusivos.',
        'Para a equipe de suporte: os acessos ao painel (data, endereço IP, navegador) e as ações realizadas, para segurança e acompanhamento.',
      ]],
      ['Por quê', 'Para tratar os pedidos de suporte do espaço em questão: transmiti-los à sua equipe, guardar o histórico da conversa e medir a qualidade do suporte. A ferramenta não mostra publicidade nem vende dados.'],
      ['Quem tem acesso', [
        'A equipe do espaço onde o pedido foi feito, conforme suas permissões, e o proprietário da instância. Os dados ficam hospedados no servidor que ele escolheu.',
        'Os responsáveis ou os membros da tua organização, se o espaço lhes permitir acompanhar os pedidos dela.',
        'Os serviços que o espaço conectou, no que lhes diz respeito: Discord, o provedor de e-mail, os serviços de mensagens e telefonia, as outras ferramentas da equipe.',
        'Se o espaço ativou a ajuda por IA ou a busca por significado: o serviço escolhido pode receber o assunto e as mensagens de um pedido, sem os segredos, os endereços de e-mail nem os números de telefone. Os pedidos confidenciais nunca lhe são enviados.',
      ]],
      ['Tempo de conservação', [
        'Teus pedidos: enquanto o espaço existir, ou pelo tempo definido pela sua equipe; depois são anonimizados ou excluídos.',
        'O registro de chamadas: um ano.',
        'Para a equipe, salvo outra duração escolhida pelo proprietário: os acessos 90 dias, o registro de ações um ano.',
      ]],
    ],
    rights: 'Teus direitos', rightsText: 'Podes pedir para consultar, receber ou excluir os teus dados: a equipe do espaço tem as ferramentas para isso.',
    contact: 'Contato:', noContact: 'Fala com a equipe de suporte do espaço.',
  },
};

export default TEXTS[MEMBER_LANG];
