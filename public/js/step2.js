(function () {
    'use strict';

    function save() {
        var condiciones = document.getElementById('condiciones').value;
        var medicamentos = document.getElementById('medicamentos').value;

        InfoVial.saveData({
            condiciones: condiciones,
            medicamentos: medicamentos
        });

        InfoVial.nextStep('step3.html');
    }

    document.addEventListener('DOMContentLoaded', function () {
        var data = InfoVial.getData();

        var condicionesInput = document.getElementById('condiciones');
        var medicamentosInput = document.getElementById('medicamentos');

        if (condicionesInput && data.condiciones) {
            condicionesInput.value = data.condiciones;
        }

        if (medicamentosInput && data.medicamentos) {
            medicamentosInput.value = data.medicamentos;
        }

        var nextBtn = document.getElementById('step2-next-btn');
        if (nextBtn) nextBtn.addEventListener('click', save);

        var backBtn = document.getElementById('step2-back-btn');
        if (backBtn) {
            backBtn.addEventListener('click', function () {
                InfoVial.backStep();
            });
        }
    });
})();
