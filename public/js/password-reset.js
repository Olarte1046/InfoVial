(function () {
    'use strict';

    var SUBMIT_LABEL = 'Enviar Enlace';

    function friendlyError(err) {
        var message = err && err.message ? String(err.message) : '';

        if (!navigator.onLine || /failed to fetch|network|load failed|fetch/i.test(message)) {
            return 'No se pudo conectar con el servicio de recuperación. Revisa tu conexión e intenta de nuevo en unos minutos.';
        }

        if (/rate limit|too many/i.test(message)) {
            return 'Demasiados intentos. Espera unos minutos antes de volver a intentar.';
        }

        return message || 'No se pudo enviar el enlace de recuperación. Intenta de nuevo.';
    }

    async function handleReset(event) {
        event.preventDefault();

        var email = document.getElementById('reset-email').value.trim();
        var btn = document.getElementById('reset-btn');
        var msg = document.getElementById('reset-msg');

        var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailRegex.test(email)) {
            msg.textContent = 'Ingresa un correo electrónico válido.';
            msg.style.color = 'var(--critical)';
            msg.style.display = 'block';
            return;
        }

        if (!window.supabaseClient) {
            msg.textContent =
                'El servicio de recuperación no está disponible en este momento. Intenta de nuevo más tarde.';
            msg.style.color = 'var(--critical)';
            msg.style.display = 'block';
            return;
        }

        btn.disabled = true;
        btn.innerText = 'Enviando...';
        msg.style.display = 'none';

        try {
            var result = await window.supabaseClient.auth.resetPasswordForEmail(email, {
                redirectTo: window.location.origin + '/login.html'
            });

            if (result.error) throw result.error;

            msg.textContent = '¡Enviado! Revisa tu bandeja de entrada.';
            msg.style.color = 'var(--success)';
            msg.style.display = 'block';
        } catch (err) {
            msg.textContent = friendlyError(err);
            msg.style.color = 'var(--critical)';
            msg.style.display = 'block';
            btn.disabled = false;
            btn.innerText = SUBMIT_LABEL;
        }
    }

    document.addEventListener('DOMContentLoaded', function () {
        var form = document.getElementById('reset-form');
        if (form) form.addEventListener('submit', handleReset);
    });
})();
