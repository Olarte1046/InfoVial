/**
 * InfoVial - pilot administration panel (E2 / E3).
 *
 * Authorization is enforced in PostgreSQL: get_admin_state(),
 * admin_set_account_plan() and admin_register_kit() all require
 * public.is_platform_admin(). This file only renders what the RPCs return.
 */
(function () {
    'use strict';

    var state = null;
    var session = null;

    var PLAN_TYPE_LABELS = {
        personal: 'Personal',
        family: 'Familiar',
        corporate: 'Empresarial'
    };

    var PROFILE_TYPE_LABELS = {
        self: 'Titular',
        child: 'Hijo/a',
        elder: 'Adulto mayor',
        employee: 'Colaborador',
        other: 'Familiar',
        pet: 'Mascota'
    };

    var KIT_TYPE_LABELS = {
        kit_completo: 'Kit completo',
        llavero: 'Llavero QR',
        tarjeta: 'Tarjeta PVC',
        adhesivo: 'Adhesivo laminado',
        otro: 'Otro'
    };

    var ERROR_MESSAGES = {
        not_authorized: 'Tu cuenta no tiene permisos de administrador.',
        plan_insuficiente_perfiles: 'La cuenta tiene más perfiles humanos de los que permite ese plan. Elimina perfiles o elige un plan mayor.',
        plan_insuficiente_mascotas: 'La cuenta tiene más mascotas de las que permite ese plan. Elimina mascotas o elige un plan mayor.',
        plan_invalido: 'El plan seleccionado no es válido.',
        cuenta_no_encontrada: 'La cuenta ya no existe. Actualiza el panel.',
        kit_code_invalido: 'El código del kit es obligatorio y debe tener máximo 40 caracteres.',
        perfil_no_encontrado: 'No se encontró un perfil con ese slug o Vital ID.',
        invalid_slug: 'El identificador del perfil no es válido.'
    };

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }

    function $(id) {
        return document.getElementById(id);
    }

    function messageOf(err) {
        if (!err) return '';
        return [err.message || '', err.details || '', err.code || ''].join(' ');
    }

    function friendlyError(err) {
        var msg = messageOf(err);

        for (var key in ERROR_MESSAGES) {
            if (Object.prototype.hasOwnProperty.call(ERROR_MESSAGES, key) && msg.indexOf(key) !== -1) {
                return ERROR_MESSAGES[key];
            }
        }

        if (/permission denied|42501/i.test(msg)) {
            return ERROR_MESSAGES.not_authorized;
        }

        if (/failed to fetch|network|load failed/i.test(msg)) {
            return 'No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.';
        }

        return 'No se pudo completar la operación. Intenta de nuevo.';
    }

    function isAuthError(err) {
        var msg = messageOf(err);
        return /not_authorized|permission denied|42501|not_authenticated|jwt/i.test(msg);
    }

    function show(id, visible) {
        var node = $(id);
        if (node) node.hidden = !visible;
    }

    function setStatus(kind, text) {
        var box = $('admin-status');
        if (!box) return;

        if (!text) {
            box.style.display = 'none';
            box.textContent = '';
            box.className = 'status-msg';
            return;
        }

        box.className = 'status-msg' + (kind ? ' ' + kind : '');
        box.textContent = text;
        box.style.display = 'block';
    }

    function formatDate(iso, withTime) {
        if (!iso) return '--';
        var d = new Date(iso);
        if (Number.isNaN(d.getTime())) return '--';

        try {
            return d.toLocaleDateString('es-CO', withTime
                ? { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
                : { year: 'numeric', month: 'short', day: 'numeric' });
        } catch (err) {
            return d.toISOString().slice(0, withTime ? 16 : 10).replace('T', ' ');
        }
    }

    function formatNumber(value) {
        var n = Number(value) || 0;
        try {
            return n.toLocaleString('es-CO');
        } catch (err) {
            return String(n);
        }
    }

    /* ---------- Auth / data ---------- */

    async function rpc(name, params) {
        if (!window.supabaseClient) throw new Error('Supabase client unavailable');
        var res = await window.supabaseClient.rpc(name, params || {});
        if (res.error) throw res.error;
        return res.data;
    }

    function showDenied() {
        show('admin-loading', false);
        show('admin-content', false);
        show('admin-fatal', false);
        show('admin-denied', true);
    }

    function showFatal(text) {
        show('admin-loading', false);
        show('admin-content', false);
        show('admin-denied', false);
        show('admin-fatal', true);
        var msg = $('admin-fatal-msg');
        if (msg) msg.textContent = text;
    }

    async function loadState(showLoader) {
        if (showLoader) {
            setStatus('', 'Actualizando datos...');
        }

        try {
            var data = await rpc('get_admin_state');
            state = data || null;
            show('admin-loading', false);
            show('admin-denied', false);
            show('admin-fatal', false);
            show('admin-content', true);
            render();
            if (showLoader) setStatus('success', 'Datos actualizados.');
        } catch (err) {
            console.error('Admin state error:', err);

            if (isAuthError(err)) {
                if (showLoader) setStatus('error', friendlyError(err));
                else showDenied();
                return;
            }

            if (showLoader && state) {
                setStatus('error', friendlyError(err));
            } else {
                showFatal(friendlyError(err));
            }
        }
    }

    /* ---------- Rendering ---------- */

    function buildMetrics(m) {
        var planNames = {};
        (state.plans || []).forEach(function (plan) {
            planNames[plan.id] = plan.nombre;
        });

        var byPlan = m.accounts_by_plan || {};
        var planSummary = Object.keys(byPlan).map(function (planId) {
            return (planNames[planId] || planId) + ': ' + formatNumber(byPlan[planId]);
        }).join(' · ') || 'Sin cuentas';

        return [
            { value: m.accounts_total, label: 'Cuentas totales', hint: planSummary },
            { value: m.human_profiles, label: 'Perfiles humanos activos', hint: null },
            { value: m.pet_profiles, label: 'Perfiles de mascotas', hint: null },
            { value: m.scans_total, label: 'Escaneos totales', hint: 'Suma histórica de todos los perfiles' },
            { value: m.scans_last_7d, label: 'Escaneos últimos 7 días', hint: null },
            { value: m.scanned_profiles, label: 'Perfiles escaneados', hint: 'Al menos un escaneo registrado' },
            { value: m.pilot_kits_total, label: 'Kits del piloto registrados', hint: null },
            { value: m.pilot_kits_linked, label: 'Kits vinculados a un perfil', hint: null },
            { value: m.pilot_profiles_scanned, label: 'Perfiles de kit escaneados', hint: null },
            { value: m.pilot_scans_total, label: 'Escaneos de perfiles con kit', hint: null }
        ];
    }

    function renderMetrics() {
        var grid = $('metric-grid');
        if (!grid || !state || !state.metrics) return;

        grid.replaceChildren();

        buildMetrics(state.metrics).forEach(function (item) {
            var card = el('div', 'metric');
            var b = el('b', null, formatNumber(item.value));
            var span = el('span', null, item.label);
            card.append(b, span);

            if (item.hint) {
                card.title = item.hint;
                card.appendChild(el('div', 'hint', item.hint));
            }

            grid.appendChild(card);
        });
    }

    function renderAccounts() {
        var body = $('accounts-body');
        if (!body || !state) return;

        var accounts = Array.isArray(state.accounts) ? state.accounts : [];
        body.replaceChildren();
        show('accounts-empty', accounts.length === 0);

        accounts.forEach(function (account) {
            var tr = document.createElement('tr');
            tr.dataset.accountId = account.id;

            var nameTd = document.createElement('td');
            nameTd.appendChild(el('strong', null, account.nombre || 'Sin nombre'));
            nameTd.appendChild(el('div', 'hint', String(account.id || '').slice(0, 8) + '…'));
            tr.appendChild(nameTd);

            var ownerTd = document.createElement('td');
            ownerTd.textContent = account.owner_email || '--';
            tr.appendChild(ownerTd);

            var profilesTd = document.createElement('td');
            profilesTd.textContent = formatNumber(account.profiles_count);
            tr.appendChild(profilesTd);

            var petsTd = document.createElement('td');
            petsTd.textContent = formatNumber(account.pets_count);
            tr.appendChild(petsTd);

            var scansTd = document.createElement('td');
            scansTd.textContent = formatNumber(account.scans);
            tr.appendChild(scansTd);

            var createdTd = document.createElement('td');
            createdTd.textContent = formatDate(account.created_at, false);
            tr.appendChild(createdTd);

            var planTd = document.createElement('td');
            var select = document.createElement('select');
            select.setAttribute('aria-label', 'Plan de ' + (account.nombre || 'cuenta'));
            select.dataset.accountId = account.id;

            (state.plans || []).forEach(function (plan) {
                var option = document.createElement('option');
                option.value = plan.id;
                option.textContent = plan.nombre + (plan.id === 'empresarial' ? ' (B2B)' : '');
                if (plan.id === account.plan_id) option.selected = true;
                select.appendChild(option);
            });

            select.addEventListener('change', function () {
                changePlan(account, select);
            });

            var typeNote = el('div', 'hint', PLAN_TYPE_LABELS[account.account_type] || account.account_type || '');
            planTd.append(select, typeNote);
            tr.appendChild(planTd);

            body.appendChild(tr);
        });
    }

    function renderKits() {
        var body = $('kits-body');
        if (!body || !state) return;

        var kits = Array.isArray(state.pilot_kits) ? state.pilot_kits : [];
        body.replaceChildren();
        show('kits-empty', kits.length === 0);

        kits.forEach(function (kit) {
            var tr = document.createElement('tr');
            tr.dataset.kitCode = kit.kit_code;

            var codeTd = document.createElement('td');
            codeTd.appendChild(el('strong', null, kit.kit_code || '--'));
            tr.appendChild(codeTd);

            var typeTd = document.createElement('td');
            typeTd.textContent = KIT_TYPE_LABELS[kit.kit_type] || kit.kit_type || '--';
            tr.appendChild(typeTd);

            var profileTd = document.createElement('td');
            if (kit.public_slug) {
                profileTd.appendChild(el('strong', null, kit.nombre || 'Perfil'));
                var typeLabel = PROFILE_TYPE_LABELS[kit.profile_type] || kit.profile_type || '';
                profileTd.appendChild(el('div', 'hint', [typeLabel, String(kit.public_slug).slice(0, 8) + '…'].filter(Boolean).join(' · ')));
            } else {
                profileTd.appendChild(el('span', 'tag neutral', 'Sin vincular'));
            }
            tr.appendChild(profileTd);

            var shippingTd = document.createElement('td');
            var shippingBits = [];
            if (kit.carrier) shippingBits.push(kit.carrier);
            if (kit.tracking_number) shippingBits.push('Guía ' + kit.tracking_number);
            shippingTd.textContent = shippingBits.join(' · ') || '--';
            tr.appendChild(shippingTd);

            var deliveredTd = document.createElement('td');
            deliveredTd.textContent = formatDate(kit.delivered_at, false);
            tr.appendChild(deliveredTd);

            var firstScanTd = document.createElement('td');
            firstScanTd.textContent = formatDate(kit.first_scan_at, true);
            tr.appendChild(firstScanTd);

            var scansTd = document.createElement('td');
            scansTd.textContent = formatNumber(kit.scan_count);
            tr.appendChild(scansTd);

            body.appendChild(tr);
        });
    }

    function render() {
        if (!state) return;
        renderMetrics();
        renderAccounts();
        renderKits();
    }

    /* ---------- Actions ---------- */

    async function changePlan(account, select) {
        var previous = account.plan_id;
        var next = select.value;
        if (next === previous) return;

        select.disabled = true;
        setStatus('', 'Actualizando plan de ' + (account.nombre || 'la cuenta') + '...');

        try {
            var data = await rpc('admin_set_account_plan', {
                p_account_id: account.id,
                p_plan_id: next
            });

            state = data || state;
            render();
            var planName = (state.plans || []).filter(function (p) { return p.id === next; })
                .map(function (p) { return p.nombre; })[0] || next;
            setStatus('success', 'Plan de ' + (account.nombre || 'la cuenta') + ' actualizado a ' + planName + '.');
        } catch (err) {
            console.error('Admin set plan error:', err);
            select.value = previous;
            select.disabled = false;
            setStatus('error', friendlyError(err));

            if (isAuthError(err)) {
                loadState(false);
            }
        }
    }

    async function registerKit() {
        var codeEl = $('kit-code');
        var typeEl = $('kit-type');
        var slugEl = $('kit-slug');
        var carrierEl = $('kit-carrier');
        var trackingEl = $('kit-tracking');
        var errorBox = $('kit-error');
        var btn = $('kit-save-btn');

        if (!codeEl || !btn) return;

        if (errorBox) {
            errorBox.textContent = '';
            errorBox.style.display = 'none';
        }

        var code = codeEl.value.trim();
        if (!code) {
            if (errorBox) {
                errorBox.textContent = 'El código del kit es obligatorio.';
                errorBox.style.display = 'block';
            }
            codeEl.focus();
            return;
        }

        btn.disabled = true;
        btn.textContent = 'Registrando...';

        try {
            var data = await rpc('admin_register_kit', {
                p_kit_code: code,
                p_kit_type: typeEl ? typeEl.value : 'kit_completo',
                p_public_slug: slugEl && slugEl.value.trim() ? slugEl.value.trim() : null,
                p_carrier: carrierEl ? carrierEl.value.trim() : '',
                p_tracking: trackingEl ? trackingEl.value.trim() : ''
            });

            state = data || state;
            render();

            var form = $('kit-form');
            if (form) form.reset();

            setStatus('success', 'Kit ' + code.toUpperCase() + ' registrado o actualizado.');
        } catch (err) {
            console.error('Admin register kit error:', err);
            if (errorBox) {
                errorBox.textContent = friendlyError(err);
                errorBox.style.display = 'block';
            }

            if (isAuthError(err)) {
                loadState(false);
            }
        } finally {
            btn.disabled = false;
            btn.textContent = 'Registrar kit';
        }
    }

    /* ---------- CSV export ---------- */

    function csvCell(value) {
        if (value == null) return '';

        if (typeof value === 'number') return String(value);

        var text = String(value);

        // Avoid spreadsheet formula injection from user-controlled fields.
        if (/^[=+\-@\t\r]/.test(text)) {
            text = "'" + text;
        }

        if (/[",\r\n]/.test(text)) {
            return '"' + text.replace(/"/g, '""') + '"';
        }

        return text;
    }

    function toCsv(headers, rows) {
        var lines = [headers.map(csvCell).join(',')];
        rows.forEach(function (row) {
            lines.push(row.map(csvCell).join(','));
        });
        return '\uFEFF' + lines.join('\r\n') + '\r\n';
    }

    function downloadCsv(filename, csv) {
        var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }

    function dateStamp() {
        var d = new Date();
        var pad = function (n) { return String(n).padStart(2, '0'); };
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }

    function exportAccounts() {
        if (!state) return;

        var headers = [
            'cuenta_id', 'cuenta', 'tipo_cuenta', 'plan_id', 'plan', 'responsable_email',
            'perfiles_humanos', 'mascotas', 'escaneos', 'creada_en'
        ];

        var rows = (state.accounts || []).map(function (a) {
            return [
                a.id, a.nombre, a.account_type, a.plan_id, a.plan_nombre, a.owner_email,
                Number(a.profiles_count) || 0, Number(a.pets_count) || 0, Number(a.scans) || 0,
                a.created_at || ''
            ];
        });

        downloadCsv('infovial-cuentas-' + dateStamp() + '.csv', toCsv(headers, rows));
        setStatus('success', 'Exportadas ' + rows.length + ' cuentas a CSV.');
    }

    function exportKits() {
        if (!state) return;

        var headers = [
            'kit_code', 'kit_type', 'public_slug', 'nombre', 'profile_type', 'carrier',
            'tracking_number', 'delivered_at', 'first_scan_at', 'scan_count'
        ];

        var rows = (state.pilot_kits || []).map(function (k) {
            return [
                k.kit_code, k.kit_type, k.public_slug, k.nombre, k.profile_type, k.carrier,
                k.tracking_number, k.delivered_at || '', k.first_scan_at || '', Number(k.scan_count) || 0
            ];
        });

        downloadCsv('infovial-kits-piloto-' + dateStamp() + '.csv', toCsv(headers, rows));
        setStatus('success', 'Exportados ' + rows.length + ' kits a CSV.');
    }

    async function logout() {
        try {
            if (window.supabaseClient) {
                await window.supabaseClient.auth.signOut();
            }
        } catch (err) {
            console.error('Admin logout error:', err);
        } finally {
            window.location.href = '/login.html';
        }
    }

    /* ---------- Boot ---------- */

    async function init() {
        if (!window.supabaseClient) {
            showFatal('No se pudo cargar el módulo de acceso. Revisa tu conexión e intenta de nuevo.');
            return;
        }

        try {
            var res = await window.supabaseClient.auth.getSession();
            session = res && res.data ? res.data.session : null;
        } catch (err) {
            console.error('Admin session error:', err);
            session = null;
        }

        if (!session) {
            showDenied();
            return;
        }

        await loadState(false);
    }

    window.InfoVialAdmin = Object.freeze({
        init: init,
        loadState: loadState,
        exportAccounts: exportAccounts,
        exportKits: exportKits,
        csvCell: csvCell
    });

    document.addEventListener('DOMContentLoaded', function () {
        var form = $('kit-form');
        if (form) {
            form.addEventListener('submit', function (event) {
                event.preventDefault();
                registerKit();
            });
        }

        var refresh = $('btn-refresh');
        if (refresh) refresh.addEventListener('click', function () { loadState(true); });

        var retry = $('btn-fatal-retry');
        if (retry) retry.addEventListener('click', function () {
            show('admin-fatal', false);
            init();
        });

        var exportAcc = $('btn-export-accounts');
        if (exportAcc) exportAcc.addEventListener('click', exportAccounts);

        var exportK = $('btn-export-kits');
        if (exportK) exportK.addEventListener('click', exportKits);

        var logoutBtn = $('btn-admin-logout');
        if (logoutBtn) logoutBtn.addEventListener('click', logout);

        init();
    });
})();
