(function () {
    'use strict';

    document.addEventListener('DOMContentLoaded', function () {
        var data = InfoVial.getData();

        var ciudadInput = document.getElementById('ciudad');
        var epsInput = document.getElementById('eps');

        if (ciudadInput && data.ciudad) ciudadInput.value = data.ciudad;
        if (epsInput && data.eps) epsInput.value = data.eps;

        var nextBtn = document.getElementById('step4-next-btn');
        if (nextBtn) {
            nextBtn.addEventListener('click', function () {
                InfoVial.saveData({
                    ciudad: ciudadInput ? ciudadInput.value.trim() : '',
                    eps: epsInput ? epsInput.value.trim() : ''
                });

                InfoVial.nextStep('step4b.html');
            });
        }

        var backBtn = document.getElementById('step4-back-btn');
        if (backBtn) {
            backBtn.addEventListener('click', function () {
                InfoVial.backStep();
            });
        }
    });
})();
