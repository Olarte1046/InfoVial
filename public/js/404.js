/**
 * InfoVial - 404 / checkout stub (E2).
 *
 * Online payments are intentionally disabled for now: every paid plan CTA
 * points to /checkout, which is rewritten to this page. When a payment
 * provider is approved, replace the /checkout rewrite in vercel.json and
 * netlify.toml with the real checkout flow.
 */
(function () {
    'use strict';

    function setText(id, text) {
        var el = document.getElementById(id);
        if (el) el.textContent = text;
    }

    function apply() {
        var path = window.location.pathname.replace(/\/+$/, '') || '/';
        var isCheckout = path === '/checkout' || path.indexOf('/checkout/') === 0;

        if (!isCheckout) return;

        document.title = 'InfoVial - Pagos en línea no disponibles';
        setText('notfound-kicker', 'Próximamente');
        setText('notfound-title', 'Los pagos en línea aún no están disponibles');
        setText(
            'notfound-desc',
            'Estamos terminando de habilitar la pasarela de pagos. Durante el piloto, ' +
            'la activación de los planes pagados se realiza manualmente por el equipo de InfoVial. ' +
            'Puedes comenzar con el plan Gratis o escribirnos para activar tu plan.'
        );

        var primary = document.getElementById('notfound-primary');
        if (primary) {
            primary.textContent = 'Escribir al equipo';
            primary.href = 'mailto:alejandroolarte1046@gmail.com?subject=InfoVial%20-%20Activaci%C3%B3n%20de%20plan';
        }

        var secondary = document.getElementById('notfound-secondary');
        if (secondary) {
            secondary.textContent = 'Ver planes';
            secondary.href = '/planes';
        }

        var tertiary = document.getElementById('notfound-tertiary');
        if (tertiary) {
            tertiary.textContent = 'Comenzar gratis';
            tertiary.href = '/step1.html';
        }
    }

    document.addEventListener('DOMContentLoaded', apply);
})();
