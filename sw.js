'use strict';
// GARDE L'APPLI SUR LE TÉLÉPHONE, pour qu'elle s'ouvre sans réseau (mode Avion, sous-sol).
// Fichier fabriqué par « outils/preparer-en-ligne.js » : ne pas le modifier à la main dans « en-ligne ».
// Ne garde QUE les fichiers de l'appli listés ci-dessous. Les interviews, les clés et les appels à Groq, ElevenLabs,
// Wikipédia ou aux modèles ne passent jamais par ici.
// VERSION change dès qu'un seul fichier change. Chaque fichier est comparé à son empreinte : si l'envoi sur GitHub est
// incomplet ou en retard, la nouvelle version n'est pas installée et l'ancienne continue de marcher.
const VERSION = '1a35e85ddb', FILES = {
 "index.html": "5435540834cdf0a7e1197f09b09950a846d148bf91227fc7e475916739e7b098",
 "manifest.webmanifest": "277f342fc663cf3c774392e5e9a105d0dd4effd05d60ce99aee44577aadcbd03",
 "icone-180.png": "5cbe14cd4bf4d8497de5ea730f87ada2a6278d0af31d8c321d17980007e73c77",
 "icone-512.png": "c68b3a39645bf15fe050fe969b9a640e67406d988e042d3887cd317654db85ab",
 "photos/CREDITS.txt": "2dc170f1f8a27ccac0fcbeb027ddcbd6219f0115e2c1d86f6b4a729633cc941e",
 "moteur/citations.js": "eb0bdd6c57e2ad18ed07de18828039a175516b9cb8cde40c2fff831bb85bb72c",
 "moteur/moteur.js": "36f70e0939f0219bd06cd2d38b896e4017f667d78e3454eee166c45f2e12217a",
 "moteur/sauvegarde.js": "ecda27906826a290c89cec2e4e532e2dee9e277dd5ec4c76ddc5e117f01b8046",
 "moteur/ecrans.js": "52508871cfbbc27350db48c85275116953ad83120701e49a5b26235530556584",
 "moteur/voix.js": "e773c516115f99cba1424dcef1811d778cafd9874a15e533c536b06783382a6f",
 "moteur/ia.worker.js": "326d3bc1d7a23cb44281e68625fdfde849a55244458f375463722f69f9e1a0e8",
 "photos/0.jpg": "b5c6c6ef062fe1b6342599033039c6a40048715b5b0652d83130908fa4cfc7e7",
 "photos/1.jpg": "f6824205eab9a7621a8173c195a7144b3121a969cd3442a9354c6f346f953c23",
 "photos/2.jpg": "ade224a347b9e2af048f9661ca2910a7a985bd53d26a8d507005f99ef189fcb1",
 "photos/3.jpg": "9d8ec8c99554bddb1a987cebf42685d1d599f79d64c4b1cfa7d1ca77b1fafcec",
 "photos/4.jpg": "3c375bfd24c02bdbbac0383fc7bdbfaafa2900e1bc4395ad65f4304fc32862af",
 "photos/5.jpg": "a208333408ab2ca159c5c42996d97df87e79b0db5b909de31c67c730bc396417",
 "photos/6.jpg": "c472760981d266d25c2af2a492a4c3335695c69f35c67f1344889fc582f07a88",
 "photos/7.jpg": "c5ad45fe37350240f10f85946839fbfa405fb1d01b21edb63cf4264e28edf1d4",
 "photos/8.jpg": "c30b4a05bb24f141dcece7ca31e18d456d692171188b7481a985fb209f8e8866",
 "photos/9.jpg": "40246f1b9c2b171a65166e9669ba25fba236c87131959a5e69707747985f9dbd",
 "photos/10.jpg": "2ed8100678c017f4039fb55e36ec0d8c157efaf4d3523e9f2b84eb375a7022e5",
 "photos/11.jpg": "8f43b2f5fd1ac8132f23779d7d0eca07621226d64149b068f584def2de3b0d90",
 "photos/12.jpg": "e99804d0dbf48e7bc61ce9e70c677daa186d586519bcc861688419b469977606",
 "photos/13.jpg": "32f7399deb81b6cb9fee1c2bd6c92563900f8a0a31779e54c71941e9d2e9a9cc",
 "photos/14.jpg": "f18b70e70e09783ada3a2626df3f9b5a20de6e5b2110f8370fe6e19589c8f5d5",
 "photos/15.jpg": "cdc395393d91ff7ebb4c338969bff1ed8e85646a5652e18489fdef2599425e30",
 "photos/16.jpg": "3cf1e0efc770e024795522e237468706084215309c8a82e2279db2e12d9e6666",
 "photos/17.jpg": "25172c77d35d6a8d647d1a0dbf25f692c47f6e31b3c8ccb1efb5011822efc96b",
 "photos/101.jpg": "a6e9c3bb7618f6aa2a43886db9df3900fc549744d1fd329fa6a05998261711d3",
 "photos/102.jpg": "cef9d6aa8928c636bd852a7329d5a9cc5cc1235c045b7393e3822b7d02e86dad",
 "photos/104.jpg": "65ada2cf6f5fd6ef1f2360e80a90ab18e2ab7ae3c50be817e0fcb27f88eab5ef",
 "photos/105.jpg": "772d0def844e82f338ba3cbfefe32fe9b8772f578790a670eaf234bc6f0c7d18",
 "photos/107.jpg": "7aa79bb872bbf011bbc314176ca4e81b734e5c7ae03167ddf81475710c5c21cc",
 "photos/108.jpg": "4de7d580ef5af7778ca92cfd442928e49f361ffed8cfd4e389e27ffeb1393798",
 "photos/109.jpg": "d4a3f42019a40a8d391a924389f5bb6fe7d2f04eebb8a852a91af3dbd00014f8",
 "photos/110.jpg": "a50ed90f994e83a48574d70e2d0e6acdcb2f1acbdbb7022a9b9eed53524c4786",
 "photos/111.jpg": "72a81241361fe3da8888b42f0dadb73f4ee5e52ff5a6365eefb21114f495c1a1",
 "photos/112.jpg": "f82b5c6c683335924b1cf8ba5cfc0537606418c5a2a658fe5238e8a769ed3749",
 "photos/113.jpg": "a2316aac76734beb17174b96ffc2f66fa4b5e35422852e8658b440ba861d5f1a",
 "photos/114.jpg": "c6c871b027a33d2e3269193b8fe6ca00aadaf18381ed6575f66d2775768872f2",
 "photos/118.jpg": "12e5187f135aa762fe3331c0d90488aaa121ac667ba9c4b7d1c705bfbd0c50e8",
 "photos/119.jpg": "85261b876f09a5eb482d7de00004f20e32a7f09ec273d4fad632b2a4c3cfa006",
 "photos/120.jpg": "c13545e5bd45c349cac77c24cb67638182a9201ada92308234b50fd345e5f803",
 "photos/121.jpg": "da2ddb6020037be8fdc04149613dcc9d05287aff47ae5704d23ff8190f303c6f",
 "photos/122.jpg": "6236b6024b69c64a8a96a254b89d9637b16bac3122ac325440040f9d0d942a74",
 "photos/124.jpg": "bf55b4040463767de2619f72d24d09a60f13ffe0ac481bbad446c786c3d966c6",
 "photos/126.jpg": "1a5086314ccf67c200b3e6a5c7d26fe6eb6234d2dea21c0ea44f4c48ddffc167",
 "photos/127.jpg": "674f5f29e4c96c1dafd553cff6ca5b99c22489f3320ac8e92b3f30fe78454591",
 "photos/128.jpg": "cf9da42d1180180619b1f185fe79403dca101e96a92131e6dbfa615a7dd863f3",
 "photos/129.jpg": "7701c0d189e87ac826678e787ff6492dec011b57ebb0cba8199e0f433c8a6ade",
 "photos/130.jpg": "66934bb4fa23fe91e5facf101c1ca2963f53d54a8c6ec6fd960add01fe466edf",
 "photos/131.jpg": "160670e8632e2cb4a02637cc1dc67032c69e6dc3fe709ac614a182b54059db11",
 "photos/133.jpg": "5b44979e13c0d2520bc2f0756291c380be8483fed7775b69ba8dad5799470494",
 "photos/134.jpg": "4812c9500fc4c20af711d9f6548002232f707c6dc9232ab23d07a25b2e6211f8",
 "photos/135.jpg": "0148d19f5bc6f516f829037ab6b28a7c26bd6e8c6daf08d6345aee87a4d0e259",
 "photos/137.jpg": "21f188c274f0958a7f6d34c9465a197b213d8d8bdaf4a226783882d56ed57be6",
 "photos/140.jpg": "9aea4bb59d2b7961df553bab8b2218d55f440ae046bd4e4feed9a70db7909ec5",
 "photos/141.jpg": "8e14b671ae7153695a345b2a4476262114e9852ab2c7b371515b265b831db921",
 "photos/142.jpg": "394b832c1e0824bda408834a3775b278249041a78d26f976550d712c97d30bfb",
 "photos/143.jpg": "6a258233c351b3c31dcd28bfbd8fe688eb0304298a91d111e806cd5d27bab9f3",
 "photos/144.jpg": "67d30a83b530695361c684a15863159c2a90f12fc99dbc443cd95f6f5f0da07c",
 "photos/145.jpg": "9b972308529d0e3054aade1c9b8add15279c745b53492bfea012f6524c753e6a",
 "photos/146.jpg": "bb7665324b09559cc85fadc588a1f1fee940ccefdb653b26b57a41352e827000",
 "photos/147.jpg": "ff85d6a240ce24aab7c70a4489b4932dfc855ddb3e0eaacf423deda35fec4a97",
 "photos/148.jpg": "2fedd92ccd4bcf9d1071684141445ca2afb3c830490976ffe6d2df3a7dd3b847",
 "photos/149.jpg": "148be409418f0a74f1e4f83ff3b88c3937e8408edc272e40caa874d3604c9c05",
 "photos/150.jpg": "971396d8f8adc7e13f4b23973f4cf4baa7f9cb95b9b1248ac9ab3db550bf61c1",
 "photos/151.jpg": "117186ffd13f9a7b9b1a1467d6a207a11f07080b56f4fef6e89abaf11e7af68f",
 "photos/152.jpg": "b23f46de69e8ab4d49ed3f8694dd0bb28f3ab7840e232f30fc852affbc398a43",
 "photos/153.jpg": "9dca5d43d823927010dfe891d4f1972cf2aecca64265b56268702a304ea862fc",
 "photos/154.jpg": "de9c38f88aba8aa3df2c0e886a11b3fcdfa5d9a2004401d4cabb19fb00de2dab",
 "photos/155.jpg": "b223c2492719ea0de94b143e22e3f334016fa095bb04c6803ce80799898f76dd",
 "photos/156.jpg": "eedcbf5db6ddd68d1f0284a84e27865f3c8cbaa4c19cee982aba7bd505bcf9a2",
 "photos/157.jpg": "ced27e3efa0257666a4fe1e0ab2307a76b12a7aa87a0430bfcaa33071fd77d4d",
 "photos/158.jpg": "11c8244df37b0e6e3ad44dde7b4c3a68f3e4c0cc64b038f37397868af4b700b1",
 "photos/160.jpg": "5317960c9a081dcc9fdd60e54699ac0a4f0525c6aa0a6be6359c32c4792a3864",
 "photos/161.jpg": "4e300969bc0b0ec0c80367ca28449a50e6b7805285e37a2747f21b7cd81db2c6",
 "photos/162.jpg": "44c6a256b162637cda83bddb9b38ed0d77258e13fbab01890f463682f9ee4ff1",
 "photos/163.jpg": "7b398620d0482837a7be217d315fed1f2503e1b19943bcc3edf54255567663c0",
 "photos/164.jpg": "4ce9927d1b689ce1659578d84bd1fafb4064e783e40dab5b112903d57e70776d",
 "photos/165.jpg": "8f8f6b7b3636eb581be863472ff70a271066764b9b796db022b8ab90e602e078"
};
const PREFIX = 'avh-appli-', CACHE = PREFIX + VERSION, HOME = 'index.html';
const url = name => new URL(name, self.registration.scope).href;

self.addEventListener('install', e => e.waitUntil((async () => {
  const store = await caches.open(CACHE);
  try {
    const one = async ([name, sha]) => {
      const r = await fetch(url(name), { cache: 'reload' });
      if (!r.ok) throw new Error(`${name} : ${r.status}`);
      const data = await r.arrayBuffer(), sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(b => b.toString(16).padStart(2, '0')).join('');
      if (sum !== sha) throw new Error(`${name} : pas encore la bonne version`);
      await store.put(url(name), new Response(data, { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }));
    };
    const all = Object.entries(FILES);   // 8 fichiers à la fois : une centaine, avec les portraits
    for (let i = 0; i < all.length; i += 8) await Promise.all(all.slice(i, i + 8).map(one));
  } catch (x) { await caches.delete(CACHE); throw x; }
})()));

// La nouvelle version attend que l'appli soit refermée, ou que l'utilisateur touche « Mettre à jour » (jamais pendant un enregistrement).
self.addEventListener('message', e => { if (e.data === 'mettre-a-jour') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
})()));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const at = new URL(e.request.url), scope = new URL(self.registration.scope);
  if (at.origin !== scope.origin || !at.pathname.startsWith(scope.pathname)) return;
  const name = decodeURIComponent(at.pathname.slice(scope.pathname.length)) || HOME;
  if (!Object.prototype.hasOwnProperty.call(FILES, name)) return;
  e.respondWith(caches.open(CACHE).then(s => s.match(url(name))).then(r => r || fetch(e.request)));
});
