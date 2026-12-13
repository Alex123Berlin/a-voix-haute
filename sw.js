'use strict';
// GARDE L'APPLI SUR LE TÉLÉPHONE, pour qu'elle s'ouvre sans réseau (mode Avion, sous-sol).
// Fichier fabriqué par « outils/preparer-en-ligne.js » : ne pas le modifier à la main dans « en-ligne ».
// Ne garde QUE les fichiers de l'appli listés ci-dessous. Les interviews, les clés et les appels à Groq, ElevenLabs,
// Wikipédia ou aux modèles ne passent jamais par ici.
// VERSION change dès qu'un seul fichier change. Chaque fichier est comparé à son empreinte : si l'envoi sur GitHub est
// incomplet ou en retard, la nouvelle version n'est pas installée et l'ancienne continue de marcher.
const VERSION = 'b90ac18df8', FILES = {
 "index.html": "1b7881ed842b9bdc325da089c7fc382c28a999a6b3a09122324dc6c1534cd72b",
 "manifest.webmanifest": "277f342fc663cf3c774392e5e9a105d0dd4effd05d60ce99aee44577aadcbd03",
 "icone-180.png": "5cbe14cd4bf4d8497de5ea730f87ada2a6278d0af31d8c321d17980007e73c77",
 "icone-512.png": "c68b3a39645bf15fe050fe969b9a640e67406d988e042d3887cd317654db85ab",
 "photos/CREDITS.txt": "441b64d1c177256f0dd407c10d4b201acef6736a1c8ee6dcdf07218377238b24",
 "moteur/citations.js": "bef97a87de47ca9b7938e7f1c11597265d3d7e5691cc6e1bf7f3cd0d917f562f",
 "moteur/moteur.js": "ffb2fb62bc6bf27f77d9420575dfdfbbae5578272679042ab3ca3a12fdbb1b2d",
 "moteur/sauvegarde.js": "d4888b3797bf35164a79b5e516b44d10cf3c7976ebc66d16541b5b846d0eb66c",
 "moteur/ecrans.js": "4d7bca631d5e5716d949e05722b6325b1857f5ee2c702e06be50a36e528d5bed",
 "moteur/voix.js": "fd5c1c19af13ed6583c5159f4ae62ca4df23e24cb6e6b0c79ee116316609d623",
 "moteur/resume-long.js": "8d42fbced510ac49f64dd7d6aac41d1ca94743ad4cd182e0af6680d90aee8452",
 "moteur/resume.js": "cd0f0bae2ab12af5fff96193d92a6ae4c3749a407c2f920cd5a312a0321c80cb",
 "moteur/p16.js": "757f37d0674a8bd6179b6928fd12076a238f26cb3ff0f0258f29997ad4a0ebd7",
 "moteur/voix-sens.js": "aa78653fd2cc94392faa1ec40b06b46c820086b822e5c04063ec7596c556441d",
 "moteur/p16-resultat.js": "5226c1c887bb3ebd207da5c8c7bdc1ab0db652d34e6e837ce8d60ea7da644a72",
 "moteur/navigation.js": "adcc3262b84847dcdef7f48d934e4d365488ef0155bf264317e40f744c49d7c9",
 "moteur/ia.worker.js": "06213155e29cc2fe61674efa8801bb4f239ec2fbaa93079c51a5bbf35f490136",
 "moteur/tic.worker.js": "fac4a96f1bc3d6e2c40b020d8be1432d33743a1616c2db469441c65b1acfe85b",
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
 "photos/18.jpg": "51a44b9424517410b1c6b2229ed517ace5fcdfe6583375bad3e0f28d260a071c",
 "photos/19.jpg": "64013aabe6c4cbd38c07d6f54202f355da3c1e600aa4e53cc9aad98270470bbf",
 "photos/20.jpg": "a61ca76da982f949548372d0584aa0d392e7040126880da7d852a8dc5736ce41",
 "photos/21.jpg": "8a4e2542df42b59898003c5c1514d9adb068aa6d36b8c57b4a93752ecb1a5eb5",
 "photos/22.jpg": "05dcb8eac84ecdd9a7ef2bacddd8286bd68750c14e8239ce7067bb5edcee285f",
 "photos/23.jpg": "5a49c20f23ff25fdc8c61e8f052d157b50fa1e0f017530a454332573fc010328",
 "photos/24.jpg": "dea2554bd5f4893380cd7c84ba87eb99aa57ab6270e44d87644e13921b09aea9",
 "photos/25.jpg": "494b9172a0d008c9f36d32d667d9cd932e871471b7d52d7aa651181d99e92b3f",
 "photos/26.jpg": "f70be574c824604ca513aa6e2260ac1842047dd9121a7ee139b6a55ec91926ef",
 "photos/27.jpg": "a68b0e345725b18fb03815d4edff4e69fb6f103f474fbd790a044cda22a06e5b",
 "photos/28.jpg": "88c5dd0544db043291f316dc3f9467ee45b29b78300f07f8b17008adaa43be3d",
 "photos/29.jpg": "e83df94b1c05ef5d2fb6ec7d02e1895c44ec46dfeb0046de67494112e7cda120",
 "photos/30.jpg": "be366e575a688b91439a7764466d9d79e07f5552b1a90cad4c0582f4fc64ae8c",
 "photos/31.jpg": "b6d2866a4c4d0bcab10876e83c96a7efd009c2916a902cb0ff76f410df496af5",
 "photos/32.jpg": "1eb79b3f44644bd8d94aacff759adb55855f2f0f9fc6f224f3a34d2a0b91fc94",
 "photos/33.jpg": "4d1d5623d2572570ce0a7b0d9aacee36ca6fd36fd7c0a82e7c9e74c0c4ba69fd",
 "photos/34.jpg": "3b8cee148debe3a3213b0937d49a5330e4c0706f7ffe123e30899b225090c2cd",
 "photos/35.jpg": "b2e55fde331f431dbf9af160ee607b4b9b631cc77b8815b87b8f0d3dc1e98446",
 "photos/36.jpg": "d5462b50cabf4f556150bb07c3ea0452dbd8f1b7a9a59ab6b921facc3dbef009",
 "photos/37.jpg": "fcd664e7f45cf464038c4e6ebf292128db06189c35eb531522b0a5729d48bc95",
 "photos/38.jpg": "098a491cd8ea0df9ea29f3a35e9220179e58a5a877bcb893277f2836ee8a570b",
 "photos/39.jpg": "95f88694e7ac1236ef0372b76d898e6a67a05b5ee4f0e8ed19d4af9c27eb3d7d",
 "photos/40.jpg": "fd188fe31396817dc908f905b4b5bf1a3615ba1d8441e516f6baf349761add20",
 "photos/41.jpg": "e67a6e3373eecdb76181fb70fd4992caabd241e6377ac7eb07b3db8cbc91e32f",
 "photos/42.jpg": "3cb45f7429cfd0f809c9d462756c30a51182a483e3955f0d459ad2f230f16098",
 "photos/43.jpg": "08c0f5f15caac4969cc74cd2a327928fecba0555fcd426c49c33ad6a84844110",
 "photos/44.jpg": "145a7b50f5c42484c30abec25b94112e12792ab501786641e097506c04a4532a",
 "photos/45.jpg": "a9f6de34ad985eec066d29ec31a4ca4f1bbf95be608f0a5f5650151301501787",
 "photos/46.jpg": "32da92a6a35df86c34b723dfb8b66d894594b4292b170c2bde99a7ab83e891d7",
 "photos/47.jpg": "590aa18feaf504784a01df6cddd94865b914d5fb43f8391195c0f54de57302a2",
 "photos/48.jpg": "a3d0548d57e4ff4cc3c1c15a212586d371e3e5f6f3a943897e3c594b2f0fe168",
 "photos/49.jpg": "02c974c2ef4017d93674e154d468e460d6af1c139e189d70aa89f0569b12538c",
 "photos/50.jpg": "51448dbd944ec56c2e1ac98db89c07f44d6389ce2f7c402c2c641ad976cc9c37",
 "photos/51.jpg": "58c0b6ae436bcbf022041894d8dca2743a9d2e0be5a6cb4384b7c77c179aeb4d",
 "photos/52.jpg": "d9c1832f1bba3fe75ec06774e9ced5ba5e27237991c0b9ce0d3a55f16b1a405a",
 "photos/53.jpg": "42047345d00ea8e4f8aa12ba458191bc6e3ab4280cb2c7ef16337ec1c96bcdbc",
 "photos/54.jpg": "a814ec5a4001f5318824bb873a9368b49f91033304f7a1512fdb1f697d97fa5b",
 "photos/55.jpg": "59fa4198770772b9255efe3df70aded56887756ba7aa36f160f5e0b6055a1712",
 "photos/56.jpg": "f0c655e01d23d0c07651956f1d1915c43f76da3b81deae90aed68e8272a0db54",
 "photos/57.jpg": "34d24fb83250f161869467032ae4cc1502e10fc4df0a0feeaddbb2bd6a148db1",
 "photos/58.jpg": "83bb6c7a118932707cf49754c86ede122e226e6c6c23361e362e31863c62baf1",
 "photos/59.jpg": "d9605d379683a13916b0921f9f82e30c7ca7adb66938c6d616a919798c0ef7e0",
 "photos/60.jpg": "147513237cfa1fe7bfac77005da23d017aff85df8bb4e126590dd5723d6406e4",
 "photos/61.jpg": "309a9686250b42974165138068962e7e049af3d7c93cb05425f5058c3e355bc3",
 "photos/62.jpg": "22c0dcfcaa067e630e592a158d9c45b079fc97b77d16eb8632c3baf83ab0cfdb",
 "photos/63.jpg": "ec137837f89b38d8cedff69262b6925e292e797e60de5334dd32a6d4274fd9f9",
 "photos/64.jpg": "e1ce6fe3a294aed08d063e8603fa19dd7b14cd08d46f71d2c88fa9b331f30df8",
 "photos/65.jpg": "578e923565300935975c836752c888f342f56ce205d22db59ffe6eb3896ed702",
 "photos/66.jpg": "e5c586561c75fc8754cc35a7a9f43715e4beea598a7cdb18be69b96e09da755b",
 "photos/67.jpg": "c33b83cd1f2e7f664ccc9e759d7d7b61275a4746bfde12a8f5c68fc9a6002365",
 "photos/68.jpg": "89051c22285f8fe8fa5037ab8c71fe02a69f4823b4f51c2d5919e0166bc854ad",
 "photos/69.jpg": "4499e6f40acc5650173c9d576c42b39815fab6fb5cde0d883b67c0cd8d7aa70b",
 "photos/70.jpg": "4187a78db7247afd4434e9440a97ee2a6260337546217f628e5b36052193705d",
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
