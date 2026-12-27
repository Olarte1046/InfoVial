(function () {
    'use strict';

    function save() {
        var cNombre = document.getElementById('contacto_nombre').value.trim();
        var cRel = document.getElementById('contacto_relacion').value.trim();
        var cTel = document.getElementById('contacto_tel').value.trim();

        if (!cNombre || !cTel) {
            alert('El nombre y el teléfono son obligatorios');
            return;
        }

        InfoVial.saveData({
            contacto_nombre: cNombre,
            contacto_relacion: cRel,
            telefono_emergencia: cTel
        });

        InfoVial.nextStep('step4.html');
    }

    document.addEventListener('DOMContentLoaded', function () {
        var data = InfoVial.getData();

        var nombreInput = document.getElementById('contacto_nombre');
        var relacionInput = document.getElementById('contacto_relacion');
        var telInput = document.getElementById('contacto_tel');

        if (nombreInput && data.contacto_nombre) nombreInput.value = data.contacto_nombre;
        if (relacionInput && data.contacto_relacion) relacionInput.value = data.contacto_relacion;
        if (telInput && data.telefono_emergencia) telInput.value = data.telefono_emergencia;

        var nextBtn = document.getElementById('step3-next-btn');
        if (nextBtn) nextBtn.addEventListener('click', save);

        var backBtn = document.getElementById('step3-back-btn');
        if (backBtn) {
            backBtn.addEventListener('click', function () {
                InfoVial.backStep();
            });
        }
    });
})();
