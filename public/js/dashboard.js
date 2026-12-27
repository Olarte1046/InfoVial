(function () {
    'use strict';

    var currentQRCode = null;

    function renderQrModal() {
        if (!Dashboard.profile) {
            console.error('QR Error: No Profile');
            return;
        }

        var container = document.getElementById('qr-modal-display');
        if (!container) {
            console.error('QR Error: No Container Found');
            return;
        }

        container.textContent = 'Cargando QR...';

        if (!Dashboard.profile.public_slug) {
            container.replaceChildren();
            var missing = document.createElement('p');
            missing.style.cssText = 'color:red; font-size:12px;';
            missing.textContent = 'Tu perfil aún no tiene un enlace público.';
            container.appendChild(missing);
            return;
        }

        var profileUrl =
            window.location.origin +
            '/u.html?s=' +
            encodeURIComponent(Dashboard.profile.public_slug);

        try {
            if (typeof QRCodeStyling === 'undefined') {
                throw new Error('QR library unavailable');
            }

            currentQRCode = new QRCodeStyling({
                width: 500,
                height: 500,
                type: 'canvas',
                data: profileUrl,
                image: '/img/logo-sq.svg',
                dotsOptions: { color: '#0052FF', type: 'rounded' },
                backgroundOptions: { color: '#ffffff' },
                imageOptions: { crossOrigin: 'anonymous', margin: 10, imageSize: 0.4 },
                cornersSquareOptions: { type: 'extra-rounded', color: '#0052FF' },
                qrOptions: { errorCorrectionLevel: 'H' }
            });

            container.replaceChildren();
            currentQRCode.append(container);

            var canvas = container.querySelector('canvas');
            if (canvas) {
                canvas.style.width = '100%';
                canvas.style.height = 'auto';
                canvas.style.display = 'block';
            }
        } catch (err) {
            console.error('QR Generation Failed:', err);
            container.replaceChildren();
            var errorText = document.createElement('p');
            errorText.style.cssText = 'color:red; font-size:12px;';
            errorText.textContent = 'Error al generar QR. Por favor recarga.';
            container.appendChild(errorText);
        }
    }

    function populateEditForm() {
        var p = Dashboard.profile;
        if (!p) return;

        document.getElementById('edit-nombre').value = p.nombre || '';
        document.getElementById('edit-edad').value = p.edad || '';
        document.getElementById('edit-sangre').value = p.sangre || '';
        document.getElementById('edit-condiciones').value = p.condiciones || '';
        document.getElementById('edit-medicamentos').value = p.medicamentos || '';
        document.getElementById('edit-contacto-nombre').value = p.contacto_nombre || '';
        document.getElementById('edit-contacto-relacion').value = p.contacto_relacion || '';
        document.getElementById('edit-telefono').value = p.telefono_emergencia || '';
        document.getElementById('edit-ciudad').value = p.ciudad || '';
        document.getElementById('edit-eps').value = p.eps || '';
    }

    async function handleEditProfile(event) {
        event.preventDefault();

        var btn = document.getElementById('edit-save-btn');
        btn.disabled = true;
        btn.textContent = 'Guardando...';

        try {
            await Dashboard.updateProfile({
                nombre: document.getElementById('edit-nombre').value,
                edad: document.getElementById('edit-edad').value || null,
                sangre: document.getElementById('edit-sangre').value,
                condiciones: document.getElementById('edit-condiciones').value,
                medicamentos: document.getElementById('edit-medicamentos').value,
                contacto_nombre: document.getElementById('edit-contacto-nombre').value,
                contacto_relacion: document.getElementById('edit-contacto-relacion').value,
                telefono_emergencia: document.getElementById('edit-telefono').value,
                ciudad: document.getElementById('edit-ciudad').value,
                eps: document.getElementById('edit-eps').value
            });

            Dashboard.closeModal('modal-edit');
        } catch (err) {
            // Dashboard.updateProfile already alerted the user.
            console.error('Edit error:', err);
        } finally {
            btn.disabled = false;
            btn.textContent = 'Guardar Cambios';
        }
    }

    function bindActionCards() {
        document.querySelectorAll('[data-modal-open]').forEach(function (el) {
            function open() {
                Dashboard.openModal(el.dataset.modalOpen);
            }

            el.addEventListener('click', open);
            el.addEventListener('keydown', function (event) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    open();
                }
            });
        });
    }

    document.addEventListener('DOMContentLoaded', function () {
        var download = document.getElementById('qr-modal-download');
        if (download) {
            download.addEventListener('click', function (event) {
                event.preventDefault();

                if (!currentQRCode) {
                    console.error('QR not generated yet');
                    return;
                }

                var name = (Dashboard.profile?.nombre || 'vial-id').replace(/\s+/g, '-');
                currentQRCode.download({ name: 'InfoVial-QR-' + name, extension: 'png' });
            });
        }

        bindActionCards();

        document.querySelectorAll('[data-modal-close]').forEach(function (el) {
            el.addEventListener('click', function () {
                Dashboard.closeModal(el.dataset.modalClose);
            });
        });

        document.querySelectorAll('.modal-overlay').forEach(function (overlay) {
            overlay.addEventListener('click', function (event) {
                if (event.target === overlay) {
                    Dashboard.closeModal(overlay.id);
                }
            });
        });

        var shareBtn = document.getElementById('btn-share-profile');
        if (shareBtn) {
            shareBtn.addEventListener('click', function () {
                Dashboard.shareProfile();
            });
        }

        var logoutBtn = document.getElementById('btn-logout');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', function () {
                Dashboard.logout();
            });
        }

        var editForm = document.getElementById('edit-profile-form');
        if (editForm) {
            editForm.addEventListener('submit', handleEditProfile);
        }

        var sosBtn = document.getElementById('btn-view-public');
        if (sosBtn) {
            sosBtn.addEventListener('click', function () {
                if (Dashboard.profile?.public_slug) {
                    window.location.href =
                        '/u.html?s=' + encodeURIComponent(Dashboard.profile.public_slug);
                }
            });
        }

        // Trigger QR rendering / form population whenever a modal opens.
        var originalOpen = Dashboard.openModal;
        Dashboard.openModal = function (id) {
            if (typeof originalOpen === 'function') {
                originalOpen.call(Dashboard, id);
            } else {
                var el = document.getElementById(id);
                if (el) el.style.display = 'flex';
            }

            if (id === 'modal-qr') setTimeout(renderQrModal, 50);
            if (id === 'modal-edit') populateEditForm();
        };
    });
})();
