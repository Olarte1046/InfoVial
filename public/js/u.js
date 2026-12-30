/**
 * InfoVial - public emergency view.
 *
 * Loads a profile through the locked-down `get_emergency_profile` RPC
 * (see supabase/migrations) and caches it locally for at most 24 hours.
 */
(function () {
    'use strict';

    var DEMO_SLUG = 'ana-rojas-demo';
    var CACHE_PREFIX = 'infovial_emergency_cache_';
    var CACHE_VERSION = 3;
    var CACHE_TTL_MS = 24 * 60 * 60 * 1000;

    var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    var VITAL_ID_RE = /^IV-[0-9A-HJKMNP-TV-Z]{16}$/;

    var DEMO_DATA = {
        nombre: 'Ana María Rojas',
        edad: 34,
        ciudad: 'Medellín',
        sangre: 'O+',
        condiciones: 'Alergia severa a la Penicilina. Asma crónica.',
        medicamentos: 'Inhalador Salbutamol SOS',
        contacto_nombre: 'Carlos Rojas',
        contacto_relacion: 'Esposo',
        telefono_emergencia: '3001234567',
        profile_type: 'self',
        species: ''
    };

    var SPECIES_LABELS = {
        perro: 'Perro',
        gato: 'Gato',
        otro: 'Mascota'
    };

    function storageGet(key) {
        try {
            return window.localStorage.getItem(key);
        } catch (err) {
            return null;
        }
    }

    function storageSet(key, value) {
        try {
            window.localStorage.setItem(key, value);
        } catch (err) {
            // Storage may be disabled; the page still works without cache.
        }
    }

    function storageRemove(key) {
        try {
            window.localStorage.removeItem(key);
        } catch (err) {
            // Ignore.
        }
    }

    function readCache(slug) {
        var raw = storageGet(CACHE_PREFIX + slug);
        if (!raw) return null;

        try {
            var entry = JSON.parse(raw);
            var valid =
                entry &&
                entry.v === CACHE_VERSION &&
                typeof entry.ts === 'number' &&
                entry.data &&
                typeof entry.data === 'object';

            if (
                !valid ||
                entry.ts > Date.now() + 60000 ||
                Date.now() - entry.ts > CACHE_TTL_MS
            ) {
                storageRemove(CACHE_PREFIX + slug);
                return null;
            }

            return entry.data;
        } catch (err) {
            storageRemove(CACHE_PREFIX + slug);
            return null;
        }
    }

    function writeCache(slug, data) {
        storageSet(
            CACHE_PREFIX + slug,
            JSON.stringify({ v: CACHE_VERSION, ts: Date.now(), data: data })
        );
    }

    function pruneExpiredCaches() {
        try {
            var keys = [];
            for (var i = 0; i < window.localStorage.length; i++) {
                var key = window.localStorage.key(i);
                if (key && key.indexOf(CACHE_PREFIX) === 0) keys.push(key);
            }
            keys.forEach(function (key) {
                readCache(key.slice(CACHE_PREFIX.length));
            });
        } catch (err) {
            // Ignore storage access failures.
        }
    }

    function asText(value) {
        return value == null ? '' : String(value).trim();
    }

    function renderProfile(data) {
        if (!data || typeof data !== 'object') return false;

        var nombre = asText(data.nombre);
        if (!nombre) return false;

        var isPet = asText(data.profile_type) === 'pet';
        var species = asText(data.species).toLowerCase();
        var speciesLabel = SPECIES_LABELS[species] || 'Mascota';

        document.getElementById('user-name').textContent = nombre;

        var edad = asText(data.edad);
        var ciudad = asText(data.ciudad) || 'Colombia';
        var metaBits = [];

        if (isPet) metaBits.push(speciesLabel);
        if (edad) metaBits.push(edad + ' años');
        metaBits.push(ciudad);
        document.getElementById('user-meta').textContent = metaBits.join(' • ');

        var bloodEl = document.getElementById('user-blood');
        var bloodLabel = document.getElementById('blood-label');
        if (isPet) {
            bloodEl.textContent = speciesLabel;
            bloodEl.style.fontSize = '26px';
            if (bloodLabel) bloodLabel.textContent = 'ESPECIE';
        } else {
            bloodEl.textContent = asText(data.sangre) || '--';
            bloodEl.style.fontSize = '';
            if (bloodLabel) bloodLabel.textContent = 'SANGRE';
        }

        var conditionsLabel = document.getElementById('conditions-label');
        if (conditionsLabel) {
            conditionsLabel.textContent = isPet ? 'Alergias / Cuidados' : 'Alergias / Condiciones';
        }

        var medsLabel = document.getElementById('meds-label');
        if (medsLabel) {
            medsLabel.textContent = isPet ? 'Cuidados / Medicamentos' : 'Medicamentos';
        }

        var condEl = document.getElementById('user-conditions');
        var condiciones = asText(data.condiciones);
        condEl.textContent = condiciones || 'Ninguna reportada';
        condEl.style.color = '';
        if (condiciones.length > 5) {
            condEl.style.color = 'var(--critical)';
        }

        document.getElementById('user-meds').textContent =
            asText(data.medicamentos) || 'Ninguno';
        document.getElementById('user-contact-name').textContent =
            asText(data.contacto_nombre) || 'No registrado';
        document.getElementById('user-contact-rel').textContent =
            asText(data.contacto_relacion) || 'Familiar';

        var contactTitle = document.getElementById('contact-title');
        if (contactTitle) {
            contactTitle.textContent = isPet ? 'Contacto del responsable' : 'Contacto de Emergencia';
        }

        var contactRelLabel = document.getElementById('contact-rel-label');
        if (contactRelLabel) {
            contactRelLabel.textContent = isPet ? 'Relación:' : 'Parentesco:';
        }

        var sos = document.getElementById('sos-link');
        var phone = asText(data.telefono_emergencia).replace(/[^\d+]/g, '');

        if (/^\+?\d{5,15}$/.test(phone)) {
            sos.href = 'tel:' + phone;
            sos.style.display = 'flex';
        } else {
            sos.removeAttribute('href');
            sos.style.display = 'none';
        }

        var offlineNote = document.getElementById('offline-note');
        if (offlineNote) offlineNote.style.display = 'none';

        return true;
    }

    function showError(title, message, showRetry) {
        var main = document.getElementById('main-view');
        var errorView = document.getElementById('error-view');
        var titleEl = document.getElementById('error-title');
        var descEl = document.getElementById('error-desc');
        var retry = document.getElementById('error-retry');

        if (main) main.style.display = 'none';
        if (errorView) errorView.style.display = 'flex';
        if (titleEl) titleEl.textContent = title;
        if (descEl) descEl.textContent = message;
        if (retry) retry.style.display = showRetry ? 'inline-flex' : 'none';
    }

    function showOfflineNote() {
        var offlineNote = document.getElementById('offline-note');
        if (offlineNote) offlineNote.style.display = 'block';
    }

    function getSlugFromUrl() {
        var urlParams = new URLSearchParams(window.location.search);
        var slug = (urlParams.get('s') || urlParams.get('id') || '').trim();

        if (slug) return slug;

        // Pretty route /u/:slug (Vercel/Netlify rewrite serves u.html; the
        // browser URL keeps the slug in the path, not in the query string).
        var match = window.location.pathname.match(/^\/u\/([^/]+)\/?$/);

        if (!match) return '';

        try {
            return decodeURIComponent(match[1]).trim();
        } catch (err) {
            return '';
        }
    }

    async function load() {
        var slug = getSlugFromUrl();

        if (!slug) {
            showError(
                'Perfil no accesible',
                'El enlace no incluye un identificador válido.',
                false
            );
            return;
        }

        pruneExpiredCaches();

        // Demo profile is local and never touches the backend.
        if (slug === DEMO_SLUG) {
            renderProfile(DEMO_DATA);
            return;
        }

        var isUuid = UUID_RE.test(slug);
        var isVitalId = VITAL_ID_RE.test(slug);

        if (!isUuid && !isVitalId) {
            showError(
                'Perfil no accesible',
                'Esta información no existe o es privada por seguridad.',
                false
            );
            return;
        }

        var cached = readCache(slug);
        var hasCache = cached ? renderProfile(cached) : false;

        if (!hasCache) {
            storageRemove(CACHE_PREFIX + slug);
        }

        if (!window.supabaseClient) {
            if (hasCache) {
                showOfflineNote();
            } else {
                showError(
                    'Servicio no disponible',
                    'No pudimos conectar con el servidor de emergencias. Intenta de nuevo en unos minutos.',
                    true
                );
            }
            return;
        }

        try {
            var response = await window.supabaseClient.rpc(
                'get_emergency_profile',
                { p_token: slug }
            );

            if (response.error) throw response.error;

            var rows = Array.isArray(response.data)
                ? response.data
                : response.data
                    ? [response.data]
                    : [];
            var row = rows[0];

            if (!row) {
                storageRemove(CACHE_PREFIX + slug);
                showError(
                    'Perfil no accesible',
                    'Esta información no existe o es privada por seguridad.',
                    false
                );
                return;
            }

            if (renderProfile(row)) {
                writeCache(slug, row);
            } else {
                storageRemove(CACHE_PREFIX + slug);
                if (!hasCache) {
                    showError(
                        'Perfil no accesible',
                        'La información del perfil está incompleta.',
                        false
                    );
                }
            }
        } catch (err) {
            console.error(
                'Emergency profile request failed:',
                err && err.message ? err.message : err
            );

            if (hasCache) {
                showOfflineNote();
            } else {
                showError(
                    'Servicio no disponible',
                    'No pudimos conectar con el servidor de emergencias. Intenta de nuevo en unos minutos.',
                    true
                );
            }
        }
    }

    window.addEventListener('DOMContentLoaded', function () {
        var retry = document.getElementById('error-retry');
        if (retry) {
            retry.addEventListener('click', function () {
                window.location.reload();
            });
        }

        load();
    });
})();
