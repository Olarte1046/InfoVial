(function () {
    'use strict';

    var selectedBlood = '';

    function setBlood(blood) {
        selectedBlood = blood;

        document.querySelectorAll('.blood-opt').forEach(function (opt) {
            opt.classList.toggle('active', opt.dataset.blood === blood);
        });
    }

    function save() {
        var nombre = document.getElementById('nombre').value.trim();
        var edad = document.getElementById('edad').value;

        if (!nombre || !edad || !selectedBlood) {
            alert('Completa todos los campos para continuar');
            return;
        }

        InfoVial.saveData({
            nombre: nombre,
            edad: edad,
            sangre: selectedBlood
        });

        InfoVial.nextStep('step2.html');
    }

    document.addEventListener('DOMContentLoaded', function () {
        var data = typeof InfoVial !== 'undefined' ? InfoVial.getData() : {};

        var nombreInput = document.getElementById('nombre');
        var edadInput = document.getElementById('edad');

        if (nombreInput && data.nombre) nombreInput.value = data.nombre;
        if (edadInput && data.edad) edadInput.value = data.edad;

        if (edadInput) {
            edadInput.addEventListener('input', function () {
                if (this.value === '') return;

                var parsed = parseInt(this.value, 10);

                if (!Number.isFinite(parsed) || parsed < 0) {
                    this.value = '';
                } else if (parsed > 120) {
                    this.value = '120';
                } else {
                    this.value = String(parsed);
                }
            });
        }

        document.querySelectorAll('.blood-opt').forEach(function (opt) {
            opt.setAttribute('role', 'button');
            opt.tabIndex = 0;

            opt.addEventListener('click', function () {
                setBlood(opt.dataset.blood);
            });

            opt.addEventListener('keydown', function (event) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setBlood(opt.dataset.blood);
                }
            });
        });

        if (data.sangre) setBlood(data.sangre);

        var nextBtn = document.getElementById('step1-next-btn');
        if (nextBtn) nextBtn.addEventListener('click', save);
    });
})();
