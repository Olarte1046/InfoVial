(function () {
    'use strict';

    document.addEventListener('DOMContentLoaded', function () {
        var startBtn = document.getElementById('start-fresh-btn');

        if (!startBtn) return;

        startBtn.addEventListener('click', function () {
            if (typeof InfoVial !== 'undefined') {
                InfoVial.clearData();
            } else {
                try {
                    sessionStorage.removeItem('infovial_registration_data');
                    localStorage.removeItem('infovial_registration_data');
                } catch (err) {
                    // Ignore storage failures and continue to the form.
                }
            }

            window.location.href = 'step1.html';
        });
    });
})();
