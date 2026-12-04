// App local: node --test tests/browser/communityModal.browser.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:4173/es/';
const captures = new URL('../../node_modules/.cache/modal-usability/', import.meta.url).pathname;
mkdirSync(captures, { recursive: true });

async function usingBrowser(viewport, run) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await run(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

async function open(page, id) {
  await page.goto(`${base}?community=${id}`, { waitUntil: 'domcontentloaded' });
  const modal = page.locator('.community-modal-overlay[open]');
  await modal.waitFor();
  await modal.locator('.community-modal-box').evaluate(el => Promise.all(el.getAnimations().map(anim => anim.finished)));
  return modal;
}

for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`fichas completas y escuetas a ${viewport.width}px`, { timeout: 60000 }, async () => {
    await usingBrowser(viewport, async page => {
      await page.route('https://eventos.wiki/organizations/netcoreconf/events.json', route => route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: { events: [{ id: 'netcore-test', name: 'NetCoreConf Barcelona', startDate: '2099-12-12T09:00:00Z' }] },
      }));
      const modal = await open(page, 363);
      const header = modal.locator('.community-modal-header');
      const body = modal.locator('.community-modal-body');
      const close = modal.getByRole('button', { name: 'Cerrar', exact: true });
      const description = modal.locator('.community-modal-summary');
      // Todas las secciones se pliegan, con el mismo control: <summary> en todas.
      const contact = modal.locator('.community-modal-contact > summary');
      const agenda = modal.locator('.community-modal-ote > summary');
      const email = modal.getByRole('link', { name: 'Enviar correo' });
      const jump = modal.getByRole('button', { name: 'Ir a eventos' });
      const data = modal.locator('.community-modal-data > summary');
      const dataBody = modal.locator('.community-modal-data > .community-modal-sec-body');
      const aboutRecord = modal.locator('.community-modal-record > summary');
      assert.equal(await close.evaluate(el => document.activeElement === el), true);
      assert.ok((await close.boundingBox()).width >= 44);
      assert.ok((await close.boundingBox()).height >= 44);
      assert.equal(await header.getByText('Madrid').count(), 0);
      assert.equal(await description.isVisible(), true);
      const bodyBox = await body.boundingBox();
      const descriptionBox = await description.boundingBox();
      assert.ok(descriptionBox.y + descriptionBox.height < bodyBox.y + bodyBox.height);
      assert.ok(bodyBox.height > 180);
      // Un solo mecanismo: cada sección es un <details> con su chevron, en los dos tamaños.
      assert.equal(await modal.locator('.community-modal-sec:not(details)').count(), 0);
      assert.equal(await modal.locator('.community-modal-sec > summary').count(),
        await modal.locator('.community-modal-sec').count());
      // Sólo descripción y "de qué va" nacen abiertas; el resto, cerrado.
      assert.deepEqual(await modal.locator('.community-modal-sec[open]')
        .evaluateAll(list => list.map(el => el.className.includes('community-modal-sec--lead') ? 'lead' : 'about')),
        ['lead', 'about']);
      assert.equal(await dataBody.isVisible(), false);
      assert.equal(await aboutRecord.evaluate(el => el.parentElement.open), false);
      assert.equal(await email.count(), 0);
      assert.equal(await modal.getByRole('button', { name: 'Añadir al calendario', exact: true }).count(), 0);
      for (const head of [data, contact, agenda, aboutRecord]) {
        assert.equal(await head.locator('i[aria-hidden="true"]').count(), 1);
      }
      await agenda.getByText('Próximos eventos', { exact: true }).waitFor();
      await modal.locator('.community-modal-box').screenshot({ path: `${captures}netcore-apertura-${viewport.width}.png` });
      await contact.click();
      assert.equal(await email.getAttribute('href'), 'mailto:info@netcoreconf.com');
      assert.ok(await email.evaluate(el => el.getBoundingClientRect().top >
        document.querySelector('.community-modal-about').getBoundingClientRect().bottom));
      await modal.locator('.community-modal-box').screenshot({ path: `${captures}netcore-nueva-${viewport.width}.png` });

      // "Ir a eventos" tiene que abrir la sección además de llevar el foco: ahora nace cerrada.
      await jump.click();
      assert.equal(await agenda.evaluate(el => el.parentElement.open && document.activeElement === el), true);
      assert.ok(await body.evaluate(el => el.scrollTop > 0) || viewport.width === 1440);
      // Repartido por ámbito: lo del evento dentro de su tarjeta, lo de la agenda entera aparte.
      const eventCard = modal.locator('.community-modal-ote-card');
      const feedActions = modal.locator('.community-modal-ote-actions--feed');
      const agendaLink = feedActions.locator('a[href*="eventos.wiki/organizations/netcoreconf"]');
      const calendar = eventCard.getByRole('button', { name: 'Añadir este evento', exact: true });
      const follow = feedActions.getByRole('button', { name: 'Suscribirse', exact: true });
      await follow.waitFor();
      assert.equal(await agendaLink.getAttribute('href'), 'https://eventos.wiki/organizations/netcoreconf');
      assert.match(await agendaLink.innerText(), /Eventos\.wiki/i);
      // Suscribirse a toda la agenda por querer apuntar una fecha es lo que el reparto evita.
      assert.equal(await eventCard.getByRole('button', { name: 'Suscribirse' }).count(), 0);
      assert.equal(await eventCard.evaluate(el => el.scrollWidth <= el.clientWidth), true);
      // El botón vive en la tarjeta pero fuera de la región que el carrusel reanuncia.
      assert.equal(await calendar.evaluate(el => el.closest('[aria-live]')), null);
      assert.equal(await feedActions.evaluate(el => el.scrollWidth <= el.clientWidth), true);
      // La procedencia cierra la propia línea del evento: ni en el título, ni al pie, ni suelta.
      const source = modal.locator('.community-modal-ote-line > .community-modal-ote-source');
      assert.match(await source.innerText(), /vía eventos\.wiki/);
      // La cabecera sí lleva indicativo, pero no la atribución: ahí va el número de canales y
      // la fecha del próximo evento, que es lo que decide si abrir la sección plegada.
      assert.equal(await modal.locator('.community-modal-sec-head').filter({ hasText: 'vía eventos.wiki' }).count(), 0);
      assert.match(await modal.locator('.community-modal-contact > summary .community-modal-sec-meta').innerText(), /^\d+$/);
      assert.match(await modal.locator('.community-modal-ote > summary .community-modal-sec-meta').innerText(), /dic|dec/i);
      // Donde el indicativo sería siempre el mismo número no se pinta: sería ruido.
      assert.equal(await modal.locator('.community-modal-data > summary .community-modal-sec-meta').count(), 0);
      assert.equal(await modal.locator('.community-modal-record > summary .community-modal-sec-meta').count(), 0);
      // Los controles del carrusel viven a la altura del evento, no sobre el título.
      assert.equal(await modal.locator('.community-modal-sec-head .community-modal-ote-prev').count(), 0);
      await modal.locator('.community-modal-box').screenshot({ path: `${captures}netcore-agenda-${viewport.width}.png` });
      await follow.click();
      const reader = feedActions.getByRole('link', { name: 'Explorar en OTE reader', exact: true });
      assert.ok((await reader.getAttribute('href')).startsWith('https://reader.opentechevents.org/'));
      assert.ok((await feedActions.getByRole('link', { name: 'RSS', exact: true }).getAttribute('href'))
        .startsWith('https://convert.opentechevents.org/rss?feed='));
      await follow.click();
      await calendar.click();
      assert.equal(await calendar.getAttribute('aria-expanded'), 'true');
      // Abrir uno cierra el otro: son dos ámbitos, no dos mitades de lo mismo.
      assert.equal(await follow.getAttribute('aria-expanded'), 'false');
      await calendar.click();
      await data.click();
      await dataBody.waitFor();
      const facts = modal.locator('.community-modal-facts');
      assert.match(await facts.innerText(), /Presencial/);
      assert.match(await facts.innerText(), /Madrid, Barcelona y Bilbao/);
      assert.equal(await facts.getByRole('button').count(), 0);
      assert.equal(await facts.getByRole('link').count(), 0);
      assert.equal(await data.locator('..').evaluate(el => getComputedStyle(el).borderTopStyle), 'solid');
      // La descripción abre la ficha: su sección no lleva separador encima.
      assert.equal(await modal.locator('.community-modal-sec--lead')
        .evaluate(el => getComputedStyle(el).borderTopWidth), '0px');
      await data.evaluate(el => el.scrollIntoView({ block: 'start' }));
      await modal.locator('.community-modal-box').screenshot({ path: `${captures}netcore-datos-lectura-${viewport.width}.png` });
      await modal.getByText('Ver sedes en el mapa', { exact: true }).click();
      assert.equal(await modal.getByRole('button', { name: 'Ver Madrid en el mapa' }).count(), 1);
      await close.click();
      await modal.waitFor({ state: 'hidden' });

      await open(page, 229);
      assert.equal(await modal.getByRole('button', { name: 'Ir a eventos' }).count(), 0);
      assert.equal(await modal.locator('a[href*="?edit=229"]').count(), 1);
      // La acción vive en la barra fija, fuera del scroll: se ve sin desplegar ni desplazar nada.
      const review = modal.getByRole('link', { name: 'Revisar ficha' });
      assert.equal(await review.count(), 1);
      assert.equal(await review.evaluate(el => el.closest('.community-modal-body') === null), true);
      const actionsBox = await modal.locator('.community-modal-actions').boundingBox();
      const modalBox = await modal.locator('.community-modal-box').boundingBox();
      assert.ok(Math.abs((actionsBox.y + actionsBox.height) - (modalBox.y + modalBox.height)) < 2);
      await modal.locator('.community-modal-box').screenshot({ path: `${captures}joomla-nueva-${viewport.width}.png` });
      await aboutRecord.click();
      assert.match(await aboutRecord.locator('..').innerText(), /27\/11\/2024/);
      await page.keyboard.press('Escape');
      await modal.waitFor({ state: 'hidden' });
    });
  });
}

test('el teclado queda en la ficha y la sucesora mantiene el modal abierto', { timeout: 60000 }, async () => {
  await usingBrowser({ width: 1440, height: 900 }, async page => {
    const modal = await open(page, 50);
    const successor = modal.getByRole('button', { name: 'Ir a la ficha de Azure Málaga' });
    assert.equal(await successor.count(), 1);
    await successor.click();
    await modal.getByRole('heading', { name: 'Azure Málaga', exact: true }).waitFor();
    assert.equal(await modal.getByRole('button', { name: 'Cerrar', exact: true }).evaluate(el => el === document.activeElement), true);
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab');
      assert.equal(await modal.evaluate(el => {
        const active = document.activeElement;
        return el.contains(active) || active === document.body;
      }), true);
    }
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('.results-summary').evaluate(el => el === document.activeElement), true);
  });
});


test('la agenda vacía indica qué feed se consultó', { timeout: 60000 }, async () => {
  await usingBrowser({ width: 390, height: 844 }, async page => {
    const feedUrl = 'https://eventos.wiki/organizations/netcoreconf/events.json';
    await page.route(feedUrl, route => route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { events: [] },
    }));
    const modal = await open(page, 363);
    await modal.locator('.community-modal-ote > summary').click();
    const note = modal.locator('.community-modal-ote-note').filter({ hasText: 'No se han encontrado' });
    await note.waitFor();
    assert.equal(await note.innerText(), 'No se han encontrado próximos eventos en el feed OTE de eventos.wiki.');
    assert.equal(await note.getByRole('link', { name: 'feed OTE' }).getAttribute('href'), feedUrl);
    assert.equal(await note.getByRole('link', { name: 'eventos.wiki' }).getAttribute('href'), 'https://eventos.wiki');
    assert.equal(await modal.locator('.community-modal-ote .community-modal-sec-meta').count(), 0);
    await modal.locator('.community-modal-ote').screenshot({ path: `${captures}netcore-agenda-vacia-390.png` });
  });
});
