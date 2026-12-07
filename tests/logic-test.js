const fs = require('fs');
const html = fs.readFileSync(__dirname + '/../assets/index.html', 'utf8');
const m = html.match(/<script id="logic-js">([\s\S]*?)<\/script>/);
if (!m) { console.error('FAIL: no logic-js block'); process.exit(1); }
eval(m[1]);
let pass = 0, fail = 0;
function t(name, cond) { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name); } }

// randomLocalPart
const r1 = randomLocalPart(12), r2 = randomLocalPart(12);
t('randomLocalPart length 12', r1.length === 12);
t('randomLocalPart charset', /^[a-z][a-z0-9]{11}$/.test(r1));
t('randomLocalPart varies', r1 !== r2);
t('randomLocalPart valid email local', /^[a-z0-9._-]+$/.test(randomLocalPart(20)));

// generatePassword
const p = generatePassword(18);
t('generatePassword length 18', p.length === 18);
t('generatePassword varies', p !== generatePassword(18));

// parseHydraMembers
const hydra = JSON.stringify({"hydra:member":[{domain:"fldubai.com"},{domain:"x.com"}], "hydra:totalItems":2});
t('hydra parses members', parseHydraMembers(hydra).length === 2 && parseHydraMembers(hydra)[0].domain === "fldubai.com");
t('hydra bad json -> []', Array.isArray(parseHydraMembers("not json")) && parseHydraMembers("not json").length === 0);
t('hydra array fallback', parseHydraMembers("[1,2]").length === 2);

// detectCode
t('code with keyword EN', detectCode("Your verification code is 482913.") === "482913");
t('code with keyword ES', detectCode("Tu código de verificación es 771204, úsalo pronto") === "771204");
t('code 4 digits with keyword', detectCode("code: 3851") === "3851");
t('no code in plain text', detectCode("Hola, gracias por registrarte en nuestra tienda") === null);
t('year is not a code', detectCode("En 2026 lanzamos el producto el 14 de noviembre") === null);
t('prefers keyword code over order number', detectCode("Pedido 123456 confirmado. Tu código es 9021") === "9021");

// sanitizeHtml
t('sanitizer strips script', !sanitizeHtml('<p>hola</p><script>alert(1)</script>').includes('<script'));
t('sanitizer strips onerror', !sanitizeHtml('<img src=x onerror=alert(1)>').includes('onerror'));
t('sanitizer keeps text', sanitizeHtml('<p>Hola <b>mundo</b></p>').includes('mundo'));

// fmtSize / dates / esc
t('fmtSize KB', fmtSize(2048) === "2 KB");
t('fmtSize empty', fmtSize(null) === "");
t('esc escapes html', esc('<a>&"') === '&lt;a&gt;&amp;&quot;');
t('fmtDate returns string', typeof fmtDate(new Date().toISOString()) === 'string');

// ===== v1.1: selector unificado -> proveedor =====
t('picker mailtm', (() => { const p = parsePickerValue(pickerValue('mailtm', 'fldubai.com')); return p.provider === 'mailtm' && p.domain === 'fldubai.com' && p.variado === false; })());
t('picker tmio', (() => { const p = parsePickerValue(pickerValue('tmio', 'tanpony.com')); return p.provider === 'tmio' && p.domain === 'tanpony.com' && p.variado === false; })());
t('picker lol es variado', (() => { const p = parsePickerValue(pickerValue('lol', '')); return p.provider === 'lol' && p.domain === '' && p.variado === true; })());
t('picker valor raro cae a mailtm', parsePickerValue('xyz').provider === 'mailtm' && parsePickerValue('').variado === false);

// ===== v1.1: migración de buzones de la v1.0 =====
const oldBox = {id: 'abc', address: 'viejo@fldubai.com', password: 'secreto', createdAt: '2026-11-14T00:00:00.000Z'};
const mig = migrateBox(oldBox);
t('migración asigna provider mailtm', mig.provider === 'mailtm');
t('migración conserva address/password/id', mig.address === oldBox.address && mig.password === 'secreto' && mig.id === 'abc');
t('migración no muta el original', oldBox.provider === undefined);
t('migración respeta provider existente', migrateBox({provider: 'tmio', address: 'a@b.co', token: 'tk'}).provider === 'tmio');
t('migración completa token vacío', migrateBox({provider: 'lol', address: 'a@b.co'}).token === '');

// ===== v1.1: parser temp-mail.io (arreglo) =====
const tmioSample = JSON.stringify([
  {id: 'm1', from: 'Pepe Perez <pepe@tienda.com>', subject: 'Tu código', body: 'Tu código de verificación es 445566', created_at: 1760000000, attachments: [{filename: 'factura.pdf', size: 2048}]},
  {_id: 'm2', from: {address: 'noreply@x.io', name: 'X IO'}, subject: 'Hola', text: 'cuerpo plano', date: '2026-11-14T10:00:00.000Z', seen: true},
  {from: 'simple@correo.com', subject: 'Sin id ni fecha', html: '<p>HTML</p>'}
]);
const tm = parseTmioMessages(tmioSample);
t('tmio parsea 3 mensajes', tm.length === 3);
t('tmio from con nombre', tm[0].from === 'pepe@tienda.com' && tm[0].fromName === 'Pepe Perez');
t('tmio body como texto', tm[0].text.includes('445566'));
t('tmio fecha unix a ISO', tm[0].date.startsWith('2025-') && tm[0].date.endsWith('Z'));
t('tmio adjunto normalizado', tm[0].attachments.length === 1 && tm[0].attachments[0].filename === 'factura.pdf' && tm[0].attachments[0].size === 2048);
t('tmio from objeto', tm[1].from === 'noreply@x.io' && tm[1].fromName === 'X IO');
t('tmio _id y seen', tm[1].id === 'm2' && tm[1].seen === true);
t('tmio id sintético estable', tm[2].id.length > 1 && parseTmioMessages(tmioSample)[2].id === tm[2].id);
t('tmio html desde body', tm[2].html.includes('<p>HTML</p>'));
t('tmio error 101 -> []', parseTmioMessages('{"code":101,"message":"Email not found"}').length === 0);
t('tmio json roto -> []', parseTmioMessages('no-json').length === 0);
t('tmio código detectable en su texto', detectCode(tm[0].subject + '\n' + tm[0].text) === '445566');

// ===== v1.1: parser TempMail.lol ({emails}) =====
const lolSample = JSON.stringify({emails: [
  {from: 'seguridad@app.com', to: 'user@k80.arcadehearth.com', subject: 'Verifica tu cuenta', body: 'Tu código es 902133', html: '', date: 1760000100},
  {from: 'Ana <ana@correo.es>', subject: 'Foto', html: '<b>foto</b>', date: '2026-11-14T09:00:00.000Z'}
], expired: false});
const lm = parseLolMessages(lolSample);
t('lol parsea {emails}', lm.length === 2);
t('lol campos base', lm[0].from === 'seguridad@app.com' && lm[0].subject === 'Verifica tu cuenta' && lm[0].to === 'user@k80.arcadehearth.com');
t('lol fecha unix', lm[0].date.endsWith('Z') && lm[0].date.length === 24);
t('lol html guardado', lm[1].html === '<b>foto</b>');
t('lol código detectable', detectCode(lm[0].subject + '\n' + lm[0].body) === null && detectCode(lm[0].subject + '\n' + lm[0].text) === '902133');
t('lol json roto -> []', parseLolMessages('{').length === 0);
t('lol expirado sin emails -> []', parseLolMessages('{"emails":[],"expired":true}').length === 0);

// ===== v1.1: estado local de leídos / borrados =====
const baseMsgs = [{id: 'a', seen: false}, {id: 'b', seen: false}, {id: 'c', seen: true}];
const applied = applyLocalState(JSON.parse(JSON.stringify(baseMsgs)), ['a'], ['b']);
t('estado local filtra borrados', applied.length === 2 && applied.every(m => m.id !== 'b'));
t('estado local marca leído', applied.find(m => m.id === 'a').seen === true && applied.find(m => m.id === 'c').seen === true);
t('estado local sin listas no cambia', applyLocalState(JSON.parse(JSON.stringify(baseMsgs)), null, null).length === 3);

// ===== v1.2: selector con Guerrilla y TempMail.plus =====
t('picker grr', (() => { const p = parsePickerValue(pickerValue('grr', 'grr.la')); return p.provider === 'grr' && p.domain === 'grr.la' && p.variado === false; })());
t('picker plus', (() => { const p = parsePickerValue(pickerValue('plus', 'fex.plus')); return p.provider === 'plus' && p.domain === 'fex.plus' && p.variado === false; })());
t('picker proveedor inventado cae a mailtm', parsePickerValue('nope|x.com').provider === 'mailtm');

// ===== v1.2: parser Guerrilla Mail (check_email) =====
const grrSample = JSON.stringify({list: [
  {mail_id: '101', mail_from: 'no-reply@tienda.com', mail_subject: 'Tu código de acceso', mail_excerpt: 'Tu código es 314159', mail_timestamp: 1760000200, mail_read: '0', mail_date: '04:30:11'},
  {mail_id: '102', mail_from: 'Ana <ana@correo.es>', mail_subject: 'Ya leído', mail_excerpt: 'hola', mail_timestamp: 1760000300, mail_read: '1', mail_date: '04:31:00'}
]});
const gm = parseGrrMessages(grrSample);
t('grr parsea lista', gm.length === 2);
t('grr campos base', gm[0].id === '101' && gm[0].from === 'no-reply@tienda.com' && gm[0].subject === 'Tu código de acceso');
t('grr intro desde excerpt', gm[0].intro.includes('314159'));
t('grr fecha desde timestamp', gm[0].date.endsWith('Z') && gm[0].date.length === 24);
t('grr leído según mail_read', gm[0].seen === false && gm[1].seen === true);
t('grr from con nombre', gm[1].from === 'ana@correo.es' && gm[1].fromName === 'Ana');
t('grr sin lista -> []', parseGrrMessages('{"error":"x"}').length === 0 && parseGrrMessages('no-json').length === 0);

// ===== v1.2: parser TempMail.plus (/api/mails) =====
const plusSample = JSON.stringify({count: 2, result: true, mail_list: [
  {mail_id: 55, from_mail: 'seguridad@app.com', from_name: 'Seguridad App', subject: 'Verifica', text: 'Tu código de verificación es 271828', time: 1760000400},
  {mail_id: 56, from_mail: 'simple@correo.com', from_name: '', subject: 'Plano', text: 'cuerpo', time: 1760000500}
]});
const pm = parsePlusMessages(plusSample);
t('plus parsea mail_list', pm.length === 2);
t('plus campos base', pm[0].id === '55' && pm[0].from === 'seguridad@app.com' && pm[0].subject === 'Verifica');
t('plus from con nombre', pm[0].fromName === 'Seguridad App');
t('plus texto e intro', pm[0].text.includes('271828') && pm[0].intro.includes('271828'));
t('plus código detectable', detectCode(pm[0].subject + '\n' + pm[0].text) === '271828');
t('plus fecha desde time', pm[0].date.endsWith('Z') && pm[0].date.length === 24);
t('plus bandeja vacía -> []', parsePlusMessages('{"count":0,"mail_list":[],"result":true}').length === 0);
t('plus json roto -> []', parsePlusMessages('{').length === 0);
const plusDetail = parsePlusDetail(JSON.stringify({mail_id: 55, from_mail: 'seguridad@app.com', from_name: 'Seguridad App', subject: 'Verifica', text: 'plano', html: '<p>Tu código es <b>271828</b></p>', time: 1760000400}));
t('plus detalle con html', !!plusDetail && plusDetail.html.includes('<b>271828</b>') && plusDetail.id === '55');
t('plus detalle roto -> null', parsePlusDetail('no-json') === null);

// ===== v1.4: números Quackr =====
const qSample = '<a href="/temporary-numbers/united-states/17019976600">a</a>' +
  '<a href="/temporary-numbers/united-states/17759802006">b</a>' +
  '<a href="/temporary-numbers/united-states/17019976600">dup</a>' +
  '<a href="/temporary-numbers/united-states/offline">x</a>' +
  '<a href="/temporary-numbers/canada/14165551234">otro país</a>';
const qn = parseQuackrNumbers(qSample, 'united-states');
t('quackr parsea números USA', qn.length === 2 && qn[0] === '17019976600' && qn[1] === '17759802006');
t('quackr sin coincidencias -> []', parseQuackrNumbers('<p>nada</p>', 'united-states').length === 0 && parseQuackrNumbers('', 'united-states').length === 0 && parseQuackrNumbers(null, 'united-states').length === 0);
t('fmtUS formatea', fmtUS('17019976600') === '+1 (701) 997-6600');
t('fmtUS raro no rompe', fmtUS('123') === '+123' && fmtUS('') === '+');
t('quackr url del número', quackrNumberUrl('united-states', '17019976600') === 'https://quackr.io/temporary-numbers/united-states/17019976600');

// ===== v1.5: números por país =====
t('países incluye USA, Canadá y México', ['united-states', 'canada', 'mexico'].every(function(s){ return QUACKR_COUNTRIES.some(function(c){ return c[0] === s; }); }));
t('países: 31 países', QUACKR_COUNTRIES.length === 31);
t('nombre de país', quackrCountryName('mexico') === 'México' && quackrCountryName('united-kingdom') === 'Reino Unido' && quackrCountryName('xyz') === 'xyz');
t('url de lista por país', quackrListUrl('spain') === 'https://quackr.io/temporary-numbers/spain');
const mxSample = '<a href="/temporary-numbers/mexico/5215500000000">m</a><a href="/temporary-numbers/united-states/17019976600">u</a>';
t('quackr parsea México sin mezclar USA', JSON.stringify(parseQuackrNumbers(mxSample, 'mexico')) === '["5215500000000"]');
t('fmtPhone NANP usa fmtUS', fmtPhone('canada', '14165550123') === '+1 (416) 555-0123');
t('fmtPhone internacional simple', fmtPhone('united-kingdom', '447700900123') === '+447700900123');
t('HTML tiene selector de país', html.includes('id="selCountry"'));

// ===== v1.4: estructura de vistas (par CSS compartido + secciones) =====
t('CSS: .view oculta por defecto', /\.view\{display:none;?\}/.test(html));
t('CSS: .view.on visible', /\.view\.on\{display:block/.test(html));
const viewsMatch = html.match(/var views = \[([^\]]+)\]/);
const viewNames = viewsMatch ? viewsMatch[1].replace(/["\s]/g, '').split(',') : [];
t('showView lista vistas', viewNames.length >= 9 && viewNames.includes('numeros') && viewNames.includes('sms'));
viewNames.forEach(function(v){
  t('existe sección view-' + v, html.includes('<section class="view" id="view-' + v + '"'));
});
t('tabbar tiene pestaña numeros', html.includes('data-tab="numeros"'));
t('TAB_TITLES incluye numeros', /numeros:"Números SMS"/.test(html));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
