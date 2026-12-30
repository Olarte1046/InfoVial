/**
 * InfoVial dashboard UI bindings + branded QR generator (E2/E3).
 *
 * The QR keeps the InfoVial logo and the exact URL format used by the
 * existing printed/pilot material: <origin>/u.html?s=<public_slug>.
 */
(function () {
    'use strict';

    var currentQRCode = null;
    var currentQrProfile = null;

    function renderQr(profile) {
        if (!profile) {
            console.error('QR Error: No Profile');
            return;
        }

        currentQrProfile = profile;

        var container = document.getElementById('qr-modal-display');
        if (!container) {
            console.error('QR Error: No Container Found');
            return;
        }

        container.textContent = 'Cargando QR...';

        if (!profile.public_slug) {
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
            encodeURIComponent(profile.public_slug);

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
                canvas.setAttribute('role', 'img');
                canvas.setAttribute('aria-label', 'Código QR del perfil ' + (profile.nombre || ''));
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

    window.InfoVialQR = Object.freeze({ render: renderQr });

    function bindActionCards() {
        document.querySelectorAll('[data-action]').forEach(function (el) {
            function run() {
                var action = el.dataset.action;

                if (action === 'qr') Dashboard.openQrModal();
                if (action === 'edit') Dashboard.openEditModal();
            }

            el.addEventListener('click', run);
            el.addEventListener('keydown', function (event) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    run();
                }
            });
        });
    }

    document.addEventListener('DOMContentLoaded', function () {
        bindActionCards();

        var download = document.getElementById('qr-modal-download');
        if (download) {
            download.addEventListener('click', function (event) {
                event.preventDefault();

                if (!currentQRCode || !currentQrProfile) {
                    console.error('QR not generated yet');
                    return;
                }

                if (!currentQrProfile.public_slug) return;

                var name = (currentQrProfile.nombre || 'vial-id').replace(/[^\w\-]+/g, '-');
                currentQRCode.download({ name: 'InfoVial-QR-' + name, extension: 'png' });
            });
        }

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

        var chips = document.getElementById('profile-chips');
        if (chips) {
            chips.addEventListener('click', function (event) {
                var chip = event.target.closest('[data-profile-id]');
                if (chip) Dashboard.selectProfile(chip.dataset.profileId);
            });
        }

        var addProfile = document.getElementById('btn-add-profile');
        if (addProfile) {
            addProfile.addEventListener('click', function () {
                Dashboard.openAddModal('human');
            });
        }

        var addPet = document.getElementById('btn-add-pet');
        if (addPet) {
            addPet.addEventListener('click', function () {
                Dashboard.openAddModal('pet');
            });
        }

        var typeSelect = document.getElementById('edit-profile-type');
        if (typeSelect) {
            typeSelect.addEventListener('change', function () {
                Dashboard.updateDepartmentVisibility();
            });
        }

        var editForm = document.getElementById('edit-profile-form');
        if (editForm) {
            editForm.addEventListener('submit', function (event) {
                event.preventDefault();
                Dashboard.saveEditForm();
            });
        }

        var accountForm = document.getElementById('account-form');
        if (accountForm) {
            accountForm.addEventListener('submit', function (event) {
                event.preventDefault();
                Dashboard.saveAccountForm();
            });
        }

        var editAccount = document.getElementById('btn-edit-account');
        if (editAccount) {
            editAccount.addEventListener('click', function () {
                Dashboard.openAccountModal();
            });
        }

        var shareBtn = document.getElementById('btn-share-profile');
        if (shareBtn) {
            shareBtn.addEventListener('click', function () {
                Dashboard.shareProfile();
            });
            shareBtn.addEventListener('keydown', function (event) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    Dashboard.shareProfile();
                }
            });
        }

        var logoutBtn = document.getElementById('btn-logout');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', function () {
                Dashboard.logout();
            });
        }

        var sosBtn = document.getElementById('btn-view-public');
        if (sosBtn) {
            sosBtn.addEventListener('click', function () {
                Dashboard.viewPublicProfile();
            });
        }

        var rotateBtn = document.getElementById('btn-rotate-token');
        if (rotateBtn) {
            rotateBtn.addEventListener('click', function () {
                Dashboard.rotateToken();
            });
        }

        var deleteBtn = document.getElementById('btn-delete-profile');
        if (deleteBtn) {
            deleteBtn.addEventListener('click', function () {
                Dashboard.deleteProfile();
            });
        }
    });
})();
