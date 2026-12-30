/**
 * InfoVial - public plans page (E2/E5).
 * Renders window.INFOVIAL_PLANS with safe DOM APIs (no innerHTML).
 */
(function () {
    'use strict';

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }

    function priceBlock(plan) {
        var wrap = el('div');

        if (plan.id === 'empresarial') {
            var desde = el('div', 'plan-price');
            desde.appendChild(document.createTextNode('Desde ' + window.formatCop(plan.precioDesde) + ' '));
            desde.appendChild(el('small', null, 'COP / persona / año'));
            wrap.appendChild(desde);
        } else {
            var price = el('div', 'plan-price');
            price.appendChild(document.createTextNode(window.formatCop(plan.precioAnual) + ' '));
            price.appendChild(el('small', null, 'COP / año'));
            wrap.appendChild(price);
        }

        wrap.appendChild(el('div', 'plan-price-note', plan.precioNota || ''));
        return wrap;
    }

    function renderPlans() {
        var grid = document.getElementById('plans-grid');
        var plans = window.INFOVIAL_PLANS;

        if (!grid || !Array.isArray(plans)) return;

        grid.replaceChildren();

        plans.forEach(function (plan) {
            var card = el('article', 'plan-card animate-fade' + (plan.destacado ? ' featured' : ''));
            card.dataset.planId = plan.id;

            if (plan.destacado) {
                card.appendChild(el('span', 'plan-flag', 'Más elegido'));
            }

            card.appendChild(el('h2', null, plan.nombre));
            card.appendChild(el('p', 'plan-desc', plan.descripcion));
            card.appendChild(priceBlock(plan));

            var list = el('ul', 'plan-feature-list');
            (plan.features || []).forEach(function (feature) {
                list.appendChild(el('li', null, feature));
            });
            card.appendChild(list);

            var cta = el('a', plan.id === 'free' ? 'btn btn-outline' : 'btn btn-primary', plan.cta);
            cta.href = plan.href;
            cta.dataset.planCta = plan.id;
            card.appendChild(cta);

            grid.appendChild(card);
        });
    }

    document.addEventListener('DOMContentLoaded', renderPlans);
})();
