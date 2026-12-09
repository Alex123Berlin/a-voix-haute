// Relecture Fable (9 déc. 2026), M-4 : petit « réveil » de la surveillance de l'enregistrement (moteur/ecrans.js, Trou).
// Sur le Mac, quand l'onglet est caché, Chrome ralentit fortement les minuteries de la page (jusqu'à une fois par minute) ; celles d'un
// Worker ne le sont pas. Ce Worker envoie donc un signal toutes les 0,5 s pendant l'enregistrement, et la page vérifie que le son arrive.
setInterval(() => postMessage(0), 500);
