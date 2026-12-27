(function () {
    'use strict';

    var SUBMIT_LABEL = 'Recibir Enlace de Activación';

    function friendlyError(err) {
        var message = err && err.message ? String(err.message) : '';

        if (!navigator.onLine || /failed to fetch|network|load failed|fetch/i.test(message)) {
            return 'No se pudo conectar con el servicio de activación. Revisa tu conexión e intenta de nuevo en unos minutos.';
        }

        if (/rate limit|too many/i.test(message)) {
            return 'Demasiados intentos. Espera unos minutos antes de volver a intentar.';
        }

        return message || 'No se pudo enviar el enlace de activación. Intenta de nuevo.';
    }

    async function startActivation() {
        var email = document.getElementById('email').value.trim();
        var btn = document.getElementById('finalize-btn');
        var errDiv = document.getElementById('auth-error');
        var consent = document.getElementById('consent-checkbox');

        if (!email) {
            alert('Ingresa tu email para continuar');
            return;
        }

        var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailRegex.test(email)) {
            errDiv.textContent = 'Ingresa un correo electrónico válido';
            errDiv.style.display = 'block';
            return;
        }

        if (!consent || !consent.checked) {
            errDiv.textContent =
                'Debes autorizar el tratamiento de tus datos personales y de salud para continuar.';
            errDiv.style.display = 'block';
            return;
        }

        if (!window.supabaseClient) {
            errDiv.textContent =
                'El servicio de activación no está disponible en este momento. Intenta de nuevo más tarde.';
            errDiv.style.display = 'block';
            return;
        }

        btn.disabled = true;
        btn.innerText = 'Preparando activación...';
        errDiv.style.display = 'none';

        try {
            var regData = InfoVial.getData();

            if (!regData.nombre) {
                throw new Error(
                    'No encontramos tus datos de registro. Vuelve a completar el formulario.'
                );
            }

            var consentAt = new Date().toISOString();

            regData.email = email;
            regData.pending_profile = true;
            regData.data_consent_at = consentAt;
            InfoVial.saveData(regData);

            // La información viaja en user_metadata para que el enlace mágico
            // funcione aunque se abra en otro dispositivo. Al crear el perfil,
            // app.js limpia estos campos de user_metadata.
            var redirectUrl =
                window.location.origin + '/dashboard.html?action=complete_registration';

            var result = await window.supabaseClient.auth.signInWithOtp({
                email: email,
                options: {
                    emailRedirectTo: redirectUrl,
                    data: {
                        nombre: regData.nombre || '',
                        edad: regData.edad || null,
                        sangre: regData.sangre || '',
                        condiciones: regData.condiciones || '',
                        medicamentos: regData.medicamentos || '',
                        contacto_nombre: regData.contacto_nombre || '',
                        contacto_relacion: regData.contacto_relacion || '',
                        telefono_emergencia: regData.telefono_emergencia || '',
                        ciudad: regData.ciudad || '',
                        eps: regData.eps || '',
                        pending_profile: true,
                        data_consent_at: consentAt
                    }
                }
            });

            if (result.error) throw result.error;

            document.getElementById('reg-main').style.display = 'none';
            document.getElementById('sent-email-display').textContent = email;
            document.getElementById('reg-sent').style.display = 'block';
        } catch (err) {
            btn.disabled = false;
            btn.innerText = SUBMIT_LABEL;
            errDiv.textContent = friendlyError(err);
            errDiv.style.display = 'block';
        }
    }

    document.addEventListener('DOMContentLoaded', function () {
        var btn = document.getElementById('finalize-btn');
        if (btn) btn.addEventListener('click', startActivation);

        var retryBtn = document.getElementById('retry-activation-btn');
        if (retryBtn) {
            retryBtn.addEventListener('click', function () {
                window.location.reload();
            });
        }
    });
})();
