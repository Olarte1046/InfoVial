/**
 * InfoVial Core Engine
 * Production Grade Authentication & Navigation (E1/E2 multi-profile dashboard)
 */

const InfoVial = {
    storageKey: 'infovial_registration_data',
    cachePrefix: 'infovial_emergency_cache_',

    getData() {
        let raw = null;

        try {
            raw = sessionStorage.getItem(this.storageKey);
        } catch (err) {
            raw = null;
        }

        // Legacy migration: older builds kept the pre-registration form in
        // localStorage. Move it to sessionStorage and delete the local copy.
        if (!raw) {
            try {
                raw = localStorage.getItem(this.storageKey);

                if (raw) {
                    try {
                        sessionStorage.setItem(this.storageKey, raw);
                    } catch (err) {
                        // Keep working with the in-memory value below.
                    }

                    try {
                        localStorage.removeItem(this.storageKey);
                    } catch (err) {
                        // Ignore storage removal failures.
                    }
                }
            } catch (err) {
                raw = null;
            }
        }

        if (!raw) return {};

        try {
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (err) {
            this.clearData();
            return {};
        }
    },

    saveData(data) {
        const currentData = this.getData();
        const newData = {
            ...currentData,
            ...(data && typeof data === 'object' ? data : {})
        };
        const serialized = JSON.stringify(newData);

        let storedInSession = false;

        try {
            sessionStorage.setItem(this.storageKey, serialized);
            storedInSession = true;
        } catch (err) {
            storedInSession = false;
        }

        if (storedInSession) {
            try {
                localStorage.removeItem(this.storageKey);
            } catch (err) {
                // Ignore.
            }
        } else {
            try {
                localStorage.setItem(this.storageKey, serialized);
            } catch (err) {
                // Ignore.
            }
        }

        return newData;
    },

    clearData() {
        try {
            sessionStorage.removeItem(this.storageKey);
        } catch (err) {
            // Ignore.
        }

        try {
            localStorage.removeItem(this.storageKey);
        } catch (err) {
            // Ignore.
        }
    },

    clearEmergencyCache(slug) {
        if (!slug) return;

        try {
            localStorage.removeItem(this.cachePrefix + slug);
        } catch (err) {
            // Ignore.
        }
    },

    clearEmergencyCaches() {
        try {
            const keys = [];

            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key && key.indexOf(this.cachePrefix) === 0) {
                    keys.push(key);
                }
            }

            keys.forEach((key) => localStorage.removeItem(key));
        } catch (err) {
            // Ignore.
        }
    },

    clearSensitiveCaches() {
        this.clearData();
        this.clearEmergencyCaches();
    },

    generatePublicSlug() {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') {
            return window.crypto.randomUUID();
        }

        if (!window.crypto || typeof window.crypto.getRandomValues !== 'function') {
            throw new Error('Secure random generator unavailable');
        }

        const bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;

        const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    },

    generateVitalId() {
        if (!window.crypto || typeof window.crypto.getRandomValues !== 'function') {
            throw new Error('Secure random generator unavailable');
        }

        // Crockford base32 alphabet (no I, L, O, U to avoid reading mistakes).
        // 16 characters => 80 bits of entropy, generated from a CSPRNG.
        const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
        const bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);

        let id = '';
        for (let i = 0; i < bytes.length; i++) {
            id += alphabet[bytes[i] % alphabet.length];
        }

        return 'IV-' + id;
    },

    sanitizeProfileFields(input) {
        const out = {};

        if (!input || typeof input !== 'object') return out;

        const str = (value, max) =>
            (value == null ? '' : String(value)).trim().slice(0, max);

        if ('nombre' in input) out.nombre = str(input.nombre, 120);

        if ('edad' in input) {
            const raw = input.edad;
            const parsed = raw === '' || raw == null ? NaN : Number(raw);
            out.edad = Number.isFinite(parsed)
                ? Math.min(120, Math.max(0, Math.trunc(parsed)))
                : null;
        }

        if ('sangre' in input) {
            const blood = str(input.sangre, 3).toUpperCase();
            out.sangre = [
                'O+',
                'O-',
                'A+',
                'A-',
                'B+',
                'B-',
                'AB+',
                'AB-'
            ].includes(blood)
                ? blood
                : '';
        }

        if ('condiciones' in input) out.condiciones = str(input.condiciones, 1000);
        if ('medicamentos' in input) out.medicamentos = str(input.medicamentos, 1000);
        if ('contacto_nombre' in input) out.contacto_nombre = str(input.contacto_nombre, 120);
        if ('contacto_relacion' in input) out.contacto_relacion = str(input.contacto_relacion, 60);
        if ('telefono_emergencia' in input) out.telefono_emergencia = str(input.telefono_emergencia, 30);
        if ('ciudad' in input) out.ciudad = str(input.ciudad, 100);
        if ('eps' in input) out.eps = str(input.eps, 100);
        if ('department' in input) out.department = str(input.department, 80);

        if ('species' in input) {
            const species = str(input.species, 12).toLowerCase();
            out.species = ['perro', 'gato', 'otro'].includes(species) ? species : '';
        }

        return out;
    },

    async getSession() {
        if (!window.supabaseClient) return null;

        try {
            const {
                data: { session },
                error
            } = await window.supabaseClient.auth.getSession();

            if (error) {
                console.error('Auth Session Error:', error.message);
            }

            return session;
        } catch (err) {
            console.error('Auth Session Error:', err && err.message);
            return null;
        }
    },

    async requireAuth() {
        const session = await this.getSession();

        if (!session) {
            const currentPath = window.location.pathname;

            if (currentPath.includes('dashboard.html')) {
                window.location.href = 'login.html?redirect=dashboard';
            }
        }

        return session;
    },

    initTheme() {
        // theme-init.js already applied the saved theme or OS preference before
        // first paint; keep it instead of resetting to light.
        let theme = document.documentElement.getAttribute('data-theme');

        if (theme !== 'dark' && theme !== 'light') {
            theme = 'light';

            try {
                const saved = localStorage.getItem('infovial_theme');
                if (saved === 'dark' || saved === 'light') theme = saved;
            } catch (err) {
                // Storage may be disabled.
            }
        }

        document.documentElement.setAttribute('data-theme', theme);
        this.updateThemeToggleIcon(theme);
    },

    bindThemeToggles() {
        document.querySelectorAll('.theme-toggle').forEach((toggle) => {
            if (toggle.dataset.themeBound === '1') return;

            toggle.dataset.themeBound = '1';
            toggle.addEventListener('click', () => this.toggleTheme());
        });
    },

    toggleTheme() {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';

        document.documentElement.setAttribute('data-theme', newTheme);

        try {
            localStorage.setItem('infovial_theme', newTheme);
        } catch (err) {
            // Theme still applies for this page view.
        }

        this.updateThemeToggleIcon(newTheme);
    },

    updateThemeToggleIcon(theme) {
        const toggle = document.querySelector('.theme-toggle');

        if (!toggle) return;

        toggle.innerHTML =
            theme === 'dark'
                ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m12.728 0l-.707-.707M6.343 6.343l-.707-.707M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z"/>
                </svg>`
                : `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                </svg>`;
    },

    nextStep(nextPage) {
        window.location.href = nextPage;
    },

    backStep() {
        const path = window.location.pathname;
        const fileName = path.split('/').pop();

        const routes = {
            'step2.html': 'step1.html',
            'step3.html': 'step2.html',
            'step4.html': 'step3.html',
            'step5.html': 'step4.html'
        };

        if (routes[fileName]) {
            window.location.href = routes[fileName];
        }
    },

    checkProgress() {
        const path = window.location.pathname;
        const fileName = path.split('/').pop();
        const data = this.getData();

        if (!fileName.startsWith('step')) return;

        if (fileName === 'step1.html') return;

        if (
            [
                'step2.html',
                'step3.html',
                'step4.html',
                'step5.html'
            ].includes(fileName) &&
            !data.nombre
        ) {
            window.location.replace('step1.html');
            return;
        }

        if (
            [
                'step3.html',
                'step4.html',
                'step5.html'
            ].includes(fileName) &&
            !('condiciones' in data || 'medicamentos' in data)
        ) {
            window.location.replace('step2.html');
            return;
        }

        if (
            [
                'step4.html',
                'step5.html'
            ].includes(fileName) &&
            !data.contacto_nombre
        ) {
            window.location.replace('step3.html');
            return;
        }
    },

    maskId(id) {
        if (!id) return '...';

        return id.length > 8
            ? `${id.substring(0, 4)}...${id.substring(id.length - 2)}`
            : id;
    }
};

/* ==========================================================================
 * Dashboard (E2): account + multi-profile state driven by RPCs.
 * All writes go through RLS-protected tables/RPCs; plan limits are enforced
 * in PostgreSQL (public.profiles_before_write) and mirrored in the UI.
 * ========================================================================== */

const Dashboard = {
    session: null,
    state: null,
    profile: null,
    profileError: null,
    editMode: 'edit',
    editKind: 'human',

    PROFILE_KINDS: {
        self: { label: 'Titular', short: 'Titular', isPet: false },
        child: { label: 'Hijo / hija', short: 'Hijo/a', isPet: false },
        elder: { label: 'Adulto mayor', short: 'Mayor', isPet: false },
        employee: { label: 'Colaborador', short: 'Colaborador', isPet: false },
        other: { label: 'Familiar', short: 'Familiar', isPet: false },
        pet: { label: 'Mascota', short: 'Mascota', isPet: true }
    },

    SPECIES_LABELS: {
        perro: 'Perro',
        gato: 'Gato',
        otro: 'Mascota'
    },

    dbErrorMessages: {
        limite_perfiles_alcanzado: 'Alcanzaste el límite de perfiles humanos de tu plan actual. Mejora tu plan para agregar más.',
        limite_mascotas_alcanzado: 'Alcanzaste el límite de mascotas de tu plan actual. Mejora tu plan para agregar más.',
        especie_requerida: 'Selecciona la especie de la mascota.',
        nombre_requerido: 'El nombre es obligatorio.',
        not_authorized: 'No tienes permiso para realizar esta acción.',
        perfil_no_encontrado: 'El perfil ya no existe. Recarga la página.'
    },

    kindOf(type) {
        return this.PROFILE_KINDS[type] || this.PROFILE_KINDS.other;
    },

    speciesLabel(species) {
        return this.SPECIES_LABELS[species] || 'Mascota';
    },

    async init() {
        if (this._isInitializing) return;
        this._isInitializing = true;

        this.showLoading(true, 'Verificando acceso...');

        if (!window.supabaseClient) {
            this.showLoading(false);
            this.showFatal(
                'Servicio no disponible',
                'No se pudo cargar el módulo de acceso. Revisa tu conexión e intenta de nuevo.'
            );
            return;
        }

        try {
            // Esperar a que Supabase termine de restaurar sesión
            const {
                data: { session }
            } = await supabaseClient.auth.getSession();

            if (session) {
                this.session = session;
            } else {
                await new Promise((resolve) => {
                    const {
                        data: { subscription }
                    } = supabaseClient.auth.onAuthStateChange((event, newSession) => {
                        if (newSession) {
                            this.session = newSession;
                            subscription.unsubscribe();
                            resolve();
                        }
                    });

                    setTimeout(() => {
                        if (subscription) {
                            subscription.unsubscribe();
                        }
                        resolve();
                    }, 6000);
                });
            }

            if (!this.session) {
                window.location.href = 'login.html';
                return;
            }

            let state = await this.loadState();

            const urlParams = new URLSearchParams(window.location.search);
            const shouldComplete =
                urlParams.get('action') === 'complete_registration';

            if (shouldComplete) {
                // Try session data first, fall back to user_metadata
                // (user_metadata survives cross-device magic link opens)
                let regData = InfoVial.getData();

                if (!regData?.nombre) {
                    const meta = this.session.user.user_metadata || {};

                    if (meta.nombre) {
                        regData = {
                            nombre: meta.nombre || '',
                            edad: meta.edad || null,
                            sangre: meta.sangre || '',
                            condiciones: meta.condiciones || '',
                            medicamentos: meta.medicamentos || '',
                            contacto_nombre: meta.contacto_nombre || '',
                            contacto_relacion: meta.contacto_relacion || '',
                            telefono_emergencia: meta.telefono_emergencia || '',
                            ciudad: meta.ciudad || '',
                            eps: meta.eps || '',
                            data_consent_at: meta.data_consent_at || null
                        };
                    }
                }

                const hasProfiles = state && Array.isArray(state.profiles) && state.profiles.length > 0;

                if (!hasProfiles && regData?.nombre) {
                    await this.finalizeRegistration(regData);
                    state = this.state;
                }

                window.history.replaceState({}, '', '/dashboard.html');
            }

            this.showLoading(false);

            if (!state && !this.state) {
                this.showFatal(
                    'No se pudo cargar tu cuenta',
                    'No pudimos conectar con el servicio de datos. Intenta de nuevo en unos minutos.'
                );
                return;
            }

            this.renderAll();
        } catch (err) {
            console.error('Dashboard Init Error:', err);
            this.showLoading(false);
            if (err && err.handled) return;
            this.showFatal(
                'Servicio no disponible',
                'No pudimos conectar con el servicio de datos. Intenta de nuevo en unos minutos.'
            );
        }
    },

    async rpc(name, params) {
        const { data, error } = await supabaseClient.rpc(name, params || {});
        if (error) throw error;
        return data;
    },

    async loadState() {
        this.profileError = null;

        try {
            // Idempotent: makes sure the signed-in user has an account even if
            // it was created before the commercial migration ran.
            await this.rpc('ensure_account');
            const state = await this.rpc('get_dashboard_state');

            if (!state) {
                this.state = null;
                return null;
            }

            this.state = state;

            const profiles = Array.isArray(state.profiles) ? state.profiles : [];
            state.profiles = profiles;

            const keepId = this.profile?.id;
            const next = profiles.find((p) => p.id === keepId) || profiles[0] || null;
            this.profile = next;

            return state;
        } catch (err) {
            this.profileError = err;
            console.error('Dashboard State Error:', err);
            return null;
        }
    },

    async finalizeRegistration(regData) {
        if (this._isFinalizing) return;
        this._isFinalizing = true;

        let data = regData || InfoVial.getData();

        if (!data?.nombre) {
            const meta = this.session?.user?.user_metadata;

            if (meta?.nombre) {
                data = {
                    nombre: meta.nombre || '',
                    edad: meta.edad || null,
                    sangre: meta.sangre || '',
                    condiciones: meta.condiciones || '',
                    medicamentos: meta.medicamentos || '',
                    contacto_nombre: meta.contacto_nombre || '',
                    contacto_relacion: meta.contacto_relacion || '',
                    telefono_emergencia: meta.telefono_emergencia || '',
                    ciudad: meta.ciudad || '',
                    eps: meta.eps || '',
                    data_consent_at: meta.data_consent_at || null
                };
            }
        }

        const clean = InfoVial.sanitizeProfileFields(data);

        if (!clean.nombre) {
            this._isFinalizing = false;
            return;
        }

        this.showLoading(true, 'Finalizando activación...');

        try {
            const accountId = await this.rpc('ensure_account');
            const public_slug = InfoVial.generatePublicSlug();
            const vital_id = InfoVial.generateVitalId();

            const consentAt =
                (data && data.data_consent_at) ||
                this.session?.user?.user_metadata?.data_consent_at ||
                new Date().toISOString();

            const { error } = await supabaseClient
                .from('profiles')
                .insert({
                    user_id: this.session.user.id,
                    account_id: accountId,
                    nombre: clean.nombre || '',
                    edad: clean.edad ?? null,
                    sangre: clean.sangre || '',
                    condiciones: clean.condiciones || '',
                    medicamentos: clean.medicamentos || '',
                    contacto_nombre: clean.contacto_nombre || '',
                    contacto_relacion: clean.contacto_relacion || '',
                    telefono_emergencia: clean.telefono_emergencia || '',
                    ciudad: clean.ciudad || '',
                    eps: clean.eps || '',
                    profile_type: 'self',
                    public_slug,
                    vital_id,
                    data_consent_at: consentAt
                });

            if (error) {
                throw error;
            }

            // La información médica ya quedó en la tabla profiles con RLS.
            // Limpiar la copia temporal que viajó en user_metadata.
            try {
                await supabaseClient.auth.updateUser({
                    data: {
                        nombre: null,
                        edad: null,
                        sangre: null,
                        condiciones: null,
                        medicamentos: null,
                        contacto_nombre: null,
                        contacto_relacion: null,
                        telefono_emergencia: null,
                        ciudad: null,
                        eps: null,
                        pending_profile: null,
                        data_consent_at: null
                    }
                });
            } catch (err) {
                // Non-fatal: the profile itself was created.
            }

            InfoVial.clearData();

            window.history.replaceState({}, '', '/dashboard.html');

            await this.loadState();

            this.showLoading(false);
        } catch (err) {
            console.error('Registration Error:', err);
            this._isFinalizing = false;
            this.showLoading(false);
            const msg = this.friendlyDbError(err);
            this.showFatal('No se pudo finalizar el registro', msg);
            if (err && typeof err === 'object') err.handled = true;
            throw err;
        } finally {
            this._isFinalizing = false;
        }
    },

    friendlyDbError(err) {
        if (!err) return 'Ocurrió un error inesperado. Intenta de nuevo.';

        if (err.isValidation) return err.message;

        const message = `${err.message || ''} ${err.details || ''} ${err.code || ''}`;

        for (const [key, text] of Object.entries(this.dbErrorMessages)) {
            if (message.includes(key)) return text;
        }

        if (/row-level security|permission denied|42501|not_authenticated/i.test(message)) {
            return 'No tienes permiso para realizar esta acción. Inicia sesión de nuevo.';
        }

        if (/failed to fetch|network|load failed/i.test(message)) {
            return 'No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.';
        }

        if (/duplicate key|profiles_public_slug_key|profiles_vital_id_key/i.test(message)) {
            return 'No se pudo generar un identificador único. Intenta de nuevo.';
        }

        return 'No se pudo guardar el cambio. Intenta de nuevo en unos minutos.';
    },

    /* ---------- Rendering ---------- */

    renderAll() {
        const state = this.state;
        if (!state) return;

        const content = document.getElementById('dashboard-content');
        if (content) content.hidden = false;

        this.renderHeader();
        this.renderProfiles();
        this.renderDetail();
        this.renderPlan();
    },

    renderHeader() {
        const { account, plan, usage, stats } = this.state;

        const name = document.getElementById('dash-name');
        if (name) name.textContent = account?.nombre || 'Mi cuenta';

        const meta = document.getElementById('dash-meta');
        if (meta) {
            const humanMax = plan?.max_profiles;
            const profilesTxt = `${usage.profiles} / ${humanMax == null ? '∞' : humanMax}`;
            const petsTxt = `${usage.pets} / ${plan?.max_pets ?? 0}`;
            meta.textContent = `Plan ${plan?.nombre || ''} · ${profilesTxt} perfiles · ${petsTxt} mascotas`;
        }

        const planPill = document.getElementById('pill-plan');
        if (planPill) planPill.textContent = `Plan: ${plan?.nombre || 'Gratis'}`;

        const scansPill = document.getElementById('pill-scans');
        if (scansPill) scansPill.textContent = `Escaneos: ${stats?.total_scans ?? 0}`;
    },

    renderProfiles() {
        const state = this.state;
        const chips = document.getElementById('profile-chips');
        if (!chips) return;

        chips.replaceChildren();

        if (!state.profiles.length) {
            const empty = document.createElement('span');
            empty.className = 'description';
            empty.style.fontSize = '13px';
            empty.textContent = 'Aún no hay perfiles en esta cuenta.';
            chips.appendChild(empty);
        }

        state.profiles.forEach((profile) => {
            const kind = this.kindOf(profile.profile_type);

            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'chip' + (this.profile && this.profile.id === profile.id ? ' active' : '');
            chip.dataset.profileId = profile.id;
            chip.setAttribute('role', 'tab');
            chip.setAttribute('aria-selected', this.profile && this.profile.id === profile.id ? 'true' : 'false');

            const nameSpan = document.createElement('span');
            nameSpan.textContent = profile.nombre;
            chip.appendChild(nameSpan);

            const kindSpan = document.createElement('span');
            kindSpan.className = 'chip-kind';
            kindSpan.textContent = kind.isPet ? this.speciesLabel(profile.species) : kind.short;
            chip.appendChild(kindSpan);

            chips.appendChild(chip);
        });

        this.renderLimits();
    },

    renderLimits() {
        const { plan, usage } = this.state;

        const humanMax = plan?.max_profiles;
        const petMax = plan?.max_pets ?? 0;
        const canAddHuman = humanMax == null || usage.profiles < humanMax;
        const canAddPet = usage.pets < petMax;

        const addBtn = document.getElementById('btn-add-profile');
        if (addBtn) addBtn.disabled = !canAddHuman;

        const addPetBtn = document.getElementById('btn-add-pet');
        if (addPetBtn) addPetBtn.disabled = !canAddPet;

        const note = document.getElementById('profiles-limit-note');
        if (!note) return;

        note.replaceChildren();

        if (!canAddHuman || !canAddPet) {
            const parts = [];
            if (!canAddHuman) {
                parts.push(
                    humanMax == null
                        ? 'Alcanzaste el límite de perfiles de tu plan.'
                        : `Tu plan ${plan?.nombre || ''} permite ${humanMax} ${humanMax === 1 ? 'perfil humano' : 'perfiles humanos'}.`
                );
            }
            if (!canAddPet) {
                parts.push(
                    petMax === 0
                        ? 'Las mascotas están disponibles desde el plan Familiar.'
                        : `Tu plan permite ${petMax} ${petMax === 1 ? 'mascota' : 'mascotas'}.`
                );
            }

            const text = document.createTextNode(parts.join(' ') + ' ');
            note.appendChild(text);

            const link = document.createElement('a');
            link.href = '/planes';
            link.className = 'link';
            link.textContent = 'Ver planes';
            note.appendChild(link);
        } else {
            note.textContent = 'Puedes agregar perfiles independientes para tu familia, dependientes o colaboradores.';
        }
    },

    infoRow(label, value) {
        const row = document.createElement('div');
        row.className = 'info-row';

        const l = document.createElement('span');
        l.className = 'label';
        l.style.marginBottom = '0';
        l.textContent = label;

        const v = document.createElement('span');
        v.className = 'value';
        v.textContent = value || 'No definido';

        row.append(l, v);
        return row;
    },

    formatDate(iso, withYear) {
        if (!iso) return '--';
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return '--';

        try {
            return d.toLocaleDateString('es-CO', withYear
                ? { year: 'numeric', month: 'short', day: 'numeric' }
                : { month: 'short', day: 'numeric' });
        } catch (err) {
            return d.toISOString().slice(0, 10);
        }
    },

    renderDetail() {
        const card = document.getElementById('card-detail');
        if (!card) return;

        const p = this.profile;

        if (!p) {
            card.hidden = true;
            return;
        }

        card.hidden = false;

        const isPet = p.profile_type === 'pet';
        const kind = this.kindOf(p.profile_type);

        const nombre = document.getElementById('detail-nombre');
        if (nombre) nombre.textContent = p.nombre;

        const sub = document.getElementById('detail-sub');
        if (sub) {
            const bits = [];
            if (isPet) {
                bits.push(this.speciesLabel(p.species));
            } else if (kind.label) {
                bits.push(kind.label);
            }
            if (p.edad != null && p.edad !== '') bits.push(`${p.edad} años`);
            if (p.ciudad) bits.push(p.ciudad);
            sub.textContent = bits.join(' · ') || 'Sin datos opcionales';
        }

        const tag = document.getElementById('detail-tag');
        if (tag) {
            tag.textContent = isPet ? this.speciesLabel(p.species) : kind.short;
            tag.className = 'tag' + (isPet ? ' pet' : '');
        }

        const rows = document.getElementById('detail-rows');
        if (rows) {
            rows.replaceChildren();

            if (!isPet && p.sangre) rows.appendChild(this.infoRow('Grupo sanguíneo', p.sangre));
            if (!isPet && p.eps) rows.appendChild(this.infoRow('EPS / Seguro', p.eps));
            if (p.department) rows.appendChild(this.infoRow('Área', p.department));
            rows.appendChild(this.infoRow(isPet ? 'Alergias / Cuidados' : 'Condiciones / Alergias', p.condiciones));
            rows.appendChild(this.infoRow(isPet ? 'Cuidados / Medicamentos' : 'Medicamentos', p.medicamentos));
            rows.appendChild(this.infoRow('Contacto de emergencia', p.contacto_nombre));
            if (p.contacto_relacion) rows.appendChild(this.infoRow('Relación', p.contacto_relacion));
            rows.appendChild(this.infoRow('Teléfono SOS', p.telefono_emergencia));
            rows.appendChild(this.infoRow('Ciudad', p.ciudad));
        }

        const setText = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.textContent = value;
        };

        setText('stat-scans', String(p.scan_count ?? 0));
        setText('stat-last', this.formatDate(p.last_scanned_at, false));
        setText('stat-updated', this.formatDate(p.updated_at || p.created_at, false));
    },

    renderPlan() {
        const { account, plan, usage } = this.state;
        if (!plan) return;

        const setText = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.textContent = value;
        };

        setText('plan-title', `Plan ${plan.nombre || ''}`);
        setText('plan-tag', account?.account_type === 'corporate' ? 'Empresarial' : (account?.account_type === 'family' ? 'Familiar' : 'Personal'));
        setText('plan-desc', plan.descripcion || '');

        const humanMax = plan.max_profiles;
        const petMax = plan.max_pets ?? 0;

        setText('usage-profiles-text', `${usage.profiles} / ${humanMax == null ? 'Sin límite' : humanMax}`);
        setText('usage-pets-text', `${usage.pets} / ${petMax}`);

        const humanPct = humanMax == null ? Math.min(100, usage.profiles * 5) : Math.min(100, Math.round((usage.profiles / humanMax) * 100));
        const petPct = petMax === 0 ? 0 : Math.min(100, Math.round((usage.pets / petMax) * 100));

        const humanBar = document.getElementById('usage-profiles-bar');
        if (humanBar) {
            humanBar.style.width = `${humanPct}%`;
            humanBar.className = 'usage-fill' + (humanMax != null && usage.profiles >= humanMax ? ' full' : '');
        }

        const petBar = document.getElementById('usage-pets-bar');
        if (petBar) {
            petBar.style.width = `${petPct}%`;
            petBar.className = 'usage-fill' + (petMax > 0 && usage.pets >= petMax ? ' full' : '');
        }

        const features = document.getElementById('plan-features');
        if (features) {
            features.replaceChildren();
            let list = plan.features;

            if (typeof list === 'string') {
                try {
                    list = JSON.parse(list);
                } catch (err) {
                    list = [];
                }
            }

            if (Array.isArray(list)) {
                list.forEach((feature) => {
                    const li = document.createElement('li');
                    li.textContent = String(feature);
                    features.appendChild(li);
                });
            }
        }

        const plansBtn = document.getElementById('btn-plans');
        if (plansBtn) {
            plansBtn.textContent = plan.id === 'free' ? 'Mejorar plan' : 'Ver planes';
        }

        const note = document.getElementById('account-note');
        if (note) {
            if (plan.id === 'empresarial') {
                const bits = [];
                if (account?.contacto_email) bits.push(`Contacto: ${account.contacto_email}`);
                if (account?.empresa_nit) bits.push(`NIT: ${account.empresa_nit}`);
                bits.push('Los planes se activan manualmente durante el piloto; los pagos en línea aún no están habilitados.');
                note.textContent = bits.join(' · ');
            } else {
                note.textContent = 'Los pagos en línea aún no están habilitados: durante el piloto los cambios de plan se activan manualmente.';
            }
        }
    },

    selectProfile(profileId) {
        if (!this.state) return;
        const next = this.state.profiles.find((p) => p.id === profileId);
        if (!next) return;
        this.profile = next;
        this.renderProfiles();
        this.renderDetail();
    },

    /* ---------- Modals ---------- */

    openModal(id) {
        const el = document.getElementById(id);
        if (el) {
            el.classList.add('active');
            el.style.display = 'flex';
        }
    },

    closeModal(id) {
        const el = document.getElementById(id);
        if (el) {
            el.classList.remove('active');
            el.style.display = 'none';
        }
    },

    openQrModal() {
        const p = this.profile;
        if (!p) return;

        const title = document.getElementById('qr-modal-title');
        if (title) title.textContent = 'Tu Identidad QR';

        const name = document.getElementById('qr-modal-name');
        if (name) name.textContent = p.nombre;

        const idEl = document.getElementById('masked-vial-id');
        if (idEl) idEl.textContent = p.vital_id || '...';

        this.openModal('modal-qr');

        if (window.InfoVialQR && typeof window.InfoVialQR.render === 'function') {
            window.InfoVialQR.render(p);
        }
    },

    setFormError(id, message) {
        const el = document.getElementById(id);
        if (!el) return;
        el.textContent = message || '';
        el.style.display = message ? 'block' : 'none';
    },

    setEditLabels(kind) {
        const isPet = kind.isPet;

        const setText = (id, text) => {
            const el = document.getElementById(id);
            if (el) el.textContent = text;
        };

        setText('edit-nombre-label', isPet ? 'Nombre de la mascota' : 'Nombre completo');
        setText('edit-edad-label', isPet ? 'Edad (años)' : 'Edad');
        setText('edit-condiciones-label', isPet ? 'Alergias / Cuidados' : 'Condiciones / Alergias');
        setText('edit-medicamentos-label', isPet ? 'Cuidados / Medicamentos' : 'Medicamentos');
        setText('edit-contacto-label', isPet ? 'Contacto (dueño o veterinario)' : 'Contacto de emergencia');

        const nombre = document.getElementById('edit-nombre');
        if (nombre) nombre.placeholder = isPet ? 'Nombre de la mascota' : 'Nombre completo';

        const setHidden = (id, hidden) => {
            const el = document.getElementById(id);
            if (el) el.hidden = hidden;
        };

        setHidden('field-sangre', isPet);
        setHidden('field-eps', isPet);
        setHidden('field-species', !isPet);
    },

    resetEditForm() {
        const ids = [
            'edit-nombre',
            'edit-edad',
            'edit-condiciones',
            'edit-medicamentos',
            'edit-contacto-nombre',
            'edit-contacto-relacion',
            'edit-telefono',
            'edit-ciudad',
            'edit-eps',
            'edit-department'
        ];

        ids.forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });

        const sangre = document.getElementById('edit-sangre');
        if (sangre) sangre.value = '';

        const species = document.getElementById('edit-species');
        if (species) species.value = '';

        const type = document.getElementById('edit-profile-type');
        if (type) type.value = 'self';

        const consent = document.getElementById('edit-consent');
        if (consent) consent.checked = false;
    },

    updateDepartmentVisibility() {
        const field = document.getElementById('field-department');
        if (!field) return;

        const isCorporate = this.state?.account?.account_type === 'corporate' || this.state?.plan?.id === 'empresarial';

        if (this.editMode === 'edit') {
            field.hidden = !this.profile?.department && !isCorporate;
            return;
        }

        const typeEl = document.getElementById('edit-profile-type');
        const type = typeEl ? typeEl.value : 'self';
        field.hidden = !(type === 'employee' || isCorporate);
    },

    openAddModal(kind) {
        this.editMode = 'add';
        this.editKind = kind === 'pet' ? 'pet' : 'human';

        const { account, plan, profiles } = this.state;
        const usage = this.state.usage;

        if (this.editKind === 'human') {
            const max = plan?.max_profiles;
            if (max != null && usage.profiles >= max) return;
        } else if (usage.pets >= (plan?.max_pets ?? 0)) {
            return;
        }

        this.resetEditForm();
        this.setFormError('edit-error', '');

        const isPet = this.editKind === 'pet';
        const kindInfo = this.kindOf(isPet ? 'pet' : 'self');
        this.setEditLabels(isPet ? { isPet: true } : kindInfo);

        const title = document.getElementById('modal-edit-title');
        if (title) title.textContent = isPet ? 'Agregar mascota' : 'Agregar perfil';

        const saveBtn = document.getElementById('edit-save-btn');
        if (saveBtn) saveBtn.textContent = isPet ? 'Crear mascota' : 'Crear perfil';

        const hasSelf = profiles.some((p) => p.profile_type === 'self');
        const isCorporate = account?.account_type === 'corporate' || plan?.id === 'empresarial';

        const fieldType = document.getElementById('field-type');
        const typeEl = document.getElementById('edit-profile-type');

        if (fieldType) fieldType.hidden = isPet || !hasSelf;

        if (typeEl) {
            const selfOption = typeEl.querySelector('option[value="self"]');
            if (selfOption) selfOption.disabled = hasSelf;
            typeEl.value = isPet ? 'pet' : (hasSelf ? (isCorporate ? 'employee' : 'child') : 'self');
        }

        const fieldConsent = document.getElementById('field-consent');
        if (fieldConsent) fieldConsent.hidden = false;

        const consentText = document.getElementById('edit-consent-text');
        if (consentText) {
            if (isPet) {
                consentText.textContent = 'Confirmo que soy el responsable de esta mascota y autorizo el tratamiento de sus datos para fines de emergencia.';
            } else if (!hasSelf) {
                consentText.textContent = 'Autorizo el tratamiento de mis datos personales y de salud para que puedan mostrarse en una emergencia, conforme a la política de privacidad.';
            } else {
                consentText.textContent = 'Confirmo que soy padre, madre o acudiente, o que tengo autorización del titular para registrar sus datos personales y de salud.';
            }
        }

        this.updateDepartmentVisibility();
        this.openModal('modal-edit');

        const first = document.getElementById(isPet ? 'edit-species' : 'edit-nombre');
        if (first) setTimeout(() => first.focus(), 60);
    },

    openEditModal() {
        const p = this.profile;
        if (!p) return;

        this.editMode = 'edit';
        this.editKind = p.profile_type === 'pet' ? 'pet' : 'human';

        this.resetEditForm();
        this.setFormError('edit-error', '');

        const kind = this.kindOf(p.profile_type);
        this.setEditLabels(kind);

        const title = document.getElementById('modal-edit-title');
        if (title) title.textContent = 'Editar perfil';

        const saveBtn = document.getElementById('edit-save-btn');
        if (saveBtn) saveBtn.textContent = 'Guardar cambios';

        const fieldType = document.getElementById('field-type');
        if (fieldType) fieldType.hidden = true;

        const fieldConsent = document.getElementById('field-consent');
        if (fieldConsent) fieldConsent.hidden = true;

        const setVal = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.value = value == null ? '' : value;
        };

        setVal('edit-nombre', p.nombre);
        setVal('edit-edad', p.edad);
        setVal('edit-sangre', p.sangre);
        setVal('edit-condiciones', p.condiciones);
        setVal('edit-medicamentos', p.medicamentos);
        setVal('edit-contacto-nombre', p.contacto_nombre);
        setVal('edit-contacto-relacion', p.contacto_relacion);
        setVal('edit-telefono', p.telefono_emergencia);
        setVal('edit-ciudad', p.ciudad);
        setVal('edit-eps', p.eps);
        setVal('edit-species', p.species);
        setVal('edit-department', p.department);

        this.updateDepartmentVisibility();
        this.openModal('modal-edit');
    },

    collectEditForm() {
        const val = (id) => {
            const el = document.getElementById(id);
            return el ? el.value : '';
        };

        const isPet = this.editKind === 'pet';

        return {
            nombre: val('edit-nombre'),
            edad: val('edit-edad') === '' ? null : val('edit-edad'),
            sangre: isPet ? '' : val('edit-sangre'),
            condiciones: val('edit-condiciones'),
            medicamentos: val('edit-medicamentos'),
            contacto_nombre: val('edit-contacto-nombre'),
            contacto_relacion: val('edit-contacto-relacion'),
            telefono_emergencia: val('edit-telefono'),
            ciudad: val('edit-ciudad'),
            eps: isPet ? '' : val('edit-eps'),
            species: isPet ? val('edit-species') : '',
            department: val('edit-department')
        };
    },

    async saveEditForm() {
        const isAdd = this.editMode === 'add';
        const isPet = this.editKind === 'pet';

        const raw = this.collectEditForm();
        const clean = InfoVial.sanitizeProfileFields(raw);

        if (!clean.nombre) {
            this.setFormError('edit-error', isPet ? 'El nombre de la mascota es obligatorio.' : 'El nombre es obligatorio.');
            return;
        }

        if (isPet && !clean.species) {
            this.setFormError('edit-error', 'Selecciona la especie de la mascota.');
            return;
        }

        if (!isPet) {
            clean.species = '';
        }

        if (raw.edad != null && raw.edad !== '') {
            const ageNum = Number(raw.edad);
            if (!Number.isFinite(ageNum) || ageNum < 0 || ageNum > 120) {
                this.setFormError('edit-error', 'La edad debe estar entre 0 y 120 años.');
                return;
            }
        }

        if (isAdd) {
            const consent = document.getElementById('edit-consent');
            if (!consent || !consent.checked) {
                this.setFormError('edit-error', 'Debes marcar la autorización para continuar.');
                return;
            }

            if (isPet) {
                if (this.state.usage.pets >= (this.state.plan?.max_pets ?? 0)) {
                    this.setFormError('edit-error', this.dbErrorMessages.limite_mascotas_alcanzado);
                    return;
                }
            } else {
                const max = this.state.plan?.max_profiles;
                if (max != null && this.state.usage.profiles >= max) {
                    this.setFormError('edit-error', this.dbErrorMessages.limite_perfiles_alcanzado);
                    return;
                }
            }
        }

        const btn = document.getElementById('edit-save-btn');
        if (btn) {
            btn.disabled = true;
            btn.textContent = 'Guardando...';
        }

        try {
            let savedId = this.profile?.id || null;

            if (isAdd) {
                const typeEl = document.getElementById('edit-profile-type');
                const type = isPet ? 'pet' : (typeEl && typeEl.value) || 'self';

                const payload = {
                    ...clean,
                    user_id: this.session.user.id,
                    account_id: this.state.account.id,
                    profile_type: type,
                    public_slug: InfoVial.generatePublicSlug(),
                    vital_id: InfoVial.generateVitalId(),
                    data_consent_at: new Date().toISOString()
                };

                const { data, error } = await supabaseClient
                    .from('profiles')
                    .insert(payload)
                    .select('id')
                    .single();

                if (error) throw error;
                savedId = data?.id || null;
            } else {
                const { error } = await supabaseClient
                    .from('profiles')
                    .update(clean)
                    .eq('id', this.profile.id)
                    .select('id')
                    .single();

                if (error) throw error;

                InfoVial.clearEmergencyCache(this.profile.public_slug);
            }

            if (savedId) this.profile = { ...(this.profile || {}), id: savedId };

            await this.loadState();
            this.closeModal('modal-edit');
            this.renderAll();
        } catch (err) {
            console.error('Profile Save Error:', err);
            this.setFormError('edit-error', this.friendlyDbError(err));

            // Plan may have changed elsewhere; refresh limits quietly.
            try {
                await this.loadState();
                this.renderAll();
            } catch (e) {
                // Ignore refresh failure; the original error is shown.
            }
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = isAdd
                    ? (isPet ? 'Crear mascota' : 'Crear perfil')
                    : 'Guardar cambios';
            }
        }
    },

    openAccountModal() {
        const account = this.state?.account;
        if (!account) return;

        this.setFormError('account-error', '');

        const setVal = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.value = value || '';
        };

        setVal('account-nombre', account.nombre);
        setVal('account-email', account.contacto_email);
        setVal('account-nit', account.empresa_nit);

        const nitField = document.getElementById('field-account-nit');
        if (nitField) {
            nitField.hidden = !(account.account_type === 'corporate' || this.state?.plan?.id === 'empresarial');
        }

        this.openModal('modal-account');
    },

    async saveAccountForm() {
        const val = (id) => {
            const el = document.getElementById(id);
            return el ? el.value.trim() : '';
        };

        const nombre = val('account-nombre');
        if (!nombre) {
            this.setFormError('account-error', 'El nombre de la cuenta es obligatorio.');
            return;
        }

        const btn = document.getElementById('account-save-btn');
        if (btn) {
            btn.disabled = true;
            btn.textContent = 'Guardando...';
        }

        try {
            const state = await this.rpc('update_account_settings', {
                p_nombre: nombre,
                p_contacto_email: val('account-email'),
                p_empresa_nit: val('account-nit')
            });

            if (state) {
                this.state = state;
                const keepId = this.profile?.id;
                this.profile = state.profiles.find((p) => p.id === keepId) || state.profiles[0] || null;
            }

            this.closeModal('modal-account');
            this.renderAll();
        } catch (err) {
            console.error('Account Save Error:', err);
            this.setFormError('account-error', this.friendlyDbError(err));
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = 'Guardar cuenta';
            }
        }
    },

    /* ---------- Profile actions ---------- */

    async rotateToken() {
        const p = this.profile;
        if (!p) return;

        const ok = window.confirm(
            `¿Rotar el código QR de ${p.nombre}? El QR y el enlace anteriores dejarán de funcionar de inmediato.`
        );
        if (!ok) return;

        const oldSlug = p.public_slug;

        this.showLoading(true, 'Generando nuevo código...');

        try {
            await this.rpc('rotate_profile_token', { p_profile_id: p.id });
            InfoVial.clearEmergencyCache(oldSlug);
            await this.loadState();
            this.renderAll();
            this.showLoading(false);
            window.alert('Listo. Descarga o imprime el nuevo QR; el código anterior ya no es válido.');
        } catch (err) {
            console.error('Rotate Token Error:', err);
            this.showLoading(false);
            window.alert(this.friendlyDbError(err));
        }
    },

    async deleteProfile() {
        const p = this.profile;
        if (!p) return;

        const ok = window.confirm(
            `¿Eliminar el perfil de ${p.nombre}? Esta acción no se puede deshacer y su enlace público dejará de funcionar.`
        );
        if (!ok) return;

        this.showLoading(true, 'Eliminando perfil...');

        try {
            const { error } = await supabaseClient
                .from('profiles')
                .delete()
                .eq('id', p.id);

            if (error) throw error;

            InfoVial.clearEmergencyCache(p.public_slug);
            this.profile = null;
            await this.loadState();
            this.renderAll();
            this.showLoading(false);
        } catch (err) {
            console.error('Delete Profile Error:', err);
            this.showLoading(false);
            window.alert(this.friendlyDbError(err));
        }
    },

    shareProfile() {
        const p = this.profile;
        if (!p?.public_slug) return;

        const url = `${window.location.origin}/u.html?s=${p.public_slug}`;
        const shareText = `Perfil de emergencia InfoVial de ${p.nombre}:\n${url}`;

        if (navigator.share) {
            navigator.share({
                title: 'InfoVial - Perfil de Emergencia',
                text: shareText
            }).catch((err) => console.error('Share Error:', err));
        } else if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(shareText)
                .then(() => window.alert('Enlace del perfil copiado en el portapapeles'))
                .catch(() => window.prompt('Copia el enlace del perfil:', url));
        } else {
            window.prompt('Copia el enlace del perfil:', url);
        }
    },

    viewPublicProfile() {
        const p = this.profile;
        if (!p?.public_slug) return;
        window.location.href = '/u.html?s=' + encodeURIComponent(p.public_slug);
    },

    /* ---------- Loader / fatal states ---------- */

    showLoading(show, text = 'Cargando...') {
        let loader = document.getElementById('dashboard-loader');

        if (!loader) {
            loader = document.createElement('div');
            loader.id = 'dashboard-loader';
            loader.style.cssText = `
                position:fixed;
                inset:0;
                background:rgba(255,255,255,.85);
                backdrop-filter:blur(10px);
                display:flex;
                justify-content:center;
                align-items:center;
                z-index:99999;
            `;

            const box = document.createElement('div');
            box.style.textAlign = 'center';

            const spinner = document.createElement('div');
            spinner.style.cssText = `
                width:38px;
                height:38px;
                border:3px solid rgba(0,82,255,.15);
                border-top-color:#0052FF;
                border-radius:50%;
                animation:spin .7s linear infinite;
                margin:auto auto 12px;
            `;

            const label = document.createElement('div');
            label.id = 'loader-text';

            box.append(spinner, label);
            loader.appendChild(box);
            document.body.appendChild(loader);

            if (!document.getElementById('dashboard-spin-style')) {
                const style = document.createElement('style');
                style.id = 'dashboard-spin-style';
                style.textContent = '@keyframes spin{to{transform:rotate(360deg)}}';
                document.head.appendChild(style);
            }
        }

        const label = document.getElementById('loader-text');
        if (label) label.textContent = text;

        loader.style.display = show ? 'flex' : 'none';
    },

    showFatal(title, message) {
        const name = document.getElementById('dash-name');
        if (name) name.textContent = title;

        const meta = document.getElementById('dash-meta');
        if (meta) meta.textContent = 'Sin conexión con el servidor';

        const content = document.getElementById('dashboard-content');
        if (content) content.hidden = true;

        const grid = document.getElementById('action-grid');
        if (!grid) return;

        grid.replaceChildren();

        const box = document.createElement('div');
        box.style.cssText = 'grid-column: 1 / -1; text-align: center; padding: 24px 16px; background: var(--surface); border-radius: 24px;';

        const text = document.createElement('p');
        text.style.cssText = 'color: var(--text-muted); font-size: 14px; margin-bottom: 16px; line-height: 1.6;';
        text.textContent = message;

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-primary';
        button.style.cssText = 'max-width: 280px; margin: 0 auto;';
        button.textContent = 'Reintentar';
        button.addEventListener('click', () => window.location.reload());

        box.append(text, button);
        grid.appendChild(box);
    },

    async logout() {
        try {
            InfoVial.clearSensitiveCaches();
            this.profile = null;
            this.state = null;
            this.session = null;

            if (window.supabaseClient) {
                await window.supabaseClient.auth.signOut();
            }
        } catch (err) {
            console.error('Logout Error:', err);
        } finally {
            window.location.href = '/login.html';
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    InfoVial.initTheme();
    InfoVial.bindThemeToggles();

    const path = window.location.pathname;
    const isDashboard = path.includes('dashboard.html');
    const isStep = /step\d/.test(path);

    if (isDashboard) {
        Dashboard.init();
    }

    if (isStep) {
        try {
            InfoVial.checkProgress();
        } catch (err) {
            console.error(err);
        }
    }

    if (window.supabaseClient) {
        window.supabaseClient.auth.onAuthStateChange((event) => {
            if (event === 'SIGNED_OUT') {
                InfoVial.clearSensitiveCaches();

                if (isDashboard) {
                    window.location.href = 'login.html';
                } else if (isStep) {
                    window.location.href = 'index.html';
                }
            }
        });
    }
});
