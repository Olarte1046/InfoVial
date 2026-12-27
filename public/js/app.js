/**
 * InfoVial Core Engine
 * Production Grade Authentication & Navigation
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

const Dashboard = {
    session: null,
    profile: null,
    profileError: null,

    async init() {
        if (this._isInitializing) return;
        this._isInitializing = true;

        this.showLoading(true, 'Verificando acceso...');

        if (!window.supabaseClient) {
            this.showLoading(false);
            this.showServiceError(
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
                            eps: meta.eps || ''
                        };
                    }
                }

                // Prevent double insert
                const { data: existing } = await supabaseClient
                    .from('profiles')
                    .select('id')
                    .eq('user_id', this.session.user.id)
                    .limit(1)
                    .maybeSingle();

                if (!existing && regData?.nombre) {
                    await this.finalizeRegistration(regData);
                }

                window.history.replaceState({}, '', '/dashboard.html');
            }

            await this.loadProfile();

            this.showLoading(false);

            if (this.profile) {
                this.render();
            } else if (this.profileError) {
                this.showServiceError(
                    'No se pudo cargar tu perfil',
                    'No pudimos conectar con el servicio de datos. Intenta de nuevo en unos minutos.'
                );
            } else {
                this.showNoProfileUI();
            }
        } catch (err) {
            console.error('Dashboard Init Error:', err);
            this.showLoading(false);
            this.showServiceError(
                'Servicio no disponible',
                'No pudimos conectar con el servicio de datos. Intenta de nuevo en unos minutos.'
            );
        }
    },

    async finalizeRegistration(externalData) {
        if (this._isFinalizing) return;
        this._isFinalizing = true;

        // Use provided data, sessionStorage, or user_metadata
        let regData = externalData || InfoVial.getData();

        if (!regData?.nombre) {
            const meta = this.session?.user?.user_metadata;

            if (meta?.nombre) {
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
                    eps: meta.eps || ''
                };
            }
        }

        const clean = InfoVial.sanitizeProfileFields(regData);

        if (!clean.nombre) {
            this._isFinalizing = false;
            return;
        }

        this.showLoading(true, 'Finalizando activación...');

        try {
            const public_slug = InfoVial.generatePublicSlug();
            const vital_id = InfoVial.generateVitalId();

            const { error } = await supabaseClient
                .from('profiles')
                .insert({
                    user_id: this.session.user.id,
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
                    public_slug,
                    vital_id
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
                        pending_profile: null
                    }
                });
            } catch (err) {
                // Non-fatal: the profile itself was created.
            }

            InfoVial.clearData();

            window.history.replaceState({}, '', '/dashboard.html');

            await this.loadProfile();

            this.showLoading(false);

            if (this.profile) {
                this.render();
            } else if (this.profileError) {
                this.showServiceError(
                    'No se pudo cargar tu perfil',
                    'Tu perfil se creó, pero no pudimos cargarlo ahora. Recarga la página en unos minutos.'
                );
            } else {
                this.showNoProfileUI();
            }
        } catch (err) {
            console.error('Registration Error:', err);
            this._isFinalizing = false;
            this.showLoading(false);
            alert(
                'No se pudo finalizar el registro. Revisa tu conexión e intenta de nuevo.'
            );
        }
    },

    async loadProfile() {
        this.profileError = null;

        try {
            const { data, error } = await supabaseClient
                .from('profiles')
                .select('*')
                .eq('user_id', this.session.user.id)
                .limit(1)
                .maybeSingle();

            if (error) throw error;

            this.profile = data || null;
        } catch (err) {
            this.profileError = err;
            console.error('Profile Error:', err);
        }
    },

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

    render() {
        const p = this.profile;

        if (!p) return;

        const set = (id, value) => {
            const el = document.getElementById(id);

            if (el) {
                el.textContent = value || 'No definido';
            }
        };

        set('dash-name', p.nombre);
        set('dash-meta', `${p.edad || '--'} años`);
        set('dash-blood', p.sangre);
        set('dash-vial-id', p.vital_id);
        set('val-nombre', p.nombre);
        set('val-edad', p.edad);
        set('val-eps', p.eps);
        set('val-condiciones', p.condiciones);
        set('val-meds', p.medicamentos);
        set('val-contacto', p.contacto_nombre);
        set('val-relacion', p.contacto_relacion);
        set('val-tel', p.telefono_emergencia);
    },

    showNoProfileUI() {
        const name = document.getElementById('dash-name');
        if (name) name.textContent = 'Perfil no encontrado';

        const meta = document.getElementById('dash-meta');
        if (meta) meta.textContent = 'Completa tu perfil';

        const actionGrid = document.querySelector('.action-grid');
        if (!actionGrid) return;

        actionGrid.replaceChildren();

        const box = document.createElement('div');
        box.style.cssText =
            'grid-column: 1 / -1; text-align: center; padding: 32px 24px;';

        const text = document.createElement('p');
        text.style.cssText =
            'color: var(--text-muted); font-size: 14px; margin-bottom: 16px;';
        text.textContent =
            'No se encontraron datos de perfil. Inicia el registro para crear tu Vial-ID.';

        const link = document.createElement('a');
        link.href = 'step1.html';
        link.className = 'btn btn-primary';
        link.style.cssText = 'max-width: 280px; margin: 0 auto;';
        link.textContent = 'Crear perfil';

        box.append(text, link);
        actionGrid.appendChild(box);
    },

    showServiceError(title, message) {
        const name = document.getElementById('dash-name');
        if (name) name.textContent = title;

        const meta = document.getElementById('dash-meta');
        if (meta) meta.textContent = 'Sin conexión con el servidor';

        const actionGrid = document.querySelector('.action-grid');
        if (!actionGrid) return;

        actionGrid.replaceChildren();

        const box = document.createElement('div');
        box.style.cssText =
            'grid-column: 1 / -1; text-align: center; padding: 32px 24px;';

        const text = document.createElement('p');
        text.style.cssText =
            'color: var(--text-muted); font-size: 14px; margin-bottom: 16px;';
        text.textContent = message;

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-primary';
        button.style.cssText = 'max-width: 280px; margin: 0 auto;';
        button.textContent = 'Reintentar';
        button.addEventListener('click', () => window.location.reload());

        box.append(text, button);
        actionGrid.appendChild(box);
    },

    openModal(id) {
        const el = document.getElementById(id);
        if (el) el.style.display = 'flex';
    },

    closeModal(id) {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    },

    async updateProfile(formData) {
        try {
            if (!this.session?.user?.id) {
                const authError = new Error('Sesión no válida');
                authError.isValidation = true;
                throw authError;
            }

            // Only allow editable medical fields. user_id, public_slug, vital_id
            // and id can never be changed from the client.
            const payload = InfoVial.sanitizeProfileFields(formData);

            if (!Object.keys(payload).length) {
                const emptyError = new Error('No hay cambios válidos');
                emptyError.isValidation = true;
                throw emptyError;
            }

            if ('nombre' in payload && !payload.nombre) {
                const nameError = new Error('El nombre es obligatorio');
                nameError.isValidation = true;
                throw nameError;
            }

            this.showLoading(true, 'Guardando...');

            const { error } = await supabaseClient
                .from('profiles')
                .update(payload)
                .eq('user_id', this.session.user.id);

            if (error) throw error;

            await this.loadProfile();

            if (this.profile?.public_slug) {
                // El perfil público cambió: invalidar la copia local de la vista SOS.
                InfoVial.clearEmergencyCache(this.profile.public_slug);
            }

            this.render();
        } catch (err) {
            console.error('Profile Update Error:', err);
            alert(
                err && err.isValidation
                    ? err.message
                    : 'No se pudo actualizar. Revisa tu conexión e intenta de nuevo.'
            );
            throw err;
        } finally {
            this.showLoading(false);
        }
    },

    shareProfile() {
        if (!this.profile?.public_slug) return;

        const url = `${window.location.origin}/u.html?s=${this.profile.public_slug}`;
        const shareText = `Mi perfil médico de emergencia InfoVial:\n${url}`;

        if (navigator.share) {
            navigator.share({
                title: 'InfoVial - Perfil de Emergencia',
                text: shareText
            }).catch((err) => console.error('Share Error:', err));
        } else if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(shareText)
                .then(() => alert('Enlace del perfil copiado en el portapapeles'))
                .catch(() => window.prompt('Copia el enlace del perfil:', url));
        } else {
            window.prompt('Copia el enlace del perfil:', url);
        }
    },

    async logout() {
        try {
            InfoVial.clearSensitiveCaches();
            this.profile = null;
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
