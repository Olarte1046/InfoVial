(function () {
    'use strict';

    var SUBMIT_LABEL = 'Enviar enlace de acceso';

    function friendlyError(err) {
        var message = err && err.message ? String(err.message) : '';

        if (!navigator.onLine || /failed to fetch|network|load failed|fetch/i.test(message)) {
            return 'No se pudo conectar con el servicio de acceso. Revisa tu conexión e intenta de nuevo en unos minutos.';
        }

        if (/rate limit|too many/i.test(message)) {
            return 'Demasiados intentos. Espera unos minutos antes de volver a intentar.';
        }

        return message || 'No se pudo enviar el enlace. Intenta de nuevo.';
    }

    async function handleMagicLink(event) {
        event.preventDefault();

        var email = document.getElementById('magic-email').value.trim();
        var btn = document.getElementById('magic-btn');
        var errorDiv = document.getElementById('auth-error');

        var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailRegex.test(email)) {
            errorDiv.textContent = 'Correo electrónico no válido';
            errorDiv.style.display = 'block';
            return;
        }

        if (!window.supabaseClient) {
            errorDiv.textContent =
                'El servicio de acceso no está disponible en este momento. Intenta de nuevo más tarde.';
            errorDiv.style.display = 'block';
            return;
        }

        btn.disabled = true;
        btn.innerText = 'Enviando...';
        errorDiv.style.display = 'none';

        try {
            var targetUrl =
                window.location.origin + '/dashboard.html?action=complete_registration';

            var result = await window.supabaseClient.auth.signInWithOtp({
                email: email,
                options: {
                    emailRedirectTo: targetUrl,
                    shouldCreateUser: false
                }
            });

            if (result.error) throw result.error;

            document.getElementById('auth-main').style.display = 'none';
            document.getElementById('sent-email-display').textContent = email;
            document.getElementById('magic-sent').style.display = 'block';
        } catch (err) {
            errorDiv.textContent = friendlyError(err);
            errorDiv.style.display = 'block';
            btn.disabled = false;
            btn.innerText = SUBMIT_LABEL;
        }
    }

    document.addEventListener('DOMContentLoaded', function () {
        var form = document.getElementById('magic-form');
        if (form) form.addEventListener('submit', handleMagicLink);

        var retryBtn = document.getElementById('retry-magic-btn');
        if (retryBtn) {
            retryBtn.addEventListener('click', function () {
                window.location.reload();
            });
        }
    });
})();
